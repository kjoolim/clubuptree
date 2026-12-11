-- T-048: revoke_award — 비운영진 거부 · 사유 필수 · 감사 로그 · 멱등
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('d1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','rao@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ram@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('d1111111-1111-4111-8111-111111111111','owner'),
 ('d2222222-2222-4222-8222-222222222222','mem');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('d1111111-1111-4111-8111-111111111111');
select public.create_club('시상취소클럽','golf',null,'KR','event_first',null);
create temporary table tmp_club as select id as club_id from clubs where name='시상취소클럽';

set local role postgres;
insert into club_members(club_id,user_id,role,status)
select club_id,'d2222222-2222-4222-8222-222222222222','member','active' from tmp_club;

select test_as_user('d1111111-1111-4111-8111-111111111111');
create temporary table tmp_type as
select public.upsert_award_type(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'name', '메달리스트',
  'method', 'manual'
)) as tid;

create temporary table tmp_event as
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'kind', 'tournament',
  'title', '11월 월례',
  'starts_at', '2025-11-01T09:00:00Z'
)) as eid;

select public.confirm_awards(
  (select eid from tmp_event),
  jsonb_build_array(jsonb_build_object(
    'award_type_id', (select tid from tmp_type),
    'user_id', 'd2222222-2222-4222-8222-222222222222'::uuid,
    'basis', '{}'::jsonb
  ))
);

create temporary table tmp_grant as
select id as grant_id
from award_grants
where event_id = (select eid from tmp_event)
  and award_type_id = (select tid from tmp_type)
  and user_id = 'd2222222-2222-4222-8222-222222222222'
  and status = 'granted';

-- 사유 빈 문자열 거부
select throws_ok(
  format(
    $q$select public.revoke_award(%L::uuid, '   ')$q$,
    (select grant_id from tmp_grant)
  ),
  'P0001',
  'VALIDATION_FAILED',
  '사유 필수'
);

-- 비운영진 거부
select test_as_user('d2222222-2222-4222-8222-222222222222');
select throws_ok(
  format(
    $q$select public.revoke_award(%L::uuid, '잘못 확정')$q$,
    (select grant_id from tmp_grant)
  ),
  'P0001',
  'FORBIDDEN',
  '비운영진 거부'
);

-- 운영진 취소
select test_as_user('d1111111-1111-4111-8111-111111111111');
select lives_ok(
  format(
    $q$select public.revoke_award(%L::uuid, '잘못 확정')$q$,
    (select grant_id from tmp_grant)
  ),
  '운영진 취소'
);

select is(
  (select status from award_grants where id = (select grant_id from tmp_grant)),
  'revoked',
  'status=revoked'
);

select is(
  (select count(*)::int from audit_logs
   where club_id = (select club_id from tmp_club)
     and action = 'award.revoke'
     and target->>'grant_id' = (select grant_id from tmp_grant)::text
     and target->>'reason' = '잘못 확정'),
  1,
  '감사 로그'
);

-- 멱등: 두 번째 호출도 성공, 감사 로그는 1건 유지
select lives_ok(
  format(
    $q$select public.revoke_award(%L::uuid, '다시 눌러도')$q$,
    (select grant_id from tmp_grant)
  ),
  '멱등 재호출'
);

select is(
  (select count(*)::int from audit_logs
   where club_id = (select club_id from tmp_club)
     and action = 'award.revoke'
     and target->>'grant_id' = (select grant_id from tmp_grant)::text),
  1,
  '멱등 시 감사 로그 중복 없음'
);

select * from finish();
rollback;
