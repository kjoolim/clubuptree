-- T-025: 회비 항목·납부 체크·미납 리마인드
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
select public.create_club('회비클럽','jokgu',null,'KR','event_first',null);
create temporary table tmp_club as select id as club_id from clubs where name='회비클럽';
reset role;
insert into club_members(club_id,user_id,role,status)
select club_id,'b2222222-2222-4222-8222-222222222222','member','active' from tmp_club;

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format(
    $q$select public.upsert_dues_item(jsonb_build_object(
      'club_id', %L::uuid, 'title', '1월', 'amount', 30000
    ))$q$,
    (select club_id from tmp_club)
  ),
  'P0001', 'FORBIDDEN', '회원은 회비 항목 생성 불가'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_item as
select public.upsert_dues_item(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'title', '2027년 1월 회비',
  'amount', 30000,
  'currency', 'KRW',
  'due_on', '2027-01-31'
)) as item_id;

select is(
  (public.set_dues_payment(
    (select item_id from tmp_item),
    'b2222222-2222-4222-8222-222222222222',
    true,
    null
  )->>'paid')::boolean,
  true,
  '납부 체크'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  ((public.list_club_dues((select club_id from tmp_club))->0->>'paid_by_me')::boolean),
  true,
  '회원은 본인 납부 현황만 확인'
);

-- 미납 리마인드: owner 미납 → 1건 이상
select test_as_user('a1111111-1111-4111-8111-111111111111');
select ok(
  public.send_dues_reminders((select item_id from tmp_item)) >= 1,
  '미납자 리마인드 enqueue'
);

reset role;
select is(
  (select count(*)::int from notifications where key='dues.reminder') >= 1,
  true,
  'dues.reminder 알림 생성'
);

-- TC-DB-RLS-07: 회원은 타인 dues_payments 조회 불가
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.set_dues_payment(
  (select item_id from tmp_item),
  'a1111111-1111-4111-8111-111111111111',
  true,
  null
);
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (
    select count(*)::int from dues_payments p
    join dues_items i on i.id = p.item_id
    where i.club_id = (select club_id from tmp_club)
      and p.user_id = 'a1111111-1111-4111-8111-111111111111'
  ),
  0,
  'TC-DB-RLS-07 회원은 타인 dues_payments 0행'
);

select * from finish();
rollback;
