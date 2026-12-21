-- =====================================================================
-- 006 · 영수증을 누구나 올리기 / 영수증별 입금 계좌 / 개인 입금 확인
--
-- - 입장한 참가자 누구나 영수증을 올릴 수 있다. 올린 사람(owner) = 결제한 사람.
-- - 영수증마다 받을 계좌(bank_account, JSON)를 따로 적는다.
-- - 입금 확인: 각자 자기 몫을 "입금했어요"로 체크할 수 있고,
--   올린 사람·운영자는 누구의 몫이든 체크/취소, 대상자 변경, 수정, 삭제를 할 수 있다.
-- 004, 005 를 실행한 뒤 SQL Editor 에서 한 번 실행하세요.
-- =====================================================================

alter table private.receipts
  add column if not exists owner_id uuid references public.participants on delete set null,
  add column if not exists bank_account text not null default ''
    constraint receipts_bank_account_check check (char_length(bank_account) <= 300);

-- 영수증을 고칠 수 있는지 (운영자 또는 올린 사람). 아니면 예외.
create or replace function private.require_receipt_owner(s private.sessions, p_receipt uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select owner_id into v_owner from private.receipts where id = p_receipt and event_id = s.event_id;
  if not found then
    raise exception 'not_found';
  end if;
  if not s.is_admin and (s.participant_id is null or v_owner is distinct from s.participant_id) then
    raise exception 'not_owner';
  end if;
end $$;

revoke all on function private.require_receipt_owner(private.sessions, uuid) from public, anon, authenticated;

-- 예전 운영자 전용 함수는 정리
drop function if exists public.admin_add_receipt(uuid, text, int, date, text, text);
drop function if exists public.admin_update_receipt(uuid, uuid, jsonb);
drop function if exists public.admin_delete_receipt(uuid, uuid);
drop function if exists public.admin_set_receipt_share(uuid, uuid, uuid, boolean, boolean);

-- 목록: 올린 사람·계좌 추가 (반환 컬럼이 바뀌므로 지우고 다시 만든다)
drop function if exists public.get_receipts(uuid);
create function public.get_receipts(p_token uuid)
returns table (
  id uuid, title text, amount int, paid_on date, memo text, has_image boolean, updated_at timestamptz,
  shares jsonb, owner_id uuid, bank_account text
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
begin
  return query
    select r.id, r.title, r.amount, r.paid_on, r.memo, r.image is not null, r.updated_at,
      coalesce((
        select jsonb_agg(jsonb_build_object('participant_id', x.participant_id, 'paid', x.paid) order by p.sort)
        from private.receipt_shares x
        join public.participants p on p.id = x.participant_id
        where x.receipt_id = r.id
      ), '[]'::jsonb),
      r.owner_id, r.bank_account
    from private.receipts r
    where r.event_id = s.event_id
    order by r.paid_on nulls last, r.created_at;
end $$;

-- 추가: 입장한 사람 누구나. 전원을 대상자로 넣고, 올린 사람 몫은 이미 낸 것으로.
create or replace function public.add_receipt(
  p_token uuid, p_title text, p_amount int, p_paid_on date, p_memo text, p_image text, p_bank text
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
  v_id uuid;
begin
  insert into private.receipts (event_id, owner_id, title, amount, paid_on, memo, image, bank_account)
  values (s.event_id, s.participant_id, trim(p_title), coalesce(p_amount, 0), p_paid_on,
          coalesce(trim(p_memo), ''), p_image, coalesce(p_bank, ''))
  returning id into v_id;
  insert into private.receipt_shares (receipt_id, participant_id, paid)
  select v_id, p.id, p.id is not distinct from s.participant_id from public.participants p where p.event_id = s.event_id;
  perform private.bump(s.event_id);
  return v_id;
end $$;

-- 수정: 올린 사람·운영자. p_patch: {title?, amount?, paid_on?, memo?, image?, bank_account?}
create or replace function public.update_receipt(p_token uuid, p_id uuid, p_patch jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
begin
  perform private.require_receipt_owner(s, p_id);
  update private.receipts set
    title = case when p_patch ? 'title' then trim(p_patch ->> 'title') else title end,
    amount = case when p_patch ? 'amount' then coalesce((p_patch ->> 'amount')::int, 0) else amount end,
    paid_on = case when p_patch ? 'paid_on' then (p_patch ->> 'paid_on')::date else paid_on end,
    memo = case when p_patch ? 'memo' then coalesce(trim(p_patch ->> 'memo'), '') else memo end,
    image = case when p_patch ? 'image' then p_patch ->> 'image' else image end,
    bank_account = case when p_patch ? 'bank_account' then coalesce(p_patch ->> 'bank_account', '') else bank_account end,
    updated_at = now()
  where id = p_id;
  perform private.bump(s.event_id);
end $$;

create or replace function public.delete_receipt(p_token uuid, p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
begin
  perform private.require_receipt_owner(s, p_id);
  delete from private.receipts where id = p_id;
  perform private.bump(s.event_id);
end $$;

-- 대상자·입금 여부.
-- 올린 사람·운영자: 누구든 대상자 넣기/빼기(p_included), 입금 체크/취소(p_paid).
-- 그 밖의 참가자: 대상자인 자기 몫의 입금 여부만 바꿀 수 있다.
create or replace function public.set_receipt_share(
  p_token uuid, p_receipt uuid, p_participant uuid, p_included boolean, p_paid boolean
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
  v_owner uuid;
begin
  select owner_id into v_owner from private.receipts where id = p_receipt and event_id = s.event_id;
  if not found then
    raise exception 'not_found';
  end if;
  if not exists (select 1 from public.participants where id = p_participant and event_id = s.event_id) then
    raise exception 'bad_player';
  end if;

  if s.is_admin or (s.participant_id is not null and v_owner is not distinct from s.participant_id) then
    if p_included then
      insert into private.receipt_shares (receipt_id, participant_id, paid)
      values (p_receipt, p_participant, coalesce(p_paid, false))
      on conflict (receipt_id, participant_id) do update set paid = excluded.paid;
    else
      delete from private.receipt_shares where receipt_id = p_receipt and participant_id = p_participant;
    end if;
  elsif p_participant = s.participant_id and p_included then
    update private.receipt_shares set paid = coalesce(p_paid, false)
    where receipt_id = p_receipt and participant_id = p_participant;
    if not found then
      raise exception 'not_share';
    end if;
  else
    raise exception 'not_owner';
  end if;
  perform private.bump(s.event_id);
end $$;
