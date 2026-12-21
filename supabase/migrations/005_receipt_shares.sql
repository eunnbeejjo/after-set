-- =====================================================================
-- 005 · 영수증별 입금자 확인
--
-- 영수증마다 나눠 낼 사람(대상자)과 각자 입금했는지를 기록한다.
-- 행이 있으면 대상자, paid 로 입금 여부. 영수증을 추가하면 전원이 대상자로 들어간다.
-- 004_receipts.sql 을 실행한 뒤, SQL Editor 에서 한 번 실행하세요.
-- =====================================================================

create table if not exists private.receipt_shares (
  receipt_id uuid not null references private.receipts on delete cascade,
  participant_id uuid not null references public.participants on delete cascade,
  paid boolean not null default false,
  primary key (receipt_id, participant_id)
);
alter table private.receipt_shares enable row level security;

-- 이미 올린 영수증은 전원을 대상자로 채워 둔다
insert into private.receipt_shares (receipt_id, participant_id)
select r.id, p.id
from private.receipts r
join public.participants p on p.event_id = r.event_id
on conflict do nothing;

-- 반환 컬럼이 바뀌므로 지우고 다시 만든다
drop function if exists public.get_receipts(uuid);
create function public.get_receipts(p_token uuid)
returns table (
  id uuid, title text, amount int, paid_on date, memo text, has_image boolean, updated_at timestamptz,
  shares jsonb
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
      ), '[]'::jsonb)
    from private.receipts r
    where r.event_id = s.event_id
    order by r.paid_on nulls last, r.created_at;
end $$;

-- 추가할 때 전원을 대상자로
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
  insert into private.receipt_shares (receipt_id, participant_id)
  select v_id, id from public.participants where event_id = v_event;
  perform private.bump(v_event);
  return v_id;
end $$;

-- p_included = false 면 대상자에서 뺀다. true 면 대상자로 두고 입금 여부를 p_paid 로.
create or replace function public.admin_set_receipt_share(
  p_token uuid, p_receipt uuid, p_participant uuid, p_included boolean, p_paid boolean
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
begin
  if not exists (select 1 from private.receipts where id = p_receipt and event_id = v_event) then
    raise exception 'not_found';
  end if;
  if not exists (select 1 from public.participants where id = p_participant and event_id = v_event) then
    raise exception 'bad_player';
  end if;
  if p_included then
    insert into private.receipt_shares (receipt_id, participant_id, paid)
    values (p_receipt, p_participant, coalesce(p_paid, false))
    on conflict (receipt_id, participant_id) do update set paid = excluded.paid;
  else
    delete from private.receipt_shares where receipt_id = p_receipt and participant_id = p_participant;
  end if;
  perform private.bump(v_event);
end $$;
