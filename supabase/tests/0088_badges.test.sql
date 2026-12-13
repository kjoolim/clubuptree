-- T-051: 배지·칭호 RLS · 지급 · 대표 배지 · 칭호 장착
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('b0510000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','bdg-admin@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b0510000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000000','authenticated','authenticated','bdg-a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b0510000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000000','authenticated','authenticated','bdg-b@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b0510000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000000','authenticated','authenticated','bdg-out@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname, timezone) values
 ('b0510000-0000-4000-8000-000000000001','bdg-admin','Asia/Seoul'),
 ('b0510000-0000-4000-8000-000000000002','bdg-a','Asia/Seoul'),
 ('b0510000-0000-4000-8000-000000000003','bdg-b','Asia/Seoul'),
 ('b0510000-0000-4000-8000-000000000004','bdg-out','Asia/Seoul');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('b0510000-0000-4000-8000-000000000001');
select public.create_club('배지클럽','jokgu',null,'KR','event_first',null);

create temporary table tmp_club as select id from clubs where name='배지클럽';

set local role postgres;
insert into club_members(club_id, user_id, role, status, display_name)
select (select id from tmp_club), u, 'member', 'active', n
from (values
  ('b0510000-0000-4000-8000-000000000002'::uuid,'bdg-a'),
  ('b0510000-0000-4000-8000-000000000003'::uuid,'bdg-b')
) v(u,n);

-- 시드
select is((select count(*)::int from badges), 5, 'badges 시드 5종');
select is((select count(*)::int from titles), 3, 'titles 시드 3종');

-- P8: 로그인 사용자 badges 읽기, 쓰기 거부
select test_as_user('b0510000-0000-4000-8000-000000000004');
select ok(
  (select count(*)::int from badges) = 5,
  'TC-DB-RLS-08: badges select using true'
);
select throws_ok(
  $q$insert into badges(code,name_key,desc_key,icon,rule)
     values ('x','k','d','i','{}')$q$,
  '42501',
  null,
  'P8: badges 클라이언트 insert 거부'
);

-- user_badges: 다른 클럽 회원은 RLS로 0행
select ok(
  (select count(*)::int from user_badges where club_id = (select id from tmp_club)) = 0,
  '다른 클럽 회원은 user_badges 0행'
);

select throws_ok(
  format(
    $q$insert into user_badges(club_id,user_id,badge_id)
       values (%L,'b0510000-0000-4000-8000-000000000002','a0510000-0000-4000-8000-000000000001')$q$,
    (select id from tmp_club)
  ),
  '42501',
  null,
  'user_badges 클라이언트 insert 거부'
);

-- first_match 지급 (경기 확정)
select test_as_user('b0510000-0000-4000-8000-000000000001');
select public.upsert_event(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'title', '배지정모',
  'starts_at', now() + interval '1 day',
  'capacity', 20
));
create temporary table tmp_ev as
select id from events where club_id = (select id from tmp_club) and title = '배지정모';

set local role postgres;
insert into matches (
  id, club_id, sport, event_id, played_at, status, entered_by, entered_as_admin, confirmed_at
) values (
  'c0510000-0000-4000-8000-000000000011',
  (select id from tmp_club),
  'jokgu',
  (select id from tmp_ev),
  now(),
  'pending',
  'b0510000-0000-4000-8000-000000000002',
  false,
  null
);
insert into match_participants(match_id, user_id, side, result) values
  ('c0510000-0000-4000-8000-000000000011', 'b0510000-0000-4000-8000-000000000002', 1, 1),
  ('c0510000-0000-4000-8000-000000000011', 'b0510000-0000-4000-8000-000000000003', 2, 0);
insert into jokgu_sets(match_id, set_no, side1, side2) values
  ('c0510000-0000-4000-8000-000000000011', 1, 15, 10),
  ('c0510000-0000-4000-8000-000000000011', 2, 15, 12);

select test_as_user('b0510000-0000-4000-8000-000000000003');
select public.confirm_match('c0510000-0000-4000-8000-000000000011');

select ok(
  exists (
    select 1 from user_badges ub
    join badges b on b.id = ub.badge_id
    where ub.user_id = 'b0510000-0000-4000-8000-000000000002'
      and b.code = 'first_match'
  ),
  'TC-DB-BDG: 첫 경기 → first_match'
);
set local role postgres;
select ok(
  exists (
    select 1 from notifications
    where user_id = 'b0510000-0000-4000-8000-000000000002'
      and key = 'badge.earned'
  ),
  '배지 알림 badge.earned'
);

-- try_award 중복
set local role postgres;
select is(
  (public.try_award_badge(
    (select id from tmp_club),
    'b0510000-0000-4000-8000-000000000002',
    'first_match'
  )->>'newly_awarded')::boolean,
  false,
  'first_match 중복 지급 없음'
);

-- 대표 배지 ≤3
select test_as_user('b0510000-0000-4000-8000-000000000002');
select lives_ok(
  format(
    $q$select public.set_featured_badges(%L, array['a0510000-0000-4000-8000-000000000001'::uuid])$q$,
    (select id from tmp_club)
  ),
  '대표 배지 1개 설정'
);
select is(
  (select count(*)::int from user_badges
   where user_id = 'b0510000-0000-4000-8000-000000000002' and featured),
  1,
  'featured = 1'
);

select throws_ok(
  format(
    $q$select public.set_featured_badges(%L, array[
      'a0510000-0000-4000-8000-000000000001'::uuid,
      'a0510000-0000-4000-8000-000000000002'::uuid,
      'a0510000-0000-4000-8000-000000000003'::uuid,
      'a0510000-0000-4000-8000-000000000004'::uuid
    ])$q$,
    (select id from tmp_club)
  ),
  'P0001',
  null,
  '대표 배지 4개면 VALIDATION_FAILED'
);

-- 미보유 배지 featured 거부
select throws_ok(
  format(
    $q$select public.set_featured_badges(%L, array['a0510000-0000-4000-8000-000000000002'::uuid])$q$,
    (select id from tmp_club)
  ),
  'P0001',
  null,
  '미보유 배지 featured 거부'
);

-- 칭호: attend_10 없으면 장착 거부, 있으면 후 가능
select throws_ok(
  format(
    $q$select public.equip_title(%L, 'b0510000-0000-4000-8000-000000000001'::uuid)$q$,
    (select id from tmp_club)
  ),
  'P0001',
  null,
  '미해금 칭호 장착 거부'
);

set local role postgres;
select public.try_award_badge(
  (select id from tmp_club),
  'b0510000-0000-4000-8000-000000000002',
  'attend_10'
);
select test_as_user('b0510000-0000-4000-8000-000000000002');
select lives_ok(
  format(
    $q$select public.equip_title(%L, 'b0510000-0000-4000-8000-000000000001'::uuid)$q$,
    (select id from tmp_club)
  ),
  '개근왕 칭호 장착'
);
select is(
  (select equipped_title_id from club_members
   where club_id = (select id from tmp_club)
     and user_id = 'b0510000-0000-4000-8000-000000000002'),
  'b0510000-0000-4000-8000-000000000001'::uuid,
  'equipped_title_id 저장'
);

-- merge 가드에 user_badges (목록 함수는 authenticated EXECUTE 없음)
set local role postgres;
select ok(
  exists (
    select 1 from public.merge_member_composite_key_targets()
    where table_name = 'user_badges' and column_name = 'user_id'
  ),
  '0029 가드: user_badges composite'
);
select ok(
  exists (
    select 1 from public.merge_member_reference_targets()
    where table_name = 'user_badges' and column_name = 'user_id'
  ),
  'merge 목록에 user_badges.user_id'
);

select * from finish();
rollback;
