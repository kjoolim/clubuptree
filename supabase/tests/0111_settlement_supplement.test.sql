-- CLU-186 0111: 선입금 수금·현금 일괄·프리셋·임박취소·장부 링크
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

select ok(
  has_function_privilege(
    'authenticated',
    'public.confirm_prepaid_payment(uuid, uuid)',
    'EXECUTE'
  ),
  'authenticated confirm_prepaid_payment'
);
select has_table('public', 'event_prepaid_payments', 'event_prepaid_payments');
select has_table('public', 'event_late_cancels', 'event_late_cancels');
select has_column('public', 'event_item_settlement_lines', 'method', 'settlement method');
select has_column('public', 'club_ledger_entries', 'prepaid_payment_id', 'ledger payment link');
select has_column('public', 'club_settings', 'settlement_preset', 'settlement_preset');

select ok(
  exists (
    select 1 from public.merge_member_composite_key_targets()
    where table_name = 'event_prepaid_payments' and column_name = 'user_id'
  ),
  'prepaid_payments composite merge'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('e1110000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','a111@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1110000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m111@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1110000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t111@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1110000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','w111@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname, is_placeholder) values
 ('e1110000-0000-4000-8000-000000000001','admin',false),
 ('e1110000-0000-4000-8000-000000000002','member',false),
 ('e1110000-0000-4000-8000-000000000003','treasurer',false),
 ('e1110000-0000-4000-8000-000000000004','wait',false);

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('e1110000-0000-4000-8000-000000000001');
select public.create_club('보완클럽','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as select id as club_id from clubs where name='보완클럽';
grant select on tmp_c to authenticated;

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select club_id from tmp_c),'e1110000-0000-4000-8000-000000000002','member','active'),
 ((select club_id from tmp_c),'e1110000-0000-4000-8000-000000000003','member','active'),
 ((select club_id from tmp_c),'e1110000-0000-4000-8000-000000000004','member','active');
update club_settings
set payer_user_id = 'e1110000-0000-4000-8000-000000000003',
    settlement_preset = 'golf_monthly',
    settlement_preset_config = jsonb_build_object('prepaidAmount', 50000, 'prepaidBalancePolicy', 'to_dues'),
    cancel_deadline_days = 3,
    late_cancel_policy = 'substitute_first'
where club_id = (select club_id from tmp_c);

select test_as_user('e1110000-0000-4000-8000-000000000001');
create temporary table tmp_e as
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_c),
  'title', '선입금 월례회',
  'kind', 'tournament',
  'starts_at', '2031-01-15T01:00:00Z'
)) as event_id;
grant select on tmp_e to authenticated;

select lives_ok(
  $$select public.apply_event_settlement_preset((select event_id from tmp_e))$$,
  '프리셋 적용'
);

select ok(
  exists (select 1 from event_prepaid where event_id = (select event_id from tmp_e) and amount_per_person = 50000),
  '프리셋으로 선입금 설정'
);

select test_as_user('e1110000-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.rsvp((select event_id from tmp_e), 'going')$$,
  '회원 참석'
);

select test_as_user('e1110000-0000-4000-8000-000000000003');
select lives_ok(
  $$select public.sync_event_prepaid_payments((select event_id from tmp_e))$$,
  '선입금 줄 동기화'
);

select test_as_user('e1110000-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.claim_prepaid_payment((select event_id from tmp_e))$$,
  '선입금 송금했어요'
);

select throws_ok(
  $$select public.confirm_prepaid_payment(
    (select event_id from tmp_e), 'e1110000-0000-4000-8000-000000000002')$$,
  'P0001', 'FORBIDDEN', '일반 회원 선입금 확인 거부'
);

select test_as_user('e1110000-0000-4000-8000-000000000003');
select lives_ok(
  $$select public.confirm_prepaid_payment(
    (select event_id from tmp_e), 'e1110000-0000-4000-8000-000000000002')$$,
  '총무 선입금 확인'
);

reset role;
select ok(
  exists (
    select 1 from club_ledger_entries e
    join event_prepaid_payments pp on pp.id = e.prepaid_payment_id
    where e.entry_type = 'prepaid_income'
      and pp.user_id = 'e1110000-0000-4000-8000-000000000002'
      and e.amount = 50000
  ),
  '선입금 확인 → prepaid_income 개별 링크'
);

select test_as_user('e1110000-0000-4000-8000-000000000003');
select lives_ok(
  $$select public.unconfirm_prepaid_payment(
    (select event_id from tmp_e),
    'e1110000-0000-4000-8000-000000000002',
    '계좌 오류'
  )$$,
  '선입금 확인 취소'
);

reset role;
select ok(
  exists (
    select 1 from club_ledger_entries
    where entry_type = 'settlement_correction'
      and note like '선입금 확인 취소%'
      and prepaid_payment_id is not null
  ),
  '확인 취소 → 해당 payment만 정정'
);

-- 현금 일괄
select test_as_user('e1110000-0000-4000-8000-000000000003');
select lives_ok(
  $$select public.confirm_cash_payments(
    'prepaid',
    (select event_id from tmp_e),
    array['e1110000-0000-4000-8000-000000000002']::uuid[]
  )$$,
  '선입금 현금 일괄 확인'
);

select is(
  (select method from event_prepaid_payments
   where event_id = (select event_id from tmp_e)
     and user_id = 'e1110000-0000-4000-8000-000000000002'),
  'cash',
  '현금 일괄 후 method=cash'
);

-- RSVP 경로: 마감 전 불참 → 기록 없이 환급 대기만 (starts_at=2031, deadline=3일)
select test_as_user('e1110000-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.rsvp((select event_id from tmp_e), 'not_going')$$,
  '마감 전 불참(RSVP)'
);

reset role;
select ok(
  not exists (
    select 1 from event_late_cancels
    where event_id = (select event_id from tmp_e)
      and user_id = 'e1110000-0000-4000-8000-000000000002'
      and status <> 'withdrawn'
  ),
  '마감 전 불참 → 임박 취소 기록 없음'
);
select is(
  (select refund_status from event_prepaid_payments
   where event_id = (select event_id from tmp_e)
     and user_id = 'e1110000-0000-4000-8000-000000000002'),
  'pending',
  '마감 전 불참 → 환급 대상(pending)'
);
select ok(
  exists (
    select 1 from event_prepaid_payments
    where event_id = (select event_id from tmp_e)
      and user_id = 'e1110000-0000-4000-8000-000000000002'
  ),
  'RSVP 변경 시 선입금 줄 동기화 유지(확인분)'
);

-- 다시 참석 → 환급 대기 해제
select test_as_user('e1110000-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.rsvp((select event_id from tmp_e), 'going')$$,
  '다시 참석'
);
reset role;
select is(
  (select refund_status from event_prepaid_payments
   where event_id = (select event_id from tmp_e)
     and user_id = 'e1110000-0000-4000-8000-000000000002'),
  'none',
  '다시 참석 → refund none'
);

-- 마감 후 불참 → 자동 임박 취소
reset role;
update events set starts_at = timezone('utc', now()) + interval '12 hours'
where id = (select event_id from tmp_e);

select test_as_user('e1110000-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.rsvp((select event_id from tmp_e), 'not_going')$$,
  '마감 후 불참(RSVP 자동)'
);

reset role;
select is(
  (select status from event_late_cancels
   where event_id = (select event_id from tmp_e)
     and user_id = 'e1110000-0000-4000-8000-000000000002'),
  'pending_substitute',
  '마감 후 RSVP 불참 → 자동 pending_substitute'
);

-- 다시 참석 → 미처리 철회
select test_as_user('e1110000-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.rsvp((select event_id from tmp_e), 'going')$$,
  '임박 취소 후 다시 참석'
);
reset role;
select is(
  (select status from event_late_cancels
   where event_id = (select event_id from tmp_e)
     and user_id = 'e1110000-0000-4000-8000-000000000002'),
  'withdrawn',
  '다시 참석 → withdrawn'
);

-- 운영진 대리 불참 → 자동 기록
select test_as_user('e1110000-0000-4000-8000-000000000001');
select lives_ok(
  $$select public.set_member_rsvp(
    (select event_id from tmp_e),
    'e1110000-0000-4000-8000-000000000002',
    'not_going'
  )$$,
  '운영진 대리 불참'
);
reset role;
select is(
  (select status from event_late_cancels
   where event_id = (select event_id from tmp_e)
     and user_id = 'e1110000-0000-4000-8000-000000000002'),
  'pending_substitute',
  '운영진 대리 → 자동 임박 취소 재기록'
);

select test_as_user('e1110000-0000-4000-8000-000000000001');
select lives_ok(
  $$select public.assign_late_cancel_substitute(
    (select event_id from tmp_e),
    'e1110000-0000-4000-8000-000000000002',
    'e1110000-0000-4000-8000-000000000004'
  )$$,
  '대체 지정'
);

select is(
  (select status from event_late_cancels
   where event_id = (select event_id from tmp_e)
     and user_id = 'e1110000-0000-4000-8000-000000000002'),
  'substituted',
  '대체 성공'
);

-- 정액 차액 장부
create temporary table tmp_lunch as
select public.upsert_event_item(jsonb_build_object(
  'event_id', (select event_id from tmp_e),
  'kind', 'lunch',
  'title', '점심',
  'sort_order', 1
)) as item_id;
grant select on tmp_lunch to authenticated;

select public.set_member_item_rsvp(
  (select item_id from tmp_lunch),
  'e1110000-0000-4000-8000-000000000002',
  true, 0, '{}'
);
select public.upsert_event_item_settlement(
  (select item_id from tmp_lunch),
  jsonb_build_object(
    'payer_type', 'treasurer',
    'payer_user_id', 'e1110000-0000-4000-8000-000000000003',
    'split_type', 'equal',
    'total_amount', 90000
  )
);
select public.save_settlement_lines(
  (select item_id from tmp_lunch),
  jsonb_build_array(
    jsonb_build_object('user_id','e1110000-0000-4000-8000-000000000002','included',true,'amount',90000,'amount_fixed',false)
  ),
  0
);

select lives_ok(
  $$select public.record_flat_cash_diff((select item_id from tmp_lunch), 20000)$$,
  '정액 차액 장부'
);

reset role;
select ok(
  exists (
    select 1 from club_ledger_entries
    where item_id = (select item_id from tmp_lunch)
      and entry_type = 'dues_expense'
      and amount = 70000
  ),
  '정액 1인 2만×1 < 실비 9만 → dues_expense'
);

select is(
  public._late_cancel_fee(50000, 'percent_charge', 50, false),
  25000::bigint,
  '위약 비율 계산'
);

select is(
  public._late_cancel_fee(50000, 'substitute_first', 0, true),
  0::bigint,
  '대체 성공 위약 0'
);

select * from finish();
rollback;
