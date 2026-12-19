-- =====================================================================
-- 003 · 닉네임 최대 5자 + 닉네임 초기화
--
-- 참가자 닉네임을 seed.sql 기본값으로 되돌리고(순서 기준), 5자 제한을 건다.
-- 성별·아바타·PIN·참석 응답·입금 확인은 그대로 둔다.
-- SQL Editor 에서 한 번 실행하세요.
-- =====================================================================

update public.participants p set name = d.name
from (values (1, '루돌프'), (2, '진저맨'), (3, '눈사람'), (4, '호두까기'), (5, '요정'), (6, '천사')) as d(sort, name),
     public.events e
where e.slug = 'xmas-2026' and p.event_id = e.id and p.sort = d.sort;

-- 혹시 남은 5자 초과 이름은 잘라서 제약을 걸 수 있게 한다
update public.participants set name = left(name, 5) where char_length(name) > 5;

alter table public.participants drop constraint if exists participants_name_check;
alter table public.participants add constraint participants_name_check check (char_length(name) between 1 and 5);
