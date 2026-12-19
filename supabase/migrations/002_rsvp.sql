-- =====================================================================
-- 002 · 참가 응답 / 입금 확인 / 정산 안내
--
-- schema.sql 을 이미 실행한 DB 에 한 번 실행하세요 (기존 데이터는 그대로).
-- 새로 설치할 때는 schema.sql 에 이미 들어 있으므로 실행하지 않아도 됩니다.
-- =====================================================================

alter table public.events
  add column if not exists place text not null default '',
  add column if not exists time_text text not null default '',
  add column if not exists court_fee int not null default 0 check (court_fee >= 0),
  add column if not exists ball_fee int not null default 0 check (ball_fee >= 0);

alter table public.participants
  add column if not exists rsvp_tennis boolean,
  add column if not exists rsvp_party boolean,
  add column if not exists rsvp_chat boolean,
  add column if not exists rsvp_car text check (rsvp_car in ('offer', 'want', 'none')),
  add column if not exists paid boolean not null default false;

alter table private.event_secrets
  add column if not exists bank_account text not null default '';

create or replace function private.require_paid(s private.sessions)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if s.participant_id is not null
     and not (select paid from public.participants where id = s.participant_id) then
    raise exception 'not_paid';
  end if;
end $$;

revoke all on function private.require_paid(private.sessions) from public, anon, authenticated;

create or replace function public.admin_update_event(p_token uuid, p_patch jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
begin
  update public.events set
    title = coalesce(p_patch ->> 'title', title),
    event_date = coalesce((p_patch ->> 'event_date')::date, event_date),
    rounds = coalesce((p_patch ->> 'rounds')::int, rounds),
    place = coalesce(p_patch ->> 'place', place),
    time_text = coalesce(p_patch ->> 'time_text', time_text),
    court_fee = coalesce((p_patch ->> 'court_fee')::int, court_fee),
    ball_fee = coalesce((p_patch ->> 'ball_fee')::int, ball_fee)
  where id = v_event;
  if p_patch ? 'bank_account' then
    update private.event_secrets set bank_account = coalesce(p_patch ->> 'bank_account', '')
    where event_id = v_event;
    perform private.bump(v_event);
  end if;
end $$;

create or replace function public.set_score(p_token uuid, p_match uuid, p_a int, p_b int)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
begin
  perform private.require_paid(s);
  update public.matches set score_a = p_a, score_b = p_b, updated_at = now()
  where id = p_match and event_id = s.event_id;
  if not found then
    raise exception 'not_found';
  end if;
end $$;

create or replace function public.cast_vote(p_token uuid, p_award text, p_target uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
begin
  if s.participant_id is null then
    raise exception 'not_participant';
  end if;
  perform private.require_paid(s);
  if not (select voting_open from public.events where id = s.event_id) then
    raise exception 'voting_closed';
  end if;
  if p_target = s.participant_id then
    raise exception 'self_vote';
  end if;
  if not exists (select 1 from public.participants where id = p_target and event_id = s.event_id) then
    raise exception 'bad_player';
  end if;
  insert into private.votes (event_id, award_id, voter_id, target_id)
  values (s.event_id, p_award, s.participant_id, p_target)
  on conflict (event_id, award_id, voter_id) do update set target_id = excluded.target_id;
  perform private.bump(s.event_id);
end $$;

create or replace function public.set_my_rsvp(p_token uuid, p_patch jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
begin
  if s.participant_id is null then
    raise exception 'not_participant';
  end if;
  -- 대진이 확정된 뒤에는 테니스 참석 여부를 바꿀 수 없다
  if p_patch ? 'tennis' and (select schedule_locked from public.events where id = s.event_id) then
    raise exception 'schedule_locked';
  end if;
  update public.participants set
    rsvp_tennis = case when p_patch ? 'tennis' then (p_patch ->> 'tennis')::boolean else rsvp_tennis end,
    rsvp_party = case when p_patch ? 'party' then (p_patch ->> 'party')::boolean else rsvp_party end,
    rsvp_chat = case when p_patch ? 'chat' then (p_patch ->> 'chat')::boolean else rsvp_chat end,
    rsvp_car = case when p_patch ? 'car' then p_patch ->> 'car' else rsvp_car end
  where id = s.participant_id;
end $$;

create or replace function public.admin_set_paid(p_token uuid, p_id uuid, p_paid boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
begin
  update public.participants set paid = p_paid where id = p_id and event_id = v_event;
  if not found then
    raise exception 'not_found';
  end if;
end $$;

create or replace function public.get_bank_account(p_token uuid)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
begin
  return (select bank_account from private.event_secrets where event_id = s.event_id);
end $$;

-- 이번 모임 안내값 (앱 설정 탭에서 언제든 수정 가능)
update public.events set
  place = '용인플렉스테니스장', time_text = '14:00 ~ 17:00', court_fee = 132000, ball_fee = 6000
where slug = 'xmas-2026' and place = '';
