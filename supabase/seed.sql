-- =====================================================================
-- 이벤트 하나와 참가자 6명을 만든다. schema.sql 실행 후 실행하세요.
-- 다른 모임에 재사용할 때는 slug·제목·날짜·참가자만 바꿔서 다시 실행하고
-- 앱의 VITE_EVENT_SLUG 를 새 slug 로 지정하면 됩니다.
-- 운영자 PIN 기본값은 0000 → 앱 설정에서 꼭 변경하세요.
-- =====================================================================
do $$
declare
  v_event uuid;
begin
  insert into public.events (slug, title, event_date, rounds, place, time_text, court_fee, ball_fee)
  values ('xmas-2026', '테니스 크리스마스 송년회', '2026-12-26', 4,
          '용인플렉스테니스장', '14:00 ~ 17:00', 132000, 6000)
  returning id into v_event;

  insert into private.event_secrets (event_id, admin_pin_hash)
  values (v_event, extensions.crypt('0000', extensions.gen_salt('bf')));

  insert into public.participants (event_id, sort, name, gender, look, gift_no) values
    (v_event, 1, '루돌프', 'M', 0, 1),
    (v_event, 2, '진저맨', 'M', 1, 2),
    (v_event, 3, '눈사람', 'M', 2, 3),
    (v_event, 4, '호두까기', 'M', 3, 4),
    (v_event, 5, '요정', 'F', 4, 5),
    (v_event, 6, '천사', 'F', 5, 6);

  insert into private.participant_secrets (participant_id)
  select id from public.participants where event_id = v_event;
end $$;
