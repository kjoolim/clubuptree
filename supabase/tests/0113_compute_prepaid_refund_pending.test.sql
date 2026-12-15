-- CLU-186 0113: 잔액 계산 시 refund 정책이면 refund_status=pending
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

select ok(
  has_function_privilege(
    'authenticated',
    'public.compute_prepaid_balances(uuid)',
    'EXECUTE'
  ),
  'authenticated compute_prepaid_balances'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('e1130000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','a113@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1130000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m113@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1130000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t113@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname, is_placeholder) values
 ('e1130000-0000-4000-8000-000000000001','admin',false),
 ('e1130000-0000-4000-8000-000000000002','member',false),
 ('e1130000-0000-4000-8000-000000000003','treasurer',false);

create or replace function test_as_user_113(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user_113('e1130000-0000-4000-8000-000000000001');
select public.create_club('잔액환급클럽','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c113 as select id as club_id from clubs where name='잔액환급클럽';
grant select on tmp_c113 to authenticated;

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select club_id from tmp_c113),'e1130000-0000-4000-8000-000000000002','member','active'),
 ((select club_id from tmp_c113),'e1130000-0000-4000-8000-000000000003','member','active');
update club_settings
set payer_user_id = 'e1130000-0000-4000-8000-000000000003'
where club_id = (select club_id from tmp_c113);

select test_as_user_113('e1130000-0000-4000-8000-000000000001');
create temporary table tmp_e113 as
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_c113),
  'title', '잔액 환급 일정',
  'kind', 'tournament',
  'starts_at', '2032-06-01T01:00:00Z'
)) as event_id;
grant select on tmp_e113 to authenticated;

select lives_ok(
  $$select public.upsert_event_prepaid(
    (select event_id from tmp_e113),
    jsonb_build_object(
      'amount_per_person', 50000,
      'currency', 'KRW',
      'included_kinds', '["dinner"]'::jsonb,
      'balance_policy', 'refund'
    )
  )$$,
  '선입금 refund 정책'
);

select test_as_user_113('e1130000-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.rsvp((select event_id from tmp_e113), 'going')$$,
  '회원 참석'
);

select test_as_user_113('e1130000-0000-4000-8000-000000000003');
select lives_ok(
  $$select public.sync_event_prepaid_payments((select event_id from tmp_e113))$$,
  '선입금 sync'
);
select lives_ok(
  $$select public.confirm_prepaid_payment(
    (select event_id from tmp_e113), 'e1130000-0000-4000-8000-000000000002')$$,
  '선입금 확인'
);

select test_as_user_113('e1130000-0000-4000-8000-000000000001');
create temporary table tmp_i113 as
select public.upsert_event_item(jsonb_build_object(
  'event_id', (select event_id from tmp_e113),
  'kind', 'dinner',
  'title', '저녁',
  'sort_order', 2
)) as item_id;
grant select on tmp_i113 to authenticated;

select lives_ok(
  $$select public.upsert_event_item_settlement(
    (select item_id from tmp_i113),
    jsonb_build_object(
      'payer_type', 'treasurer',
      'payer_user_id', 'e1130000-0000-4000-8000-000000000003',
      'subsidy_type', 'none',
      'split_type', 'manual',
      'total_amount', 30000
    )
  )$$,
  '저녁 정산 설정'
);

select lives_ok(
  $$select public.save_settlement_lines(
    (select item_id from tmp_i113),
    jsonb_build_array(jsonb_build_object(
      'user_id', 'e1130000-0000-4000-8000-000000000002',
      'included', true,
      'amount', 30000,
      'amount_fixed', true,
      'tier', 'member',
      'guest_count', 0
    )),
    0
  )$$,
  '저녁 줄'
);

select lives_ok(
  $$select public.confirm_event_item_settlement((select item_id from tmp_i113))$$,
  '저녁 확정'
);

select test_as_user_113('e1130000-0000-4000-8000-000000000003');
select lives_ok(
  $$select public.compute_prepaid_balances((select event_id from tmp_e113))$$,
  '잔액 계산'
);

select is(
  (
    select balance_amount from public.event_prepaid_payments
    where event_id = (select event_id from tmp_e113)
      and user_id = 'e1130000-0000-4000-8000-000000000002'
  ),
  20000::bigint,
  '잔액 2만원'
);

select is(
  (
    select refund_status from public.event_prepaid_payments
    where event_id = (select event_id from tmp_e113)
      and user_id = 'e1130000-0000-4000-8000-000000000002'
  ),
  'pending',
  '환급 정책이면 pending'
);

-- 참석 유지 + sync 후에도 잔액 환급 pending 유지
select lives_ok(
  $$select public.sync_event_prepaid_payments((select event_id from tmp_e113))$$,
  'sync after balance'
);

select is(
  (
    select refund_status from public.event_prepaid_payments
    where event_id = (select event_id from tmp_e113)
      and user_id = 'e1130000-0000-4000-8000-000000000002'
  ),
  'pending',
  'going+balance>0 pending은 sync가 지우지 않음'
);

-- flat_cash: 정액합 ≠ 실비여도 확정, 차액은 회비 장부
set local role postgres;
update public.club_settings
set settlement_preset = 'flat_cash',
    settlement_preset_config = '{"flatAmount":20000,"defaultMethod":"cash"}'::jsonb
where club_id = (select club_id from tmp_c113);

select test_as_user_113('e1130000-0000-4000-8000-000000000001');
create temporary table tmp_flat113 as
select public.upsert_event_item(jsonb_build_object(
  'event_id', (select event_id from tmp_e113),
  'kind', 'other',
  'title', '정액 코트비',
  'sort_order', 9
)) as item_id;
grant select on tmp_flat113 to authenticated;

select lives_ok(
  $$select public.upsert_event_item_settlement(
    (select item_id from tmp_flat113),
    jsonb_build_object(
      'payer_type', 'treasurer',
      'payer_user_id', 'e1130000-0000-4000-8000-000000000003',
      'subsidy_type', 'none',
      'split_type', 'manual',
      'total_amount', 30000
    )
  )$$,
  'flat_cash 실비 3만'
);

select lives_ok(
  $$select public.save_settlement_lines(
    (select item_id from tmp_flat113),
    jsonb_build_array(
      jsonb_build_object(
        'user_id', 'e1130000-0000-4000-8000-000000000002',
        'included', true,
        'amount', 20000,
        'amount_fixed', true,
        'tier', 'member',
        'guest_count', 0
      )
    ),
    0
  )$$,
  'flat_cash 정액 2만'
);

select is(
  (
    select settlement_mode from public.event_item_settlements
    where item_id = (select item_id from tmp_flat113)
  ),
  'flat_cash',
  '클럽 flat_cash면 upsert가 모드 스냅샷'
);

select lives_ok(
  $$select public.confirm_event_item_settlement((select item_id from tmp_flat113))$$,
  'flat_cash 실비≠정액합 확정'
);

select is(
  (
    select remainder_amount from public.event_item_settlements
    where item_id = (select item_id from tmp_flat113)
  ),
  10000::bigint,
  'flat_cash remainder = 실비−정액합'
);

reset role;
select ok(
  exists (
    select 1 from public.club_ledger_entries
    where item_id = (select item_id from tmp_flat113)
      and entry_type = 'dues_expense'
      and amount = 10000
      and reverses_id is null
  ),
  'flat_cash 부족분은 dues_expense'
);

-- (a) 클럽 flat_cash여도 항목 standard면 합계 검증 유지
select test_as_user_113('e1130000-0000-4000-8000-000000000001');
create temporary table tmp_std113 as
select public.upsert_event_item(jsonb_build_object(
  'event_id', (select event_id from tmp_e113),
  'kind', 'other',
  'title', '표준 모드',
  'sort_order', 10
)) as item_id;
grant select on tmp_std113 to authenticated;

select lives_ok(
  $$select public.upsert_event_item_settlement(
    (select item_id from tmp_std113),
    jsonb_build_object(
      'payer_type', 'treasurer',
      'payer_user_id', 'e1130000-0000-4000-8000-000000000003',
      'subsidy_type', 'none',
      'split_type', 'manual',
      'total_amount', 30000,
      'settlement_mode', 'standard'
    )
  )$$,
  '클럽 flat_cash + 항목 standard'
);

select lives_ok(
  $$select public.save_settlement_lines(
    (select item_id from tmp_std113),
    jsonb_build_array(
      jsonb_build_object(
        'user_id', 'e1130000-0000-4000-8000-000000000002',
        'included', true,
        'amount', 20000,
        'amount_fixed', true,
        'tier', 'member',
        'guest_count', 0
      )
    ),
    0
  )$$,
  'standard 줄 저장'
);

select throws_ok(
  $$select public.confirm_event_item_settlement((select item_id from tmp_std113))$$,
  'P0001',
  'VALIDATION_FAILED',
  '항목 standard면 합계 불일치 거부'
);

-- (b) flat 확정 후 클럽 프리셋 변경 → 재확정해도 flat 장부 유지
set local role postgres;
update public.club_settings
set settlement_preset = 'golf_monthly',
    settlement_preset_config = '{"prepaidAmount":50000}'::jsonb
where club_id = (select club_id from tmp_c113);

select test_as_user_113('e1130000-0000-4000-8000-000000000001');
select lives_ok(
  $$select public.confirm_event_item_settlement((select item_id from tmp_flat113))$$,
  '클럽 프리셋 변경 후 재확정'
);

reset role;
select ok(
  exists (
    select 1 from public.club_ledger_entries
    where item_id = (select item_id from tmp_flat113)
      and entry_type = 'dues_expense'
      and amount = 10000
      and reverses_id is null
      and note = '정액 현금 부족 회비 지출'
  ),
  '클럽 프리셋 바꿔도 flat 차액 장부 유지'
);

select * from finish();
rollback;
