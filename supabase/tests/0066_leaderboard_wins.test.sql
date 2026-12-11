-- 0066: get_leaderboard 행의 wins (SCR-301 "24경기 · 18승")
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
select public.create_club('승수클럽','jokgu',null,'KR','event_first',null);
create temporary table tmp_club as select id from clubs where name='승수클럽';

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

select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'side1', jsonb_build_array('f0000000-0000-4000-8000-000000000002','f0000000-0000-4000-8000-000000000004'),
  'side2', jsonb_build_array('f0000000-0000-4000-8000-000000000003','f0000000-0000-4000-8000-000000000005'),
  'sets', jsonb_build_array(
    jsonb_build_object('s1',15,'s2',12),
    jsonb_build_object('s1',15,'s2',11)
  )
));

create temporary table tmp_board as
select e.value as row
from jsonb_array_elements(public.get_leaderboard((select id from tmp_club), 'elo', null, 50, 0)) e;

select is((select count(*)::int from tmp_board), 4, '4명 모두 순위표에 있음');
select is((select (row->>'wins')::int from tmp_board where row->'user'->>'id' = 'f0000000-0000-4000-8000-000000000002'), 2, '두 경기 모두 이긴 회원은 2승');
select is((select (row->>'wins')::int from tmp_board where row->'user'->>'id' = 'f0000000-0000-4000-8000-000000000003'), 1, '한 번 이긴 회원은 1승');
select is((select (row->>'wins')::int from tmp_board where row->'user'->>'id' = 'f0000000-0000-4000-8000-000000000005'), 0, '진 경기만 있으면 0승');
select ok(
  (select bool_and(row ? 'games' and row ? 'delta_30d' and row ? 'provisional') from tmp_board),
  '기존 필드는 그대로'
);

set local role postgres;
insert into player_ratings(club_id, user_id, metric, value, games, provisional, updated_at)
values ((select id from tmp_club), 'f0000000-0000-4000-8000-000000000002', 'handicap_screen', 12.4, 5, false, now());
select test_as_user('f0000000-0000-4000-8000-000000000001');
select is(
  public.get_leaderboard((select id from tmp_club), 'handicap_screen', null, 50, 0)->0->'wins',
  'null'::jsonb,
  '골프 핸디 순위는 승수가 없음(null)'
);

select * from finish();
rollback;
