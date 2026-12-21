-- =====================================================================
-- After Set · 한 번에 맞추기: 영수증(006~007) + 방문 횟수(008)
--
-- 마이그레이션을 004/005/006/007 순서로 돌리다 꼬였을 때 쓰는 복구용.
-- 지금 DB 가 004/005/006 어느 단계든 상관없이 최종 상태로 수렴합니다.
-- Supabase SQL Editor 에 "통째로" 붙여넣고 한 번만 실행하세요. (여러 번 돌려도 안전)
--
-- 전제: schema.sql + 004(영수증 기본)는 적용돼 있음. 005/006/007 은 돌렸든 안 돌렸든 상관없음.
-- =====================================================================

-- 0) 대상자 테이블(005) — 없으면 만들고, 기존 영수증에 전원을 대상자로 채운다
create table if not exists private.receipt_shares (
  receipt_id uuid not null references private.receipts on delete cascade,
  participant_id uuid not null references public.participants on delete cascade,
  paid boolean not null default false,
  primary key (receipt_id, participant_id)
);
alter table private.receipt_shares enable row level security;
insert into private.receipt_shares (receipt_id, participant_id)
select r.id, p.id
from private.receipts r
join public.participants p on p.event_id = r.event_id
on conflict do nothing;

-- 1) 영수증: 올린 사람 / 받을 계좌 컬럼
alter table private.receipts
  add column if not exists owner_id uuid references public.participants on delete set null,
  add column if not exists bank_account text not null default ''
    constraint receipts_bank_account_check check (char_length(bank_account) <= 300);

-- 2) 영수증 수정 권한 헬퍼 (운영자 또는 올린 사람)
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

-- 3) 예전 운영자 전용 함수 정리
drop function if exists public.admin_add_receipt(uuid, text, int, date, text, text);
drop function if exists public.admin_update_receipt(uuid, uuid, jsonb);
drop function if exists public.admin_delete_receipt(uuid, uuid);
drop function if exists public.admin_set_receipt_share(uuid, uuid, uuid, boolean, boolean);

-- 4) 입금 상태: paid(boolean) → status(text)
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

-- 5) 목록 (반환 컬럼이 상태마다 다르므로 지우고 새로)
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

-- 6) 추가: 입장한 사람 누구나. 올린 사람 몫은 확인 완료로.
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

-- 7) 수정 / 삭제 (올린 사람·운영자)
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

-- 8) 대상자 / 입금 상태 (구·신 시그니처 모두 지우고 새로)
drop function if exists public.set_receipt_share(uuid, uuid, uuid, boolean, boolean);
drop function if exists public.set_receipt_share(uuid, uuid, uuid, boolean, text);
create function public.set_receipt_share(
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

-- 9) 방문 횟수 (008)
alter table public.participants
  add column if not exists visits int not null default 0,
  add column if not exists last_visit_at timestamptz;

create or replace function public.touch_visit(p_token uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
begin
  if s.participant_id is null then
    return;
  end if;
  update public.participants
    set visits = visits + 1, last_visit_at = now()
  where id = s.participant_id
    and (last_visit_at is null or last_visit_at < now() - interval '30 minutes');
end $$;
