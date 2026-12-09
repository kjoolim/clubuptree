-- T-043: saved_group_constraints · RLS · RPC smoke
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select x.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', x.email,
       crypt('pw', gen_salt('bf')), now(), '{"provider":"email"}'::jsonb, '{}'::jsonb, now(), now()
from (values
  ('a1111111-1111-4111-8111-111111111111'::uuid, 'o@ex.com'),
  ('b2222222-2222-4222-8222-222222222222'::uuid, 'm1@ex.com')
) as x(id, email);
insert into public.profiles(id, nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','m1');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('조건클럽','golf',null,'KR','event_first',null);
create temporary table tmp_club as select id as club_id from clubs where name='조건클럽';
reset role;
insert into club_members(club_id,user_id,role,status)
select club_id,'b2222222-2222-4222-8222-222222222222','member','active' from tmp_club;

-- 운영진 upsert
select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_sc as
select public.upsert_saved_group_constraint(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'label', '부부 함께',
  'constraint_def', jsonb_build_object('type','same','members', jsonb_build_array('a','b'))
)) as sid;

select isnt_empty(
  format($q$select * from public.list_saved_group_constraints(%L::uuid)$q$, (select club_id from tmp_club)),
  '회원이 저장 조건 목록 조회'
);

-- 일반 회원도 읽기
select test_as_user('b2222222-2222-4222-8222-222222222222');
select isnt_empty(
  format($q$select * from public.saved_group_constraints where club_id = %L$q$, (select club_id from tmp_club)),
  'P13 회원 SELECT'
);

-- 일반 회원 직접 INSERT 거부
select throws_ok(
  format(
    $q$insert into public.saved_group_constraints(club_id, label, constraint_def)
      values (%L, 'x', '{"type":"same"}'::jsonb)$q$,
    (select club_id from tmp_club)
  ),
  '42501',
  null,
  '회원 직접 INSERT 불가'
);

-- 회원 upsert 불가
select throws_ok(
  format(
    $q$select public.upsert_saved_group_constraint(jsonb_build_object(
      'club_id', %L, 'label', '해킹', 'constraint_def', jsonb_build_object('type','diff')
    ))$q$,
    (select club_id from tmp_club)
  ),
  'P0001',
  'FORBIDDEN',
  '회원 upsert 불가'
);

reset role;
select ok(
  exists (
    select 1 from public.merge_member_reference_targets() t
    where t.table_name = 'saved_group_constraints' and t.column_name = 'created_by'
  ),
  'merge 목록에 saved_group_constraints.created_by'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  format($q$select public.delete_saved_group_constraint(%L::uuid)$q$, (select sid from tmp_sc)),
  '운영진 soft delete'
);

select * from finish();
rollback;