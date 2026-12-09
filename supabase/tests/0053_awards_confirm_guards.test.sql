-- T-047 review: confirm_awards club/membership/override guards
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('c1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','cga@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','cgm@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','cgo@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','cgx@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('c1111111-1111-4111-8111-111111111111','owner-a'),
 ('c2222222-2222-4222-8222-222222222222','mem-a'),
 ('c3333333-3333-4333-8333-333333333333','owner-b'),
 ('c4444444-4444-4444-8444-444444444444','outsider');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

-- Club A
select test_as_user('c1111111-1111-4111-8111-111111111111');
select public.create_club('시상가드A','golf',null,'KR','event_first',null);
create temporary table tmp_club_a as select id as club_id from clubs where name='시상가드A';

set local role postgres;
insert into club_members(club_id,user_id,role,status)
select club_id,'c2222222-2222-4222-8222-222222222222','member','active' from tmp_club_a;

select test_as_user('c1111111-1111-4111-8111-111111111111');
create temporary table tmp_type_a as
select public.upsert_award_type(jsonb_build_object(
  'club_id', (select club_id from tmp_club_a),
  'name', '메달리스트',
  'method', 'rank',
  'criteria', jsonb_build_object('metric','gross','rank',1),
  'priority', 10
)) as tid;

create temporary table tmp_event_a as
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_club_a),
  'kind', 'tournament',
  'title', '가드대회',
  'starts_at', '2025-11-01T09:00:00Z'
)) as eid;

-- Club B (foreign award type)
select test_as_user('c3333333-3333-4333-8333-333333333333');
select public.create_club('시상가드B','golf',null,'KR','event_first',null);
create temporary table tmp_club_b as select id as club_id from clubs where name='시상가드B';
select test_as_user('c3333333-3333-4333-8333-333333333333');
create temporary table tmp_type_b as
select public.upsert_award_type(jsonb_build_object(
  'club_id', (select club_id from tmp_club_b),
  'name', '타클럽상',
  'method', 'manual'
)) as tid;

-- 1) 타 클럽 시상 항목 거부
select test_as_user('c1111111-1111-4111-8111-111111111111');
select throws_ok(
  format(
    $q$select public.confirm_awards(%L::uuid, jsonb_build_array(jsonb_build_object(
      'award_type_id', %L::uuid,
      'user_id', %L::uuid
    )), '[]'::jsonb)$q$,
    (select eid from tmp_event_a),
    (select tid from tmp_type_b),
    'c2222222-2222-4222-8222-222222222222'
  ),
  'P0001',
  'VALIDATION_FAILED',
  '타 클럽 award_type 거부'
);

-- 2) 비회원 거부
select throws_ok(
  format(
    $q$select public.confirm_awards(%L::uuid, jsonb_build_array(jsonb_build_object(
      'award_type_id', %L::uuid,
      'user_id', %L::uuid
    )), '[]'::jsonb)$q$,
    (select eid from tmp_event_a),
    (select tid from tmp_type_a),
    'c4444444-4444-4444-8444-444444444444'
  ),
  'P0001',
  'VALIDATION_FAILED',
  '비회원 수상자 거부'
);

-- 3) 자동 배정과 다른 수상자 + 사유 없음 거부
-- 순위 데이터가 없어 auto user=null 이므로 회원 지정은 override 필요
select throws_ok(
  format(
    $q$select public.confirm_awards(%L::uuid, jsonb_build_array(jsonb_build_object(
      'award_type_id', %L::uuid,
      'user_id', %L::uuid
    )), '[]'::jsonb)$q$,
    (select eid from tmp_event_a),
    (select tid from tmp_type_a),
    'c2222222-2222-4222-8222-222222222222'
  ),
  'P0001',
  'VALIDATION_FAILED',
  '사유 없는 수동 변경 거부'
);

select * from finish();
rollback;
