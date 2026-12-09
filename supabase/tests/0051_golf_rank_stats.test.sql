-- T-045: 골프 핸디 랭킹 · member_stats
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('e1000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gr1@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gr2@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1000000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gr3@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('e1000000-0000-4000-8000-000000000001','admin'),
 ('e1000000-0000-4000-8000-000000000002','lowH'),
 ('e1000000-0000-4000-8000-000000000003','highH');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('e1000000-0000-4000-8000-000000000001');
select public.create_club('골프랭킹T045','golf',null,'KR','event_first',null);
create temporary table tmp_club as select id from clubs where name='골프랭킹T045';

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select id from tmp_club),'e1000000-0000-4000-8000-000000000002','member','active'),
 ((select id from tmp_club),'e1000000-0000-4000-8000-000000000003','member','active');

create or replace function test_golf_screen(p_uid uuid, p_gross int) returns void language plpgsql as $$
begin
  perform public.submit_golf_round(jsonb_build_object(
    'club_id', (select id from tmp_club),
    'round_kind', 'screen',
    'course_name', 'T045 CC',
    'holes', 18,
    'par', 72,
    'played_at', now(),
    'scores', jsonb_build_array(
      jsonb_build_object('user_id', p_uid, 'gross', p_gross)
    )
  ));
end; $$;

select test_as_user('e1000000-0000-4000-8000-000000000001');

-- lowH: better (lower differential) rounds
select test_golf_screen('e1000000-0000-4000-8000-000000000002', 86);
select test_golf_screen('e1000000-0000-4000-8000-000000000002', 87);
select test_golf_screen('e1000000-0000-4000-8000-000000000002', 88);
-- highH: worse rounds
select test_golf_screen('e1000000-0000-4000-8000-000000000003', 100);
select test_golf_screen('e1000000-0000-4000-8000-000000000003', 102);
select test_golf_screen('e1000000-0000-4000-8000-000000000003', 104);

select ok(
  (public.get_leaderboard((select id from tmp_club), 'handicap_screen', null, 50, 0)->0->'user'->>'id')
    = 'e1000000-0000-4000-8000-000000000002',
  '핸디 낮은 회원이 1위'
);

select ok(
  (public.get_leaderboard((select id from tmp_club), 'handicap_screen', null, 50, 0)->0->>'rank')::int = 1,
  'rank=1'
);

select is(
  (public.get_member_stats(
    (select id from tmp_club),
    'e1000000-0000-4000-8000-000000000002',
    'golf'
  )->'stats'->>'best_gross')::int,
  86,
  'best_gross'
);

select is(
  jsonb_array_length(public.get_member_stats(
    (select id from tmp_club),
    'e1000000-0000-4000-8000-000000000002',
    'golf'
  )->'stats'->'recent_rounds'),
  3,
  'recent_rounds 3건'
);

select ok(
  jsonb_array_length(public.get_member_stats(
    (select id from tmp_club),
    'e1000000-0000-4000-8000-000000000002',
    'golf',
    'handicap_screen'
  )->'rating_series') >= 1,
  'handicap_screen rating_series'
);

select * from finish();
rollback;