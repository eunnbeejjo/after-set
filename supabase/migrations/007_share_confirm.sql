-- =====================================================================
-- 007 · 입금 2단계: 입금했어요(본인) → 입금 확인(올린 사람·운영자)
--
-- receipt_shares.paid(boolean) 를 status 로 바꾼다.
--   none      : 아직 안 냄
--   sent      : 본인이 "입금했어요" — 받은 사람 확인 대기
--   confirmed : 올린 사람·운영자가 받은 걸 확인
-- 본인은 none ↔ sent 만 바꿀 수 있고, confirmed 는 올린 사람·운영자만 줄 수 있다.
-- 기존에 paid = true 였던 기록은 confirmed 로 옮긴다.
-- 006 을 실행한 뒤 SQL Editor 에서 한 번 실행하세요. (두 번 실행해도 안전)
-- =====================================================================

alter table private.receipt_shares
  add column if not exists status text not null default 'none'
    constraint receipt_shares_status_check check (status in ('none', 'sent', 'confirmed'));

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'private' and table_name = 'receipt_shares' and column_name = 'paid'
  ) then
    update private.receipt_shares set status = 'confirmed' where paid;
    alter table private.receipt_shares drop column paid;
  end if;
end $$;

-- 목록: shares 에 status
create or replace function public.get_receipts(p_token uuid)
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
        select jsonb_agg(jsonb_build_object('participant_id', x.participant_id, 'status', x.status) order by p.sort)
        from private.receipt_shares x
        join public.participants p on p.id = x.participant_id
        where x.receipt_id = r.id
      ), '[]'::jsonb),
      r.owner_id, r.bank_account
    from private.receipts r
    where r.event_id = s.event_id
    order by r.paid_on nulls last, r.created_at;
end $$;

-- 추가: 올린 사람 몫은 확인 완료로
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
  insert into private.receipt_shares (receipt_id, participant_id, status)
  select v_id, p.id, case when p.id is not distinct from s.participant_id then 'confirmed' else 'none' end
  from public.participants p where p.event_id = s.event_id;
  perform private.bump(s.event_id);
  return v_id;
end $$;

-- 대상자·입금 상태.
-- 올린 사람·운영자: 대상자 넣기/빼기(p_included), 상태를 무엇으로든.
-- 그 밖의 참가자: 대상자인 자기 몫만 none ↔ sent. 이미 확인된 몫은 못 바꾼다.
drop function if exists public.set_receipt_share(uuid, uuid, uuid, boolean, boolean);
create or replace function public.set_receipt_share(
  p_token uuid, p_receipt uuid, p_participant uuid, p_included boolean, p_status text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
  v_owner uuid;
  v_cur text;
begin
  if p_status is null or p_status not in ('none', 'sent', 'confirmed') then
    raise exception 'bad_status';
  end if;
  select owner_id into v_owner from private.receipts where id = p_receipt and event_id = s.event_id;
  if not found then
    raise exception 'not_found';
  end if;
  if not exists (select 1 from public.participants where id = p_participant and event_id = s.event_id) then
    raise exception 'bad_player';
  end if;

  if s.is_admin or (s.participant_id is not null and v_owner is not distinct from s.participant_id) then
    if p_included then
      insert into private.receipt_shares (receipt_id, participant_id, status)
      values (p_receipt, p_participant, p_status)
      on conflict (receipt_id, participant_id) do update set status = excluded.status;
    else
      delete from private.receipt_shares where receipt_id = p_receipt and participant_id = p_participant;
    end if;
  elsif p_participant = s.participant_id and p_included then
    if p_status = 'confirmed' then
      raise exception 'not_owner';
    end if;
    select status into v_cur from private.receipt_shares
    where receipt_id = p_receipt and participant_id = p_participant;
    if not found then
      raise exception 'not_share';
    end if;
    if v_cur = 'confirmed' then
      raise exception 'already_confirmed';
    end if;
    update private.receipt_shares set status = p_status
    where receipt_id = p_receipt and participant_id = p_participant;
  else
    raise exception 'not_owner';
  end if;
  perform private.bump(s.event_id);
end $$;
