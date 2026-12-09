-- T-014: TC-DB-INV-03·04·05·06·07·08·09·13
-- INV-05의 운영진 알림 1건은 notifications 테이블(T-024)이 없어 status=pending만 검사한다.
-- INV-07의 동의 기록 생성은 회칙 버전 테이블(T-065)이 없어 VALIDATION_FAILED만 검사한다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','l@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ban@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e7777777-7777-4777-8777-777777777777','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','m'),
 ('c3333333-3333-4333-8333-333333333333','l'),
 ('d4444444-4444-4444-8444-444444444444','ban'),
 ('e7777777-7777-4777-8777-777777777777','p');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('가입클럽','jokgu',null,'KR','event_first',null);
select public.update_club_settings(
  (select id from clubs where name='가입클럽'),
  '{"join_mode":"auto"}'::jsonb
);

create temporary table tmp_codes (label text primary key, code char(6));
insert into tmp_codes
select 'expired', (public.create_invite((select id from clubs where name='가입클럽'), now() - interval '1 minute', null))->>'code';
insert into tmp_codes
select 'revoked', (public.create_invite((select id from clubs where name='가입클럽')))->>'code';
insert into tmp_codes
select 'exhausted', (public.create_invite((select id from clubs where name='가입클럽'), null, 1))->>'code';
insert into tmp_codes
select 'auto', (public.create_invite((select id from clubs where name='가입클럽')))->>'code';

reset role;
update public.invites set revoked_at = now() where code = (select code from tmp_codes where label='revoked');
update public.invites set used_count = 1 where code = (select code from tmp_codes where label='exhausted');

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.accept_invite((select code from tmp_codes where label='expired'))$$,
  'P0001', 'INVITE_INVALID', 'TC-DB-INV-03 만료'
);
select throws_ok(
  $$select public.accept_invite((select code from tmp_codes where label='revoked'))$$,
  'P0001', 'INVITE_INVALID', 'TC-DB-INV-03 폐기'
);
select throws_ok(
  $$select public.accept_invite((select code from tmp_codes where label='exhausted'))$$,
  'P0001', 'INVITE_INVALID', 'TC-DB-INV-03 사용 한도'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.update_club_settings(
  (select id from clubs where name='가입클럽'),
  '{"require_real_name":true}'::jsonb
);
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.accept_invite((select code from tmp_codes where label='auto'), null, null)$$,
  'P0001', 'VALIDATION_FAILED', 'TC-DB-INV-06 실명 없이'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.update_club_settings(
  (select id from clubs where name='가입클럽'),
  '{"require_real_name":false}'::jsonb
);
-- require_bylaw_consent는 update_club_settings allow-list 밖 → 테스트 픽스처만 슈퍼유저
reset role;
update public.club_settings
set require_bylaw_consent=true
where club_id=(select id from clubs where name='가입클럽');
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.accept_invite((select code from tmp_codes where label='auto'), null, null)$$,
  'P0001', 'VALIDATION_FAILED', 'TC-DB-INV-07 회칙 버전 없이'
);

reset role;
update public.club_settings set require_bylaw_consent=false where club_id=(select id from clubs where name='가입클럽');
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (public.accept_invite((select code from tmp_codes where label='auto')))->>'status',
  'active',
  'TC-DB-INV-04 자동가입 active'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.update_club_settings(
  (select id from clubs where name='가입클럽'),
  '{"join_mode":"approval"}'::jsonb
);
insert into tmp_codes
select 'pending', (public.create_invite((select id from clubs where name='가입클럽')))->>'code';
select test_as_user('e7777777-7777-4777-8777-777777777777');
select is(
  (public.accept_invite((select code from tmp_codes where label='pending')))->>'status',
  'pending',
  'TC-DB-INV-05 승인제 pending'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_codes
select 'rejoin', (public.create_invite((select id from clubs where name='가입클럽')))->>'code';

reset role;
insert into club_members(club_id,user_id,role,status,xp,level)
select id,'c3333333-3333-4333-8333-333333333333','member','left',42,3 from clubs where name='가입클럽';

select test_as_user('c3333333-3333-4333-8333-333333333333');
select is(
  (public.accept_invite((select code from tmp_codes where label='rejoin')))->>'restored',
  'true',
  'TC-DB-INV-08 restored'
);
select is(
  (select xp from club_members where user_id='c3333333-3333-4333-8333-333333333333'),
  42::bigint,
  'xp 유지'
);

reset role;
insert into club_members(club_id,user_id,role,status,rejoin_blocked)
select id,'d4444444-4444-4444-8444-444444444444','member','banned',true from clubs where name='가입클럽';
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_codes
select 'ban', (public.create_invite((select id from clubs where name='가입클럽')))->>'code';

select test_as_user('d4444444-4444-4444-8444-444444444444');
select throws_ok(
  $$select public.accept_invite((select code from tmp_codes where label='ban'))$$,
  'P0001',
  'REJOIN_BLOCKED',
  'TC-DB-INV-09 차단'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.update_club_settings(
  (select id from clubs where name='가입클럽'),
  '{"join_mode":"auto"}'::jsonb
);
reset role;
update public.club_members set rejoin_blocked=false
where user_id='d4444444-4444-4444-8444-444444444444';
select test_as_user('d4444444-4444-4444-8444-444444444444');
select is(
  (public.accept_invite((select code from tmp_codes where label='ban')))->>'status',
  'active',
  'TC-DB-INV-09 차단 해제 후 재가입'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_codes
select 'idem', (public.create_invite((select id from clubs where name='가입클럽')))->>'code';
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (public.accept_invite((select code from tmp_codes where label='idem')))->>'status',
  'active',
  'TC-DB-INV-13 멱등'
);

select * from finish();
rollback;
