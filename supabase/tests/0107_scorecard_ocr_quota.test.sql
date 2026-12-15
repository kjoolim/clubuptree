-- CLU-182: OCR 일일 한도
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

select has_table('public', 'club_scorecard_ocr_usage', 'club_scorecard_ocr_usage 테이블');
select has_function('public', 'consume_scorecard_ocr_quota', array['uuid', 'int']);
select ok(
  has_function_privilege('authenticated', 'public.consume_scorecard_ocr_quota(uuid,int)', 'EXECUTE'),
  'authenticated consume_scorecard_ocr_quota'
);
select ok(
  not has_table_privilege('authenticated', 'public.club_scorecard_ocr_usage', 'SELECT'),
  'authenticated는 usage 테이블 직접 SELECT 불가'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('e1070000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ocr-a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1070000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ocr-m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('e1070000-0000-4000-8000-000000000001','admin'),
 ('e1070000-0000-4000-8000-000000000002','member');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('e1070000-0000-4000-8000-000000000001');
select public.create_club('OCR클럽','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as select id as club_id from clubs where name='OCR클럽';
grant select on tmp_c to authenticated;

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select club_id from tmp_c),'e1070000-0000-4000-8000-000000000002','member','active');

select test_as_user('e1070000-0000-4000-8000-000000000002');
select throws_ok(
  $$select public.consume_scorecard_ocr_quota((select club_id from tmp_c), 2)$$,
  'P0001', 'FORBIDDEN', '일반 회원 OCR 한도 소비 거부'
);

select test_as_user('e1070000-0000-4000-8000-000000000001');
select is(
  public.consume_scorecard_ocr_quota((select club_id from tmp_c), 2),
  1,
  '첫 호출 후 remaining=1'
);
select is(
  public.consume_scorecard_ocr_quota((select club_id from tmp_c), 2),
  0,
  '둘째 호출 후 remaining=0'
);
select throws_ok(
  $$select public.consume_scorecard_ocr_quota((select club_id from tmp_c), 2)$$,
  'P0001', 'RATE_LIMITED', '한도 초과'
);

select * from finish();
rollback;
