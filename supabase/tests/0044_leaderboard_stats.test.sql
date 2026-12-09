-- T-036: get_leaderboard · get_member_stats
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('f0000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('f0000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('f0000000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','b@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('f0000000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','c@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('f0000000-0000-4000-8000-000000000005','00000000-0000-0000-0000-000000000000','authenticated','authenticated','d@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('f0000000-0000-4000-8000-000000000001','o'),
 ('f0000000-0000-4000-8000-000000000002','a'),
 ('f0000000-0000-4000-8000-000000000003','b'),
 ('f0000000-0000-4000-8000-000000000004','c'),
 ('f0000000-0000-4000-8000-000000000005','d');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('f0000000-0000-4000-8000-000000000001');
select public.create_club('랭킹클럽','jokgu',null,'KR','event_first',null);
create temporary table tmp_club as select id from clubs where name='랭킹클럽';

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select id from tmp_club),'f0000000-0000-4000-8000-000000000002','member','active'),
 ((select id from tmp_club),'f0000000-0000-4000-8000-000000000003','member','active'),
 ((select id from tmp_club),'f0000000-0000-4000-8000-000000000004','member','active'),
 ((select id from tmp_club),'f0000000-0000-4000-8000-000000000005','member','active');
update club_settings set jokgu_deuce_cap = 17 where club_id = (select id from tmp_club);

select test_as_user('f0000000-0000-4000-8000-000000000001');
select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'side1', jsonb_build_array('f0000000-0000-4000-8000-000000000002','f0000000-0000-4000-8000-000000000003'),
  'side2', jsonb_build_array('f0000000-0000-4000-8000-000000000004','f0000000-0000-4000-8000-000000000005'),
  'sets', jsonb_build_array(
    jsonb_build_object('s1',15,'s2',10),
    jsonb_build_object('s1',15,'s2',8)
  )
));

select is(
  jsonb_array_length(public.get_leaderboard((select id from tmp_club), 'elo', null, 50, 0)),
  4,
  'leaderboard 4명'
);

select ok(
  (public.get_leaderboard((select id from tmp_club), 'elo', null, 50, 0)->0->>'provisional')::boolean
  or (public.get_leaderboard((select id from tmp_club), 'elo', null, 50, 0)->0->>'provisional') = 'true',
  '배치 중 provisional 표시'
);

select ok(
  (public.get_member_stats(
    (select id from tmp_club),
    'f0000000-0000-4000-8000-000000000002',
    'jokgu'
  )->'stats'->>'games')::int = 1,
  'member_stats games=1'
);

select ok(
  jsonb_typeof(public.get_member_stats(
    (select id from tmp_club),
    'f0000000-0000-4000-8000-000000000002',
    'jokgu'
  )->'rating_series') = 'array',
  'rating_series 배열'
);

select ok(
  (public.get_member_stats(
    (select id from tmp_club),
    'f0000000-0000-4000-8000-000000000002',
    'jokgu'
  )->'stats'->'best_partner'->>'partner_id')
  = 'f0000000-0000-4000-8000-000000000003',
  '베스트 파트너 같은 팀'
);

select throws_ok(
  $$select public.get_leaderboard('f0000000-0000-4000-8000-000000000099'::uuid)$$,
  'P0001',
  'FORBIDDEN',
  '비회원 클럽 거부'
);

select * from finish();
rollback;
