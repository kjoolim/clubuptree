-- CLU-186: 월례회 식사·정산 (+ 항목 옵트아웃 동기화)
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

select has_table('public', 'event_items', 'event_items');
select has_table('public', 'event_item_rsvps', 'event_item_rsvps');
select has_table('public', 'event_item_settlements', 'event_item_settlements');
select has_table('public', 'event_item_settlement_lines', 'event_item_settlement_lines');
select has_table('public', 'club_ledger_entries', 'club_ledger_entries');
select has_table('public', 'club_receipt_ocr_usage', 'club_receipt_ocr_usage');

select ok(
  has_function_privilege('authenticated', 'public.list_event_items(uuid)', 'EXECUTE'),
  'authenticated list_event_items'
);
select ok(
  not has_table_privilege('authenticated', 'public.club_receipt_ocr_usage', 'SELECT'),
  'OCR usage 직접 SELECT 불가'
);
select ok(
  not has_table_privilege('authenticated', 'public.event_items', 'INSERT'),
  'event_items INSERT 불가(RPC만)'
);

-- 0029 가드: PK/UNIQUE merge 대상은 composite 목록에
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
  'PK/UNIQUE merge 대상은 composite-key 목록에'
);

select ok(
  exists (
    select 1 from public.merge_member_reference_targets()
    where table_name = 'event_item_rsvps' and column_name = 'user_id'
  ),
  'event_item_rsvps.user_id merge 등록'
);
select ok(
  exists (
    select 1 from public.merge_member_composite_key_targets()
    where table_name = 'event_item_settlement_lines' and column_name = 'user_id'
  ),
  'settlement_lines composite 등록'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('e1090000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','s-a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1090000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','s-m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1090000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','s-p@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1090000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','s-ph@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1090000-0000-4000-8000-000000000005','00000000-0000-0000-0000-000000000000','authenticated','authenticated','s-cl@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname, is_placeholder) values
 ('e1090000-0000-4000-8000-000000000001','admin',false),
 ('e1090000-0000-4000-8000-000000000002','member',false),
 ('e1090000-0000-4000-8000-000000000003','payer',false),
 ('e1090000-0000-4000-8000-000000000004','명부',true),
 ('e1090000-0000-4000-8000-000000000005','claim',false);

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('e1090000-0000-4000-8000-000000000001');
select public.create_club('정산클럽','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as select id as club_id from clubs where name='정산클럽';
grant select on tmp_c to authenticated;

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select club_id from tmp_c),'e1090000-0000-4000-8000-000000000002','member','active'),
 ((select club_id from tmp_c),'e1090000-0000-4000-8000-000000000003','member','active'),
 ((select club_id from tmp_c),'e1090000-0000-4000-8000-000000000004','member','active');

-- 월례회 생성 → 라운드 자동
select test_as_user('e1090000-0000-4000-8000-000000000001');
create temporary table tmp_e as
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_c),
  'title', '12월 월례회',
  'kind', 'tournament',
  'starts_at', '2030-12-15T01:00:00Z'
)) as event_id;
grant select on tmp_e to authenticated;

select is(
  (select count(*)::int from event_items where event_id = (select event_id from tmp_e) and kind = 'round'),
  1,
  '월례회 생성 시 라운드 항목'
);

create temporary table tmp_round as
select id as item_id from event_items
where event_id = (select event_id from tmp_e) and kind = 'round';
grant select on tmp_round to authenticated;

-- 점심 추가
create temporary table tmp_lunch as
select public.upsert_event_item(jsonb_build_object(
  'event_id', (select event_id from tmp_e),
  'kind', 'lunch',
  'title', '점심',
  'sort_order', 1
)) as item_id;
grant select on tmp_lunch to authenticated;

-- 회원은 항목 추가 거부
select test_as_user('e1090000-0000-4000-8000-000000000002');
select throws_ok(
  $$select public.upsert_event_item(jsonb_build_object(
    'event_id', (select event_id from tmp_e),
    'kind', 'dinner',
    'title', '저녁'
  ))$$,
  'P0001', 'FORBIDDEN', '일반 회원 항목 추가 거부'
);

-- ── 옵트아웃: 일정 going만 → 라운드·조편성 포함 ─────────────
select lives_ok(
  $$select public.rsvp((select event_id from tmp_e), 'going')$$,
  '일정 참석만'
);

select ok(
  (
    select public.list_event_players((select event_id from tmp_e))
      @> jsonb_build_array(jsonb_build_object('user_id', 'e1090000-0000-4000-8000-000000000002'))
  ),
  'going만 눌러도 라운드 조편성 포함'
);

select is(
  (public.get_item_attendance_summary((select item_id from tmp_round))->>'member_count')::int,
  1,
  '라운드 요약에 going만 포함'
);

-- 점심만 빼기(옵트아웃 행)
select lives_ok(
  $$select public.set_event_item_rsvp((select item_id from tmp_lunch), false, 0, '{}')$$,
  '점심만 빼기'
);

select is(
  (public.get_item_attendance_summary((select item_id from tmp_lunch))->>'member_count')::int,
  0,
  '점심 요약에서 제외'
);

select ok(
  (
    select public.get_event_detail((select event_id from tmp_e))->'items'
      @> jsonb_build_array(jsonb_build_object(
        'id', (select item_id from tmp_lunch),
        'my_attending', false
      ))
  ),
  'detail my_attending=false(점심)'
);

-- 항목 참석(게스트) → 일정 going 동기화 + 행 저장
select lives_ok(
  $$select public.set_event_item_rsvp((select item_id from tmp_lunch), true, 1, array['손님'])$$,
  '점심 참석+게스트'
);

select is(
  (select status::text from event_rsvps
   where event_id = (select event_id from tmp_e)
     and user_id = 'e1090000-0000-4000-8000-000000000002'),
  'going',
  '항목 참석 시 일정 going 유지/동기화'
);

select is(
  (public.get_item_attendance_summary((select item_id from tmp_lunch))->>'guest_count')::int,
  1,
  '게스트는 attending=true 행에만'
);

-- 운영진이 명부 대신 체크 → 일정 going 동기화
select test_as_user('e1090000-0000-4000-8000-000000000001');
select lives_ok(
  $$select public.set_member_item_rsvp(
    (select item_id from tmp_lunch),
    'e1090000-0000-4000-8000-000000000004',
    true, 0, '{}'
  )$$,
  '명부 대신 체크'
);

select is(
  (select status::text from event_rsvps
   where event_id = (select event_id from tmp_e)
     and user_id = 'e1090000-0000-4000-8000-000000000004'),
  'going',
  '명부 대리 체크 시 일정 going'
);

-- 명부는 라운드 옵트아웃 → 조편성에서 제외, member만 남음
select lives_ok(
  $$select public.set_member_item_rsvp(
    (select item_id from tmp_round),
    'e1090000-0000-4000-8000-000000000004',
    false, 0, '{}'
  )$$,
  '명부 라운드 빼기'
);

select is(
  (
    select jsonb_array_length(public.list_event_players((select event_id from tmp_e)))
  ),
  1,
  '라운드 참석자만 조편성 후보'
);

-- 출석만 있는 명부 + 다른 회원 라운드 불참 → 명부 포함 (골프: attendance∪going − false)
select test_as_user('e1090000-0000-4000-8000-000000000001');
select public.set_member_rsvp(
  (select event_id from tmp_e),
  'e1090000-0000-4000-8000-000000000004',
  'not_going'
);
select public.confirm_attendance(
  (select event_id from tmp_e),
  array['e1090000-0000-4000-8000-000000000004'::uuid]
);
select public.set_member_item_rsvp(
  (select item_id from tmp_round),
  'e1090000-0000-4000-8000-000000000002',
  false, 0, '{}'
);

select ok(
  (
    select public.list_event_players((select event_id from tmp_e))
      @> jsonb_build_array(jsonb_build_object(
        'user_id', 'e1090000-0000-4000-8000-000000000004'
      ))
  ),
  '출석만 있는 명부는 라운드 불참자가 있어도 조편성 포함'
);

select ok(
  (
    select not (
      public.list_event_players((select event_id from tmp_e))
        @> jsonb_build_array(jsonb_build_object(
          'user_id', 'e1090000-0000-4000-8000-000000000002'
        ))
    )
  ),
  '라운드 불참 회원은 조편성에서 제외'
);

-- 이후 시나리오용 상태 복구: 명부 going+점심, member 라운드 불참 행 제거
select public.set_member_rsvp(
  (select event_id from tmp_e),
  'e1090000-0000-4000-8000-000000000004',
  'going'
);
select public.set_member_item_rsvp(
  (select item_id from tmp_lunch),
  'e1090000-0000-4000-8000-000000000004',
  true, 0, '{}'
);
select public.set_member_item_rsvp(
  (select item_id from tmp_round),
  'e1090000-0000-4000-8000-000000000002',
  true, 0, '{}'
);

-- 일정 not_going → 항목 전부 제외 + 행 정리
select test_as_user('e1090000-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.rsvp((select event_id from tmp_e), 'not_going')$$,
  '일정 불참'
);

select is(
  (select count(*)::int from event_item_rsvps
   where user_id = 'e1090000-0000-4000-8000-000000000002'
     and item_id in (select item_id from tmp_round union select item_id from tmp_lunch)),
  0,
  'not_going 시 항목 행 정리'
);

select is(
  (public.get_item_attendance_summary((select item_id from tmp_lunch))->>'member_count')::int,
  1,
  'not_going 후 점심은 명부만'
);

-- 이후 정산 시나리오를 위해 member 다시 점심 참석(+게스트)
select lives_ok(
  $$select public.set_event_item_rsvp((select item_id from tmp_lunch), true, 1, array['손님'])$$,
  '정산용 점심 재참석'
);

-- 정산 설정(대납=payer) + 줄 저장 + 확정
select test_as_user('e1090000-0000-4000-8000-000000000001');
select lives_ok(
  $$select public.upsert_event_item_settlement(
    (select item_id from tmp_lunch),
    jsonb_build_object(
      'payer_type', 'member',
      'payer_user_id', 'e1090000-0000-4000-8000-000000000003',
      'subsidy_type', 'dues_per_capita',
      'subsidy_amount', 5000,
      'split_type', 'equal',
      'total_amount', 30000
    )
  )$$,
  '정산 설정'
);

select ok(
  (
    select count(*)::int from event_item_settlement_lines
    where item_id = (select item_id from tmp_lunch)
  ) >= 2,
  '정산 줄이 참석자 헬퍼로 시드됨'
);

select lives_ok(
  $$select public.save_settlement_lines(
    (select item_id from tmp_lunch),
    jsonb_build_array(
      jsonb_build_object('user_id','e1090000-0000-4000-8000-000000000002','included',true,'amount',10000,'amount_fixed',false),
      jsonb_build_object('user_id','e1090000-0000-4000-8000-000000000003','included',true,'amount',10000,'amount_fixed',false),
      jsonb_build_object('user_id','e1090000-0000-4000-8000-000000000004','included',true,'amount',10000,'amount_fixed',true)
    ),
    0
  )$$,
  '금액 줄 저장(고정 포함)'
);

select lives_ok(
  $$select public.confirm_event_item_settlement((select item_id from tmp_lunch))$$,
  '정산 확정'
);

select ok(
  exists (
    select 1 from club_ledger_entries
    where item_id = (select item_id from tmp_lunch)
      and entry_type = 'dues_expense'
      and amount = 15000
  ),
  '회비 지원(1인당 정액×3) 장부 기록'
);

-- 회원 송금했어요
select test_as_user('e1090000-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.claim_settlement_payment((select item_id from tmp_lunch))$$,
  '송금했어요'
);

-- 일반 회원은 입금 확인 거부
select throws_ok(
  $$select public.confirm_settlement_payment(
    (select item_id from tmp_lunch),
    'e1090000-0000-4000-8000-000000000002'
  )$$,
  'P0001', 'FORBIDDEN', '일반 회원 입금 확인 거부'
);

-- 대납 수금자 확인
select test_as_user('e1090000-0000-4000-8000-000000000003');
select lives_ok(
  $$select public.confirm_settlement_payment(
    (select item_id from tmp_lunch),
    'e1090000-0000-4000-8000-000000000002'
  )$$,
  '대납 수금자 입금 확인'
);

-- 명부는 수금자가 바로 확인
select lives_ok(
  $$select public.confirm_settlement_payment(
    (select item_id from tmp_lunch),
    'e1090000-0000-4000-8000-000000000004'
  )$$,
  '명부 바로 입금 확인'
);

-- OCR 쿼터: 회원 거부, 수금자 허용
select test_as_user('e1090000-0000-4000-8000-000000000002');
select throws_ok(
  $$select public.consume_receipt_ocr_quota(
    (select club_id from tmp_c), (select item_id from tmp_lunch), 2
  )$$,
  'P0001', 'FORBIDDEN', '일반 회원 영수증 OCR 거부'
);

select test_as_user('e1090000-0000-4000-8000-000000000003');
select is(
  public.consume_receipt_ocr_quota(
    (select club_id from tmp_c), (select item_id from tmp_lunch), 2
  ),
  1,
  '수금자 OCR 한도 소비'
);

-- 병합: settlement_lines 충돌(확인 우선)
-- 실계정(005)은 claim 전 비회원 — RS-05 (이미 회원이면 ROSTER_CLAIM_INVALID)
select test_as_user('e1090000-0000-4000-8000-000000000001');
create temporary table tmp_dinner as
select public.upsert_event_item(jsonb_build_object(
  'event_id', (select event_id from tmp_e),
  'kind', 'dinner',
  'title', '저녁',
  'sort_order', 2
)) as item_id;
grant select on tmp_dinner to authenticated;

select public.upsert_event_item_settlement(
  (select item_id from tmp_dinner),
  jsonb_build_object(
    'payer_type', 'treasurer',
    'payer_user_id', 'e1090000-0000-4000-8000-000000000001',
    'split_type', 'equal',
    'total_amount', 20000
  )
);
-- 명부(004) confirmed 12000, 실계정(005·비회원) unpaid 8000
select public.save_settlement_lines(
  (select item_id from tmp_dinner),
  jsonb_build_array(
    jsonb_build_object('user_id','e1090000-0000-4000-8000-000000000004','included',true,'amount',12000,'amount_fixed',false),
    jsonb_build_object('user_id','e1090000-0000-4000-8000-000000000005','included',true,'amount',8000,'amount_fixed',false)
  ),
  0
);
select public.confirm_event_item_settlement((select item_id from tmp_dinner));
select public.confirm_settlement_payment(
  (select item_id from tmp_dinner),
  'e1090000-0000-4000-8000-000000000004'
);

create temporary table tmp_link as
select substring(
  (public.create_roster_link(
    (select club_id from tmp_c),
    'e1090000-0000-4000-8000-000000000004',
    7
  )->>'url') from '[^/]+$'
) as token;
grant select on tmp_link to authenticated;

select test_as_user('e1090000-0000-4000-8000-000000000005');
select lives_ok(
  format($q$select public.claim_roster_member(%L)$q$, (select token from tmp_link)),
  'settlement_lines 충돌 병합 성공'
);

reset role;
select is(
  (select transfer_status from event_item_settlement_lines
   where item_id = (select item_id from tmp_dinner)
     and user_id = 'e1090000-0000-4000-8000-000000000005'),
  'confirmed',
  '병합 후 입금 확인 상태 유지'
);

select is(
  (select amount from event_item_settlement_lines
   where item_id = (select item_id from tmp_dinner)
     and user_id = 'e1090000-0000-4000-8000-000000000005'),
  12000::bigint,
  '병합 시 confirmed 금액 우선'
);

select * from finish();
rollback;
