-- T-028: 찬조 등록·공개 범위·현금/물품 제약·재정 요약
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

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
select public.create_club('찬조클럽','jokgu',null,'KR','event_first',null);
create temporary table tmp_club as select id as club_id from clubs where name='찬조클럽';
reset role;
insert into club_members(club_id,user_id,role,status)
select club_id,'b2222222-2222-4222-8222-222222222222','member','active' from tmp_club;

-- TC-DB-SP-02: 현금 금액 없음 / 물품 품목 없음
select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  format(
    $q$select public.add_sponsorship(jsonb_build_object(
      'club_id', %L::uuid, 'sponsor_name', '외부', 'kind', 'cash',
      'received_on', '2027-03-01'
    ))$q$,
    (select club_id from tmp_club)
  ),
  'P0001', 'VALIDATION_FAILED', 'TC-DB-SP-02 현금 찬조는 금액 필수'
);
select throws_ok(
  format(
    $q$select public.add_sponsorship(jsonb_build_object(
      'club_id', %L::uuid, 'sponsor_name', '외부', 'kind', 'goods',
      'received_on', '2027-03-01'
    ))$q$,
    (select club_id from tmp_club)
  ),
  'P0001', 'VALIDATION_FAILED', 'TC-DB-SP-02 물품 찬조는 품목 필수'
);

create temporary table tmp_sp as
select public.add_sponsorship(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'sponsor_user_id', 'b2222222-2222-4222-8222-222222222222',
  'kind', 'cash',
  'amount', 100000,
  'received_on', '2027-03-01',
  'visibility', 'admins'
)) as sid;

select public.add_sponsorship(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'sponsor_name', '외부후원',
  'kind', 'goods',
  'item', '생수 20병',
  'received_on', '2027-04-01',
  'visibility', 'members'
));

-- 타인 admins 전용 (회원에게 안 보여야 함)
select public.add_sponsorship(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'sponsor_user_id', 'a1111111-1111-4111-8111-111111111111',
  'kind', 'cash',
  'amount', 50000,
  'received_on', '2027-05-01',
  'visibility', 'admins'
));

-- TC-DB-SP-01: 회원은 admins 가시성 본인만
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  jsonb_array_length(public.list_club_sponsorships((select club_id from tmp_club), 2027)),
  2,
  'TC-DB-SP-01 회원: 본인 admins + members 공개 (타인 admins 제외)'
);
select is(
  (
    select count(*)::int
    from jsonb_array_elements(public.list_club_sponsorships((select club_id from tmp_club), 2027)) e
    where e->>'sponsor_user_id' = 'a1111111-1111-4111-8111-111111111111'
  ),
  0,
  'TC-DB-SP-01 타인 admins 찬조 미노출'
);

reset role;
select is(
  (select count(*)::int from sponsorships
    where club_id=(select club_id from tmp_club) and visibility='admins'),
  2,
  'admins 가시성 행 2건 존재'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (public.sponsorship_summary((select club_id from tmp_club), 2027)->>'total_cash')::bigint,
  150000::bigint,
  '연도별 현금 합계'
);

select is(
  (public.club_finance_summary((select club_id from tmp_club), 2027)->>'sponsorship_goods_count')::int,
  1,
  '재정 요약 물품 건수'
);

select is(
  (public.delete_sponsorship((select sid from tmp_sp))->>'ok')::boolean,
  true,
  '찬조 삭제'
);

select * from finish();
rollback;
