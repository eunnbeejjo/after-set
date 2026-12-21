-- 008: 계정별 방문 횟수
-- 참가자로 입장한 사람이 앱을 열 때마다 방문 수를 센다.
-- 새로고침 연타로 뻥튀기되지 않게, 마지막 방문에서 30분이 지났을 때만 올린다.

alter table public.participants
  add column if not exists visits int not null default 0,
  add column if not exists last_visit_at timestamptz;

-- 로그인한 참가자의 방문 1회 기록 (운영자 세션은 세지 않는다)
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
