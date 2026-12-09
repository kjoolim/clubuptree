-- invoke_push_dispatch: 비밀 없어도 오류 없이 no-op / 클라이언트 EXECUTE 불가
begin;
create extension if not exists pgtap with schema extensions;
select plan(2);

select lives_ok(
  $$select public.invoke_push_dispatch()$$,
  'vault 비밀 없어도 invoke_push_dispatch no-op'
);

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id, nickname) values ('a1111111-1111-4111-8111-111111111111','o');

select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.invoke_push_dispatch()$$,
  '42501',
  null,
  'authenticated는 invoke_push_dispatch 실행 불가'
);

select * from finish();
rollback;
