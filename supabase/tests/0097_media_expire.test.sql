-- T-071: 예약 만료 정리 (TC-DB-MD-02) + service_role 전용 + idempotency P6
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ea@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','eb@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id, nickname) values
 ('a1111111-1111-4111-8111-111111111111','운영'),
 ('b2222222-2222-4222-8222-222222222222','회원');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('만료골프', 'golf', '서울 강남', 'KR', 'event_first', null);
reset role;
create temporary table tmp_g as select id as club from public.clubs where name = '만료골프';
grant select on tmp_g to authenticated, service_role;

insert into public.albums (id, club_id, title, created_by)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', club, '앨범', 'a1111111-1111-4111-8111-111111111111'
from tmp_g;

-- 만료 예약 + reserved media + reserved_bytes
insert into public.upload_reservations (id, club_id, user_id, bytes, expires_at)
select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', club,
       'a1111111-1111-4111-8111-111111111111', 5000, now() - interval '1 minute'
from tmp_g;

insert into public.media (
  id, club_id, album_id, uploader_id, kind, status, key_prefix, variants, sha256, total_bytes, reservation_id
)
select
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  club,
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  'a1111111-1111-4111-8111-111111111111',
  'image',
  'reserved',
  'clubs/' || club::text || '/albums/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1/cccccccc-cccc-4ccc-8ccc-ccccccccccc1/',
  '{"lg":{"bytes":4500},"th":{"bytes":500}}'::jsonb,
  'deadbeef',
  5000,
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
from tmp_g;

update public.storage_usage
set reserved_bytes = 5000
where club_id = (select club from tmp_g);

-- 미만료 예약은 유지
insert into public.upload_reservations (id, club_id, user_id, bytes, expires_at)
select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', club,
       'a1111111-1111-4111-8111-111111111111', 100, now() + interval '10 minutes'
from tmp_g;

select ok(
  not has_function_privilege(
    'authenticated',
    'public.expire_upload_reservations(timestamp with time zone)',
    'EXECUTE'
  ),
  'authenticated는 expire_upload_reservations 실행 불가'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.expire_upload_reservations(timestamp with time zone)',
    'EXECUTE'
  ),
  'anon은 expire_upload_reservations 실행 불가'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.expire_upload_reservations(timestamp with time zone)',
    'EXECUTE'
  ),
  'service_role만 expire_upload_reservations 실행 가능'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$insert into public.media_edge_idempotency (user_id, scope, key, response)
    values (
      'b2222222-2222-4222-8222-222222222222',
      'upload-init',
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
      '{}'::jsonb
    )$$,
  '42501',
  null,
  'P6: media_edge_idempotency 클라이언트 insert 거부'
);
reset role;

set local role service_role;
select is(
  (public.expire_upload_reservations(now())->>'expired')::int,
  1,
  'TC-DB-MD-02: 만료 예약 1건 정리'
);
reset role;

select is(
  (select reserved_bytes from public.storage_usage where club_id = (select club from tmp_g)),
  0::bigint,
  'TC-DB-MD-02: reserved_bytes 복구'
);
select is(
  (select count(*)::int from public.media where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1'),
  0,
  '만료 시 reserved media 삭제'
);
select is(
  (select count(*)::int from public.upload_reservations
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'),
  1,
  '미만료 예약은 유지'
);

select ok(
  not has_function_privilege('authenticated', 'public.media_bump_reserved(uuid, bigint)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.media_bump_reserved(uuid, bigint)', 'EXECUTE'),
  'media_bump_reserved 는 service_role만'
);
select ok(
  not has_function_privilege('authenticated', 'public.media_settle_upload(uuid,bigint,bigint,integer)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.media_settle_upload(uuid,bigint,bigint,integer)', 'EXECUTE'),
  'media_settle_upload 는 service_role만'
);
select ok(
  not has_function_privilege('authenticated', 'public.media_deduct_usage(uuid,bigint,integer)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.media_deduct_usage(uuid,bigint,integer)', 'EXECUTE'),
  'media_deduct_usage 는 service_role만'
);

select ok(
  exists (
    select 1 from public.merge_member_reference_targets()
    where table_name = 'media_edge_idempotency' and column_name = 'user_id'
  )
  and exists (
    select 1 from public.merge_member_composite_key_targets()
    where table_name = 'media_edge_idempotency' and column_name = 'user_id'
  ),
  'TC-DB-RS-04: media_edge_idempotency.user_id 병합 목록'
);

select * from finish();
rollback;
