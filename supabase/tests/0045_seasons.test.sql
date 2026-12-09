-- T-037: create_season · close_season · close_due_seasons · 박제 리더보드
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','so@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('a1000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','sa@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('a1000000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','sb@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('a1000000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','sc@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('a1000000-0000-4000-8000-000000000005','00000000-0000-0000-0000-000000000000','authenticated','authenticated','sd@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('a1000000-0000-4000-8000-000000000001','so'),
 ('a1000000-0000-4000-8000-000000000002','sa'),
 ('a1000000-0000-4000-8000-000000000003','sb'),
 ('a1000000-0000-4000-8000-000000000004','sc'),
 ('a1000000-0000-4000-8000-000000000005','sd');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1000000-0000-4000-8000-000000000001');
select public.create_club('시즌클럽','jokgu',null,'KR','event_first',null);
create temporary table tmp_club as select id from clubs where name='시즌클럽';

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select id from tmp_club),'a1000000-0000-4000-8000-000000000002','member','active'),
 ((select id from tmp_club),'a1000000-0000-4000-8000-000000000003','member','active'),
 ((select id from tmp_club),'a1000000-0000-4000-8000-000000000004','member','active'),
 ((select id from tmp_club),'a1000000-0000-4000-8000-000000000005','member','active');
update club_settings set jokgu_deuce_cap = 17, season_months = 6 where club_id = (select id from tmp_club);

select test_as_user('a1000000-0000-4000-8000-000000000001');
create temporary table tmp_season as
select public.create_season((select id from tmp_club), '봄시즌', current_date) as id;

select ok(
  (select ends_on > starts_on
     and ends_on = (starts_on + interval '6 months')::date - 1
   from seasons where id = (select id from tmp_season)),
  '기본 6개월 ends_on'
);

select throws_ok(
  format(
    $q$select public.create_season(%L::uuid, '겹침', current_date)$q$,
    (select id from tmp_club)
  ),
  'P0001',
  'CONFLICT',
  '열린 시즌과 기간 겹침 거부'
);

select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'side1', jsonb_build_array('a1000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000003'),
  'side2', jsonb_build_array('a1000000-0000-4000-8000-000000000004','a1000000-0000-4000-8000-000000000005'),
  'sets', jsonb_build_array(
    jsonb_build_object('s1',15,'s2',10),
    jsonb_build_object('s1',15,'s2',8)
  )
));

select ok(
  (public.close_season((select id from tmp_season))->>'status') = 'closed',
  'close_season closed'
);

select ok(
  (select final_standings->'badge'->>'code' from seasons where id = (select id from tmp_season))
  = 'season_champion',
  '시즌 챔피언 배지 박제'
);

select ok(
  jsonb_array_length(public.get_leaderboard(
    (select id from tmp_club), 'elo', (select id from tmp_season), 50, 0
  )) = 4,
  '닫힌 시즌 박제 리더보드'
);

select lives_ok(
  format(
    $q$select public.create_season(%L::uuid, '다음시즌', current_date)$q$,
    (select id from tmp_club)
  ),
  '닫힌 시즌 후 새 시즌 생성'
);

set local role postgres;
insert into seasons(club_id, name, starts_on, ends_on)
values ((select id from tmp_club), '만료시즌', current_date - 200, current_date - 10);
set local role service_role;
select ok(
  public.close_due_seasons() >= 1,
  'close_due_seasons 만료 시즌 종료'
);

select * from finish();
rollback;
