-- CLU-186: 입금 확인 취소 (unconfirm_settlement_payment)
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

select ok(
  has_function_privilege(
    'authenticated',
    'public.unconfirm_settlement_payment(uuid, uuid, text)',
    'EXECUTE'
  ),
  'authenticated unconfirm_settlement_payment'
);

select has_column('public', 'event_item_settlement_logs', 'action', 'logs.action');
select has_column('public', 'event_item_settlement_logs', 'reason', 'logs.reason');

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('e1100000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','u-a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1100000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','u-m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1100000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','u-p@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1100000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','u-ph@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname, is_placeholder) values
 ('e1100000-0000-4000-8000-000000000001','admin',false),
 ('e1100000-0000-4000-8000-000000000002','member',false),
 ('e1100000-0000-4000-8000-000000000003','payer',false),
 ('e1100000-0000-4000-8000-000000000004','명부',true);

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('e1100000-0000-4000-8000-000000000001');
select public.create_club('취소클럽','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as select id as club_id from clubs where name='취소클럽';
grant select on tmp_c to authenticated;

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select club_id from tmp_c),'e1100000-0000-4000-8000-000000000002','member','active'),
 ((select club_id from tmp_c),'e1100000-0000-4000-8000-000000000003','member','active'),
 ((select club_id from tmp_c),'e1100000-0000-4000-8000-000000000004','member','active');

select test_as_user('e1100000-0000-4000-8000-000000000001');
create temporary table tmp_e as
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_c),
  'title', '취소 테스트 월례회',
  'kind', 'tournament',
  'starts_at', '2030-12-20T01:00:00Z'
)) as event_id;
grant select on tmp_e to authenticated;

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
  'e1100000-0000-4000-8000-000000000002',
  true, 0, '{}'
);
select public.set_member_item_rsvp(
  (select item_id from tmp_lunch),
  'e1100000-0000-4000-8000-000000000004',
  true, 0, '{}'
);

select public.upsert_event_item_settlement(
  (select item_id from tmp_lunch),
  jsonb_build_object(
    'payer_type', 'member',
    'payer_user_id', 'e1100000-0000-4000-8000-000000000003',
    'subsidy_type', 'none',
    'split_type', 'equal',
    'total_amount', 20000
  )
);
select public.save_settlement_lines(
  (select item_id from tmp_lunch),
  jsonb_build_array(
    jsonb_build_object('user_id','e1100000-0000-4000-8000-000000000002','included',true,'amount',10000,'amount_fixed',false),
    jsonb_build_object('user_id','e1100000-0000-4000-8000-000000000004','included',true,'amount',10000,'amount_fixed',false)
  ),
  0
);
select public.confirm_event_item_settlement((select item_id from tmp_lunch));

select test_as_user('e1100000-0000-4000-8000-000000000002');
select public.claim_settlement_payment((select item_id from tmp_lunch));

select test_as_user('e1100000-0000-4000-8000-000000000003');
select public.confirm_settlement_payment(
  (select item_id from tmp_lunch),
  'e1100000-0000-4000-8000-000000000002'
);
select public.confirm_settlement_payment(
  (select item_id from tmp_lunch),
  'e1100000-0000-4000-8000-000000000004'
);

-- 일반 회원 취소 거부
select test_as_user('e1100000-0000-4000-8000-000000000002');
select throws_ok(
  $$select public.unconfirm_settlement_payment(
    (select item_id from tmp_lunch),
    'e1100000-0000-4000-8000-000000000002',
    '잘못 눌렀어요'
  )$$,
  'P0001', 'FORBIDDEN', '일반 회원 입금 확인 취소 거부'
);

-- 사유 없으면 검증 실패
select test_as_user('e1100000-0000-4000-8000-000000000003');
select throws_ok(
  $$select public.unconfirm_settlement_payment(
    (select item_id from tmp_lunch),
    'e1100000-0000-4000-8000-000000000002',
    '  '
  )$$,
  'P0001', 'VALIDATION_FAILED', '사유 필수'
);

-- 수금자: claim 후 확인 → claimed로 복귀
select lives_ok(
  $$select public.unconfirm_settlement_payment(
    (select item_id from tmp_lunch),
    'e1100000-0000-4000-8000-000000000002',
    '계좌 확인 필요'
  )$$,
  '수금자 확인 취소(claimed 복귀)'
);

select is(
  (select transfer_status from event_item_settlement_lines
   where item_id = (select item_id from tmp_lunch)
     and user_id = 'e1100000-0000-4000-8000-000000000002'),
  'claimed',
  '송금했어요 후 취소 → claimed'
);

reset role;
select ok(
  exists (
    select 1 from event_item_settlement_logs
    where item_id = (select item_id from tmp_lunch)
      and user_id = 'e1100000-0000-4000-8000-000000000002'
      and action = 'unconfirm_payment'
      and reason = '계좌 확인 필요'
      and actor_id = 'e1100000-0000-4000-8000-000000000003'
  ),
  '취소 로그(누가·사유)'
);

select test_as_user('e1100000-0000-4000-8000-000000000002');
select ok(
  exists (
    select 1 from notifications
    where user_id = 'e1100000-0000-4000-8000-000000000002'
      and key = 'settlement.payment_unconfirmed'
  ),
  '회원에게 취소 알림'
);

select test_as_user('e1100000-0000-4000-8000-000000000003');

-- 명부 바로 확인 → none
select lives_ok(
  $$select public.unconfirm_settlement_payment(
    (select item_id from tmp_lunch),
    'e1100000-0000-4000-8000-000000000004',
    '명부 금액 오류'
  )$$,
  '명부 바로 확인 취소'
);

select is(
  (select transfer_status from event_item_settlement_lines
   where item_id = (select item_id from tmp_lunch)
     and user_id = 'e1100000-0000-4000-8000-000000000004'),
  'none',
  '바로 확인 취소 → none'
);

-- 실계정 바로 확인: claimed_at null + amount_at_claim 채움 → 금액 변경 시 차액
reset role;
update event_item_settlement_lines
set transfer_status = 'none',
    claimed_at = null,
    amount_at_claim = null,
    confirmed_at = null,
    confirmed_by = null
where item_id = (select item_id from tmp_lunch)
  and user_id = 'e1100000-0000-4000-8000-000000000002';

select test_as_user('e1100000-0000-4000-8000-000000000003');
select public.confirm_settlement_payment(
  (select item_id from tmp_lunch),
  'e1100000-0000-4000-8000-000000000002'
);

reset role;
select ok(
  (
    select claimed_at is null
    from event_item_settlement_lines
    where item_id = (select item_id from tmp_lunch)
      and user_id = 'e1100000-0000-4000-8000-000000000002'
  ),
  '바로 확인 claimed_at null'
);

select is(
  (select amount_at_claim from event_item_settlement_lines
   where item_id = (select item_id from tmp_lunch)
     and user_id = 'e1100000-0000-4000-8000-000000000002'),
  10000::bigint,
  '바로 확인 amount_at_claim 유지'
);

select test_as_user('e1100000-0000-4000-8000-000000000001');
select public.save_settlement_lines(
  (select item_id from tmp_lunch),
  jsonb_build_array(
    jsonb_build_object('user_id','e1100000-0000-4000-8000-000000000002','included',true,'amount',15000,'amount_fixed',true),
    jsonb_build_object('user_id','e1100000-0000-4000-8000-000000000004','included',true,'amount',5000,'amount_fixed',false)
  ),
  0
);

select test_as_user('e1100000-0000-4000-8000-000000000002');
select is(
  (public.get_event_item_settlement((select item_id from tmp_lunch))->'my_line'->>'delta')::bigint,
  5000::bigint,
  '바로 확인 후 금액 변경 → 차액 계산'
);

-- prepaid_income이 있어도 입금 확인 취소는 장부 정정 없음
reset role;
insert into public.club_ledger_entries (
  club_id, entry_type, amount, currency, event_id, item_id, note, created_by
) values (
  (select club_id from tmp_c),
  'prepaid_income',
  20000,
  'KRW',
  (select event_id from tmp_e),
  (select item_id from tmp_lunch),
  '테스트 선입금',
  'e1100000-0000-4000-8000-000000000001'
);

select test_as_user('e1100000-0000-4000-8000-000000000003');
select lives_ok(
  $$select public.unconfirm_settlement_payment(
    (select item_id from tmp_lunch),
    'e1100000-0000-4000-8000-000000000002',
    '바로 확인 취소'
  )$$,
  'prepaid 있어도 취소 가능'
);

reset role;
select is(
  (
    select count(*)::int from club_ledger_entries
    where item_id = (select item_id from tmp_lunch)
      and entry_type = 'settlement_correction'
  ),
  0,
  '입금 확인 취소는 장부 정정 없음'
);

select is(
  (select amount_at_claim from event_item_settlement_lines
   where item_id = (select item_id from tmp_lunch)
     and user_id = 'e1100000-0000-4000-8000-000000000002'),
  null,
  'none 복귀 시 amount_at_claim 비움'
);

-- 30일 경과: 수금자 거부, 운영진 허용
select test_as_user('e1100000-0000-4000-8000-000000000003');
select public.confirm_settlement_payment(
  (select item_id from tmp_lunch),
  'e1100000-0000-4000-8000-000000000002'
);

reset role;
update event_item_settlement_lines
set confirmed_at = timezone('utc', now()) - interval '31 days'
where item_id = (select item_id from tmp_lunch)
  and user_id = 'e1100000-0000-4000-8000-000000000002';

select test_as_user('e1100000-0000-4000-8000-000000000003');
select throws_ok(
  $$select public.unconfirm_settlement_payment(
    (select item_id from tmp_lunch),
    'e1100000-0000-4000-8000-000000000002',
    '기간 지남'
  )$$,
  'P0001', 'FORBIDDEN', '30일 후 수금자 취소 거부'
);

select test_as_user('e1100000-0000-4000-8000-000000000001');
select lives_ok(
  $$select public.unconfirm_settlement_payment(
    (select item_id from tmp_lunch),
    'e1100000-0000-4000-8000-000000000002',
    '운영진 기간 후 취소'
  )$$,
  '30일 후 운영진 취소 허용'
);

select * from finish();
rollback;
