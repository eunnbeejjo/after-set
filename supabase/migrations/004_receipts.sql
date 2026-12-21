-- =====================================================================
-- 004 · 결제 증빙 (영수증)
--
-- 운영자가 코트비·캔볼 등을 결제한 영수증 사진을 올리고, 입장한 사람은 누구나 볼 수 있다.
-- 이미지는 폰에서 압축한 data URL(JPEG)로 비공개 테이블에 저장하고 RPC 로만 읽는다.
-- schema.sql 을 이미 실행한 DB 에 SQL Editor 에서 한 번 실행하세요.
-- =====================================================================

create table if not exists private.receipts (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  title text not null check (char_length(title) between 1 and 40),
  amount int not null default 0 check (amount >= 0),
  paid_on date,
  memo text not null default '' check (char_length(memo) <= 200),
  -- 압축한 이미지 data URL. 3MB 문자 제한 (앱은 1.3MB 이하로 줄여서 올린다)
  image text check (image is null or (image like 'data:image/%' and char_length(image) <= 3000000)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists receipts_event_idx on private.receipts (event_id);
alter table private.receipts enable row level security;

-- 목록 (이미지 제외). 입장한 사람 누구나 — 입금 전에도 보고 믿고 낼 수 있게
-- 뒤 마이그레이션(005~)에서 반환 컬럼이 늘어나므로, 재실행돼도 안 터지게 먼저 지운다
drop function if exists public.get_receipts(uuid);
create function public.get_receipts(p_token uuid)
returns table (id uuid, title text, amount int, paid_on date, memo text, has_image boolean, updated_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
begin
  return query
    select r.id, r.title, r.amount, r.paid_on, r.memo, r.image is not null, r.updated_at
    from private.receipts r
    where r.event_id = s.event_id
    order by r.paid_on nulls last, r.created_at;
end $$;

create or replace function public.get_receipt_image(p_token uuid, p_id uuid)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
begin
  return (select image from private.receipts where id = p_id and event_id = s.event_id);
end $$;

create or replace function public.admin_add_receipt(
  p_token uuid, p_title text, p_amount int, p_paid_on date, p_memo text, p_image text
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
  v_id uuid;
begin
  insert into private.receipts (event_id, title, amount, paid_on, memo, image)
  values (v_event, trim(p_title), coalesce(p_amount, 0), p_paid_on, coalesce(trim(p_memo), ''), p_image)
  returning id into v_id;
  perform private.bump(v_event);
  return v_id;
end $$;

-- p_patch: {title?, amount?, paid_on?(null 이면 날짜 지움), memo?, image?}
create or replace function public.admin_update_receipt(p_token uuid, p_id uuid, p_patch jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
begin
  update private.receipts set
    title = case when p_patch ? 'title' then trim(p_patch ->> 'title') else title end,
    amount = case when p_patch ? 'amount' then coalesce((p_patch ->> 'amount')::int, 0) else amount end,
    paid_on = case when p_patch ? 'paid_on' then (p_patch ->> 'paid_on')::date else paid_on end,
    memo = case when p_patch ? 'memo' then coalesce(trim(p_patch ->> 'memo'), '') else memo end,
    image = case when p_patch ? 'image' then p_patch ->> 'image' else image end,
    updated_at = now()
  where id = p_id and event_id = v_event;
  if not found then
    raise exception 'not_found';
  end if;
  perform private.bump(v_event);
end $$;

create or replace function public.admin_delete_receipt(p_token uuid, p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
begin
  delete from private.receipts where id = p_id and event_id = v_event;
  if not found then
    raise exception 'not_found';
  end if;
  perform private.bump(v_event);
end $$;
