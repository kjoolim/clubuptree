-- CLU-186 0112: 선입금 환급 완료·되돌리기·장부 링크
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

select ok(
  has_function_privilege(
    'authenticated',
    'public.set_prepaid_refund_status(uuid, uuid, text, bigint, text)',
    'EXECUTE'
  ),
  'authenticated set_prepaid_refund_status'
);

select has_column('public', 'event_prepaid_payments', 'refund_amount', 'refund_amount');
select has_column('public', 'event_prepaid_payments', 'refund_method', 'refund_method');
select has_column('public', 'event_prepaid_payments', 'refunded_at', 'refunded_at');
select has_column('public', 'event_prepaid_payments', 'refunded_by', 'refunded_by');

select ok(
  exists (
    select 1 from public.merge_member_reference_targets()
    where table_name = 'event_prepaid_payments' and column_name = 'refunded_by'
  ),
  'refunded_by merge target'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('e1120000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','a112@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1120000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m112@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1120000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t112@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname, is_placeholder) values
 ('e1120000-0000-4000-8000-000000000001','admin',false),
 ('e1120000-0000-4000-8000-000000000002','member',false),
 ('e1120000-0000-4000-8000-000000000003','treasurer',false);

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('e1120000-0000-4000-8000-000000000001');
select public.create_club('환급클럽','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as select id as club_id from clubs where name='환급클럽';
grant select on tmp_c to authenticated;

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select club_id from tmp_c),'e1120000-0000-4000-8000-000000000002','member','active'),
 ((select club_id from tmp_c),'e1120000-0000-4000-8000-000000000003','member','active');
update club_settings
set payer_user_id = 'e1120000-0000-4000-8000-000000000003'
where club_id = (select club_id from tmp_c);

select test_as_user('e1120000-0000-4000-8000-000000000001');
create temporary table tmp_e as
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_c),
  'title', '환급 일정',
  'kind', 'tournament',
  'starts_at', '2031-06-01T01:00:00Z'
)) as event_id;
grant select on tmp_e to authenticated;

select lives_ok(
  $$select public.upsert_event_prepaid(
    (select event_id from tmp_e),
    jsonb_build_object(
      'amount_per_person', 40000,
      'currency', 'KRW',
      'included_kinds', '["round"]'::jsonb,
      'balance_policy', 'refund'
    )
  )$$,
  '선입금 설정'
);

select test_as_user('e1120000-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.rsvp((select event_id from tmp_e), 'going')$$,
  '회원 참석'
);

select test_as_user('e1120000-0000-4000-8000-000000000003');
select lives_ok(
  $$select public.sync_event_prepaid_payments((select event_id from tmp_e))$$,
  '선입금 줄 동기화'
);
select lives_ok(
  $$select public.confirm_prepaid_payment(
    (select event_id from tmp_e), 'e1120000-0000-4000-8000-000000000002')$$,
  '총무 선입금 확인'
);

-- 불참 → pending 환급
select test_as_user('e1120000-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.rsvp((select event_id from tmp_e), 'not_going')$$,
  '불참 → 환급 대기'
);
reset role;
select is(
  (select refund_status from event_prepaid_payments
   where event_id = (select event_id from tmp_e)
     and user_id = 'e1120000-0000-4000-8000-000000000002'),
  'pending',
  '환급 pending'
);

-- 일반 회원 거부
select test_as_user('e1120000-0000-4000-8000-000000000002');
select throws_ok(
  $$select public.set_prepaid_refund_status(
    (select event_id from tmp_e),
    'e1120000-0000-4000-8000-000000000002',
    'refunded',
    40000,
    'transfer'
  )$$,
  'P0001', 'FORBIDDEN', '일반 회원 환급 거부'
);

-- 총무 환급 완료
select test_as_user('e1120000-0000-4000-8000-000000000003');
select lives_ok(
  $$select public.set_prepaid_refund_status(
    (select event_id from tmp_e),
    'e1120000-0000-4000-8000-000000000002',
    'refunded',
    40000,
    'transfer'
  )$$,
  '총무 환급 완료'
);

reset role;
select ok(
  exists (
    select 1 from club_ledger_entries e
    join event_prepaid_payments pp on pp.id = e.prepaid_payment_id
    where e.entry_type = 'prepaid_refund'
      and pp.user_id = 'e1120000-0000-4000-8000-000000000002'
      and e.amount = 40000
      and e.reverses_id is null
      and not exists (select 1 from club_ledger_entries c where c.reverses_id = e.id)
  ),
  '환급 → prepaid_refund 개별 링크'
);
select is(
  (select refund_method from event_prepaid_payments
   where event_id = (select event_id from tmp_e)
     and user_id = 'e1120000-0000-4000-8000-000000000002'),
  'transfer',
  'refund_method=transfer'
);
select is(
  (select refunded_by from event_prepaid_payments
   where event_id = (select event_id from tmp_e)
     and user_id = 'e1120000-0000-4000-8000-000000000002'),
  'e1120000-0000-4000-8000-000000000003'::uuid,
  'refunded_by=총무'
);

-- 되돌리기
select test_as_user('e1120000-0000-4000-8000-000000000003');
select lives_ok(
  $$select public.set_prepaid_refund_status(
    (select event_id from tmp_e),
    'e1120000-0000-4000-8000-000000000002',
    'pending',
    null,
    null
  )$$,
  '환급 되돌리기'
);

reset role;
select is(
  (select refund_status from event_prepaid_payments
   where event_id = (select event_id from tmp_e)
     and user_id = 'e1120000-0000-4000-8000-000000000002'),
  'pending',
  '되돌리기 후 pending'
);
select ok(
  exists (
    select 1 from club_ledger_entries
    where entry_type = 'settlement_correction'
      and note = '선입금 환급 되돌리기'
      and prepaid_payment_id is not null
  ),
  '되돌리기 → 해당 payment만 정정'
);

select * from finish();
rollback;
