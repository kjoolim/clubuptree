-- dues_payments 충돌 병합 + 복합키 가드
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

-- 가드: merge 대상 열이 PK/UNIQUE에 속하면 composite-key 특수처리 목록에 있어야 함
select is(
  (
    select count(*)::int
    from public.merge_member_reference_targets() t
    where exists (
      select 1
      from pg_constraint c
      join pg_class rel on rel.oid = c.conrelid
      join pg_namespace nsp on nsp.oid = rel.relnamespace
      join lateral unnest(c.conkey) with ordinality as cols(attnum, ord) on true
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = cols.attnum
      where c.contype in ('p', 'u')
        and nsp.nspname = 'public'
        and rel.relname = t.table_name
        and a.attname = t.column_name
    )
    and not exists (
      select 1 from public.merge_member_composite_key_targets() s
      where s.table_name = t.table_name and s.column_name = t.column_name
    )
  ),
  0,
  'PK/UNIQUE merge 대상 열은 composite-key 특수처리 목록에 있음'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select x.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', x.email,
       crypt('pw', gen_salt('bf')), now(), '{"provider":"email"}'::jsonb, '{}'::jsonb, now(), now()
from (values
  ('a1111111-1111-4111-8111-111111111111'::uuid, 'o@ex.com'),
  ('e5555555-5555-4555-8555-555555555555'::uuid, 'ph@ex.com'),
  ('f6666666-6666-4666-8666-666666666666'::uuid, 'claim@ex.com')
) as x(id, email);
insert into public.profiles(id, nickname, is_placeholder) values
 ('a1111111-1111-4111-8111-111111111111','o',false),
 ('e5555555-5555-4555-8555-555555555555','명부',true),
 ('f6666666-6666-4666-8666-666666666666','실계정',false);

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('병합회비','jokgu',null,'KR','event_first',null);
create temporary table tmp_club as select id as club_id from clubs where name='병합회비';
reset role;

-- 명부만 클럽 회원 (실계정은 claim 전에 비회원 — RS-05 회피)
insert into club_members(club_id,user_id,role,status)
select club_id, 'e5555555-5555-4555-8555-555555555555', 'member', 'active' from tmp_club;

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_item as
select public.upsert_dues_item(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'title', '병합회비항목',
  'amount', 10000
)) as item_id;

-- 실계정: unpaid, 명부: paid → 병합 후 paid=true
select public.set_dues_payment(
  (select item_id from tmp_item),
  'f6666666-6666-4666-8666-666666666666',
  false,
  '실계정미납'
);
select public.set_dues_payment(
  (select item_id from tmp_item),
  'e5555555-5555-4555-8555-555555555555',
  true,
  '명부납부'
);

create temporary table tmp_link as
select substring(
  (public.create_roster_link(
    (select club_id from tmp_club),
    'e5555555-5555-4555-8555-555555555555',
    7
  )->>'url') from '[^/]+$'
) as token;

select test_as_user('f6666666-6666-4666-8666-666666666666');
select lives_ok(
  format($q$select public.claim_roster_member(%L)$q$, (select token from tmp_link)),
  '동일 item dues_payments 충돌 시 claim_roster_member 성공'
);

reset role;
select is(
  (select paid from dues_payments
    where item_id = (select item_id from tmp_item)
      and user_id = 'f6666666-6666-4666-8666-666666666666'),
  true,
  '병합 결과 paid=true (명부 납부 승)'
);

select * from finish();
rollback;
