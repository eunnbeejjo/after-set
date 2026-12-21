-- =====================================================================
-- After Set · Supabase 스키마
--
-- Supabase 대시보드 → SQL Editor 에 이 파일 전체를 붙여넣고 실행한 뒤
-- seed.sql 을 실행하세요.
--
-- 보안 구조
--   * public 스키마: 누구나 읽을 수 있는 데이터 (이벤트, 참가자, 대진, 공개된 선물)
--     → 직접 쓰기 불가. 모든 변경은 아래 RPC 함수로만.
--   * private 스키마: API 로 노출되지 않는 비밀 데이터
--     (PIN 해시, 세션, 선물 배정 원본, 미션 배정, 투표 원본)
--   * PIN 확인·권한 확인은 전부 security definer 함수 안에서 서버가 처리.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 공개 테이블
-- ---------------------------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  event_date date not null,
  rounds int not null default 4 check (rounds between 1 and 10),
  schedule_locked boolean not null default false,
  missions_assigned boolean not null default false,
  missions_revealed boolean not null default false,
  voting_open boolean not null default false,
  awards_revealed boolean not null default false,
  admin_pin_changed boolean not null default false,
  -- 참가 안내 (장소·시간·정산)
  place text not null default '',
  time_text text not null default '',
  court_fee int not null default 0 check (court_fee >= 0),
  ball_fee int not null default 0 check (ball_fee >= 0),
  -- 비공개 데이터(투표·미션)가 바뀔 때마다 증가 → 클라이언트가 RPC 로 다시 조회
  rev bigint not null default 0,
  created_at timestamptz not null default now()
);

create table public.participants (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  sort int not null default 0,
  name text not null check (char_length(name) between 1 and 5),
  gender text not null check (gender in ('M', 'F')),
  look int not null default 0 check (look between 0 and 31),
  gift_no int,
  has_pin boolean not null default false,
  -- 참가 응답 (null = 아직 응답 안 함). 테니스 참석자만 대진에 들어간다.
  rsvp_tennis boolean,
  rsvp_party boolean,
  rsvp_chat boolean,
  rsvp_car text check (rsvp_car in ('offer', 'want', 'none')),
  -- 운영자가 입금을 확인하면 true → 앱 전체 메뉴가 열림
  paid boolean not null default false
);
create index on public.participants (event_id);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  ord int not null,
  round int not null,
  kind text not null check (kind in ('mixed', 'mens')),
  team_a uuid[] not null check (cardinality(team_a) = 2),
  team_b uuid[] not null check (cardinality(team_b) = 2),
  score_a int check (score_a between 0 and 99),
  score_b int check (score_b between 0 and 99),
  updated_at timestamptz not null default now(),
  check ((score_a is null) = (score_b is null))
);
create index on public.matches (event_id, ord);

-- 선물: 공개 순서와 공개 여부만 공개. 보낸 사람(giver_id)은 공개 시점에 채워짐.
create table public.gift_slots (
  event_id uuid not null references public.events on delete cascade,
  receiver_id uuid not null references public.participants on delete cascade,
  reveal_order int not null,
  revealed boolean not null default false,
  giver_id uuid references public.participants on delete cascade,
  primary key (event_id, receiver_id)
);

-- ---------------------------------------------------------------------
-- 비공개 테이블 (API 비노출)
-- ---------------------------------------------------------------------
create table private.event_secrets (
  event_id uuid primary key references public.events on delete cascade,
  admin_pin_hash text not null,
  -- 입금 계좌: 입장한 사람에게만 get_bank_account 로 보여준다
  bank_account text not null default '',
  failed int not null default 0,
  locked_until timestamptz
);

create table private.participant_secrets (
  participant_id uuid primary key references public.participants on delete cascade,
  pin_hash text,
  failed int not null default 0,
  locked_until timestamptz
);

create table private.sessions (
  token uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  participant_id uuid references public.participants on delete cascade,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table private.gift_secrets (
  event_id uuid not null references public.events on delete cascade,
  receiver_id uuid not null references public.participants on delete cascade,
  giver_id uuid not null references public.participants on delete cascade,
  primary key (event_id, receiver_id)
);

create table private.mission_assignments (
  event_id uuid not null references public.events on delete cascade,
  participant_id uuid not null references public.participants on delete cascade,
  mission_id text not null,
  success boolean,
  primary key (event_id, participant_id)
);

create table private.votes (
  event_id uuid not null references public.events on delete cascade,
  award_id text not null,
  voter_id uuid not null references public.participants on delete cascade,
  target_id uuid not null references public.participants on delete cascade,
  primary key (event_id, award_id, voter_id),
  check (voter_id <> target_id)
);

-- ---------------------------------------------------------------------
-- RLS: 공개 테이블은 읽기만, 비공개 테이블은 아무 정책 없음(전면 차단)
-- ---------------------------------------------------------------------
alter table public.events enable row level security;
alter table public.participants enable row level security;
alter table public.matches enable row level security;
alter table public.gift_slots enable row level security;
alter table private.event_secrets enable row level security;
alter table private.participant_secrets enable row level security;
alter table private.sessions enable row level security;
alter table private.gift_secrets enable row level security;
alter table private.mission_assignments enable row level security;
alter table private.votes enable row level security;

create policy "read" on public.events for select to anon, authenticated using (true);
create policy "read" on public.participants for select to anon, authenticated using (true);
create policy "read" on public.matches for select to anon, authenticated using (true);
create policy "read" on public.gift_slots for select to anon, authenticated using (true);

revoke insert, update, delete, truncate on public.events, public.participants, public.matches, public.gift_slots
  from anon, authenticated;

-- 실시간 구독 대상
alter publication supabase_realtime add table public.events, public.participants, public.matches, public.gift_slots;

-- ---------------------------------------------------------------------
-- 내부 헬퍼 (private, 외부 호출 불가)
-- ---------------------------------------------------------------------
create or replace function private.require_session(p_token uuid)
returns private.sessions
language plpgsql stable security definer set search_path = ''
as $$
declare
  s private.sessions;
begin
  select * into s from private.sessions
  where token = p_token and created_at > now() - interval '3 days';
  if s.token is null then
    raise exception 'invalid_session';
  end if;
  return s;
end $$;

create or replace function private.require_admin(p_token uuid)
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  s private.sessions;
begin
  s := private.require_session(p_token);
  if not s.is_admin then
    raise exception 'not_admin';
  end if;
  return s.event_id;
end $$;

create or replace function private.bump(p_event uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.events set rev = rev + 1 where id = p_event;
$$;

create or replace function private.check_players(p_event uuid, p_ids uuid[])
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from unnest(p_ids) pid
    where pid not in (select id from public.participants where event_id = p_event)
  ) then
    raise exception 'bad_player';
  end if;
  if (select count(distinct x) from unnest(p_ids) x) <> cardinality(p_ids) then
    raise exception 'duplicate_player';
  end if;
end $$;

-- 참가자는 입금 확인 후에만 점수 입력·투표 가능 (운영자 세션은 통과)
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

revoke all on all functions in schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 입장 / 세션
-- ---------------------------------------------------------------------

-- 참가자 입장. PIN 이 없으면 처음 입력한 값으로 설정한다.
-- 5회 틀리면 5분 잠금. (오류는 예외 대신 값으로 반환해야 실패 횟수가 롤백되지 않음)
create or replace function public.login(p_event uuid, p_participant uuid, p_pin text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  sec private.participant_secrets;
  v_token uuid;
  v_status text;
begin
  if p_pin !~ '^[0-9]{4}$' then
    return jsonb_build_object('error', 'bad_pin');
  end if;
  if not exists (select 1 from public.participants where id = p_participant and event_id = p_event) then
    return jsonb_build_object('error', 'not_found');
  end if;

  insert into private.participant_secrets (participant_id) values (p_participant) on conflict do nothing;
  select * into sec from private.participant_secrets where participant_id = p_participant for update;

  if sec.locked_until is not null and sec.locked_until > now() then
    return jsonb_build_object('error', 'locked', 'until', sec.locked_until);
  end if;

  if sec.pin_hash is null then
    update private.participant_secrets
      set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf')), failed = 0, locked_until = null
      where participant_id = p_participant;
    update public.participants set has_pin = true where id = p_participant;
    v_status := 'set';
  elsif extensions.crypt(p_pin, sec.pin_hash) = sec.pin_hash then
    update private.participant_secrets set failed = 0, locked_until = null where participant_id = p_participant;
    v_status := 'ok';
  else
    update private.participant_secrets
      set failed = case when failed + 1 >= 5 then 0 else failed + 1 end,
          locked_until = case when failed + 1 >= 5 then now() + interval '5 minutes' end
      where participant_id = p_participant;
    return jsonb_build_object('error', 'wrong_pin');
  end if;

  insert into private.sessions (event_id, participant_id) values (p_event, p_participant)
    returning token into v_token;
  return jsonb_build_object('token', v_token, 'status', v_status);
end $$;

create or replace function public.admin_login(p_event uuid, p_pin text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  sec private.event_secrets;
  v_token uuid;
begin
  select * into sec from private.event_secrets where event_id = p_event for update;
  if sec.event_id is null then
    return jsonb_build_object('error', 'not_found');
  end if;
  if sec.locked_until is not null and sec.locked_until > now() then
    return jsonb_build_object('error', 'locked', 'until', sec.locked_until);
  end if;
  if extensions.crypt(p_pin, sec.admin_pin_hash) <> sec.admin_pin_hash then
    update private.event_secrets
      set failed = case when failed + 1 >= 5 then 0 else failed + 1 end,
          locked_until = case when failed + 1 >= 5 then now() + interval '5 minutes' end
      where event_id = p_event;
    return jsonb_build_object('error', 'wrong_pin');
  end if;
  update private.event_secrets set failed = 0, locked_until = null where event_id = p_event;
  insert into private.sessions (event_id, is_admin) values (p_event, true) returning token into v_token;
  return jsonb_build_object('token', v_token, 'status', 'ok');
end $$;

-- 저장된 토큰이 아직 유효한지 확인 (새로고침 후 로그인 유지)
create or replace function public.check_session(p_token uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('event_id', event_id, 'participant_id', participant_id, 'is_admin', is_admin)
  from private.sessions
  where token = p_token and created_at > now() - interval '3 days';
$$;

create or replace function public.logout(p_token uuid)
returns void
language sql security definer set search_path = ''
as $$
  delete from private.sessions where token = p_token;
$$;

-- ---------------------------------------------------------------------
-- 운영자: 이벤트 / 참가자
-- ---------------------------------------------------------------------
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

create or replace function public.admin_set_flag(p_token uuid, p_flag text, p_value boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
begin
  case p_flag
    when 'schedule_locked' then
      update public.events set schedule_locked = p_value where id = v_event;
    when 'missions_revealed' then
      update public.events set missions_revealed = p_value where id = v_event;
    when 'voting_open' then
      update public.events set voting_open = p_value where id = v_event;
    when 'awards_revealed' then
      update public.events set awards_revealed = p_value, voting_open = false where id = v_event;
    else
      raise exception 'bad_flag';
  end case;
  perform private.bump(v_event);
end $$;

create or replace function public.admin_update_participant(p_token uuid, p_id uuid, p_patch jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
begin
  if p_patch ? 'gift_no' and exists (select 1 from public.gift_slots where event_id = v_event) then
    raise exception 'gifts_drawn';
  end if;
  update public.participants set
    name = coalesce(p_patch ->> 'name', name),
    gender = coalesce(p_patch ->> 'gender', gender),
    look = coalesce((p_patch ->> 'look')::int, look),
    gift_no = case when p_patch ? 'gift_no' then (p_patch ->> 'gift_no')::int else gift_no end
  where id = p_id and event_id = v_event;
end $$;

create or replace function public.admin_reset_pin(p_token uuid, p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
begin
  if not exists (select 1 from public.participants where id = p_id and event_id = v_event) then
    raise exception 'not_found';
  end if;
  update private.participant_secrets set pin_hash = null, failed = 0, locked_until = null where participant_id = p_id;
  update public.participants set has_pin = false where id = p_id;
  delete from private.sessions where participant_id = p_id;
end $$;

create or replace function public.admin_set_admin_pin(p_token uuid, p_pin text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
begin
  if p_pin !~ '^[0-9]{4}$' then
    raise exception 'bad_pin';
  end if;
  update private.event_secrets
    set admin_pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf'))
    where event_id = v_event;
  update public.events set admin_pin_changed = true where id = v_event;
end $$;

-- 게임 데이터만 초기화 (참가자·PIN 은 유지)
create or replace function public.admin_reset_event(p_token uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
begin
  delete from public.matches where event_id = v_event;
  delete from public.gift_slots where event_id = v_event;
  delete from private.gift_secrets where event_id = v_event;
  delete from private.mission_assignments where event_id = v_event;
  delete from private.votes where event_id = v_event;
  update public.events set
    schedule_locked = false, missions_assigned = false, missions_revealed = false,
    voting_open = false, awards_revealed = false
  where id = v_event;
  perform private.bump(v_event);
end $$;

-- ---------------------------------------------------------------------
-- 대진 / 점수
-- ---------------------------------------------------------------------

-- 대진 전체 교체. p_matches: [{ord, round, kind, team_a:[id,id], team_b:[id,id]}]
create or replace function public.admin_replace_schedule(p_token uuid, p_matches jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
  m jsonb;
  a uuid[];
  b uuid[];
begin
  if (select schedule_locked from public.events where id = v_event) then
    raise exception 'schedule_locked';
  end if;
  delete from public.matches where event_id = v_event;
  for m in select * from jsonb_array_elements(p_matches) loop
    a := array(select jsonb_array_elements_text(m -> 'team_a'))::uuid[];
    b := array(select jsonb_array_elements_text(m -> 'team_b'))::uuid[];
    perform private.check_players(v_event, a || b);
    insert into public.matches (event_id, ord, round, kind, team_a, team_b)
    values (v_event, (m ->> 'ord')::int, (m ->> 'round')::int, m ->> 'kind', a, b);
  end loop;
end $$;

create or replace function public.admin_update_match_players(
  p_token uuid, p_match uuid, p_team_a uuid[], p_team_b uuid[]
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
begin
  if (select schedule_locked from public.events where id = v_event) then
    raise exception 'schedule_locked';
  end if;
  perform private.check_players(v_event, p_team_a || p_team_b);
  update public.matches set team_a = p_team_a, team_b = p_team_b, updated_at = now()
  where id = p_match and event_id = v_event;
end $$;

-- 점수 입력/수정/삭제: 입장한 참가자 또는 운영자 누구나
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

-- ---------------------------------------------------------------------
-- 선물 추첨: 서버에서 완전순열(본인 제외)을 한 번에 확정하고 순서대로 공개
-- ---------------------------------------------------------------------
create or replace function public.admin_draw_gifts(p_token uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
  ids uuid[];
  givers uuid[];
  n int;
  i int;
  ok boolean;
begin
  if exists (select 1 from public.gift_slots where event_id = v_event) then
    raise exception 'already_drawn';
  end if;
  if exists (select 1 from public.participants where event_id = v_event and gift_no is null)
     or (select count(distinct gift_no) <> count(*) from public.participants where event_id = v_event) then
    raise exception 'bad_gift_no';
  end if;

  ids := array(select id from public.participants where event_id = v_event order by id);
  n := coalesce(cardinality(ids), 0);
  if n < 2 then
    raise exception 'need_two';
  end if;

  loop
    givers := array(select x from unnest(ids) x order by random());
    ok := true;
    for i in 1..n loop
      if ids[i] = givers[i] then
        ok := false;
        exit;
      end if;
    end loop;
    exit when ok;
  end loop;

  insert into private.gift_secrets (event_id, receiver_id, giver_id)
    select v_event, ids[k], givers[k] from generate_series(1, n) k;
  insert into public.gift_slots (event_id, receiver_id, reveal_order)
    select v_event, r, row_number() over (order by random()) from unnest(ids) r;
end $$;

create or replace function public.admin_reveal_gift(p_token uuid, p_receiver uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
begin
  update public.gift_slots g set
    revealed = true,
    giver_id = (select s.giver_id from private.gift_secrets s
                where s.event_id = v_event and s.receiver_id = p_receiver)
  where g.event_id = v_event and g.receiver_id = p_receiver;
end $$;

create or replace function public.admin_reset_gifts(p_token uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
begin
  delete from public.gift_slots where event_id = v_event;
  delete from private.gift_secrets where event_id = v_event;
end $$;

-- ---------------------------------------------------------------------
-- 비밀 미션
-- ---------------------------------------------------------------------
create or replace function public.admin_assign_missions(p_token uuid, p_mission_ids text[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
  n int := coalesce(cardinality(p_mission_ids), 0);
begin
  if n = 0 then
    raise exception 'no_missions';
  end if;
  if (select missions_revealed from public.events where id = v_event) then
    raise exception 'missions_revealed';
  end if;
  delete from private.mission_assignments where event_id = v_event;
  insert into private.mission_assignments (event_id, participant_id, mission_id)
  select v_event, p.id, m.mid
  from (select id, row_number() over (order by random()) as rn
        from public.participants where event_id = v_event) p
  join (select mid, row_number() over (order by random()) as rn
        from unnest(p_mission_ids) mid) m
    on ((p.rn - 1) % n) + 1 = m.rn;
  update public.events set missions_assigned = true where id = v_event;
  perform private.bump(v_event);
end $$;

-- 본인 미션만 조회
create or replace function public.get_my_mission(p_token uuid)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
begin
  return (select mission_id from private.mission_assignments
          where event_id = s.event_id and participant_id = s.participant_id);
end $$;

-- 공개 이후에만 전체 결과 반환
create or replace function public.get_mission_results(p_event uuid)
returns table (participant_id uuid, mission_id text, success boolean)
language sql stable security definer set search_path = ''
as $$
  select a.participant_id, a.mission_id, a.success
  from private.mission_assignments a
  join public.events e on e.id = a.event_id
  where a.event_id = p_event and e.missions_revealed;
$$;

create or replace function public.admin_set_mission_success(p_token uuid, p_participant uuid, p_success boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event uuid := private.require_admin(p_token);
begin
  update private.mission_assignments set success = p_success
  where event_id = v_event and participant_id = p_participant;
  perform private.bump(v_event);
end $$;

-- ---------------------------------------------------------------------
-- 익명 투표
-- ---------------------------------------------------------------------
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

create or replace function public.get_my_votes(p_token uuid)
returns table (award_id text, target_id uuid)
language plpgsql stable security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
begin
  return query
    select v.award_id, v.target_id from private.votes v
    where v.event_id = s.event_id and v.voter_id = s.participant_id;
end $$;

-- 투표 참여 인원 수만 공개 (누가 누구를 뽑았는지는 비공개)
create or replace function public.get_vote_progress(p_event uuid)
returns int
language sql stable security definer set search_path = ''
as $$
  select count(distinct voter_id)::int from private.votes where event_id = p_event;
$$;

-- 발표 이후에만 집계 결과(득표 수) 반환
create or replace function public.get_award_results(p_event uuid)
returns table (award_id text, target_id uuid, votes int)
language sql stable security definer set search_path = ''
as $$
  select v.award_id, v.target_id, count(*)::int
  from private.votes v
  join public.events e on e.id = v.event_id
  where v.event_id = p_event and e.awards_revealed
  group by v.award_id, v.target_id;
$$;

-- ---------------------------------------------------------------------
-- 참가 응답 / 입금 확인
-- ---------------------------------------------------------------------

-- 본인 응답 저장. p_patch: {tennis?, party?, chat?, car?} (null 로 응답 취소)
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

-- 입금 계좌: 입장한 참가자·운영자에게만
create or replace function public.get_bank_account(p_token uuid)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  s private.sessions := private.require_session(p_token);
begin
  return (select bank_account from private.event_secrets where event_id = s.event_id);
end $$;

-- ---------------------------------------------------------------------
-- 결제 증빙 (영수증) · migrations/004_receipts.sql 과 같은 내용
-- ---------------------------------------------------------------------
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
-- 뒤에서 반환 컬럼이 늘어나므로, 재실행돼도 안 터지게 먼저 지운다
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

-- ---------------------------------------------------------------------
-- 영수증별 입금자 확인 · migrations/005_receipt_shares.sql 과 같은 내용
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- 영수증 누구나 올리기 · migrations/006_receipts_by_anyone.sql 과 같은 내용
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- 입금 2단계 · migrations/007_share_confirm.sql 과 같은 내용
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- 방문 횟수 · migrations/008_visits.sql 과 같은 내용
-- ---------------------------------------------------------------------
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
