-- T-062: 로컬 규칙 편집 RPC (FR-D03~D05, TC-DB-RU-02)
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

select set_config('app.now', '2026-06-01T00:00:00+00', true);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','la@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','lm@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','lj@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id, nickname) values
 ('a1111111-1111-4111-8111-111111111111','운영'),
 ('b2222222-2222-4222-8222-222222222222','회원'),
 ('c3333333-3333-4333-8333-333333333333','족구');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('로컬골프', 'golf', '경기 의정부', 'KR', 'event_first', null);
reset role;
create temporary table tmp_g as select id as club from public.clubs where name = '로컬골프';
grant select on tmp_g to authenticated;
insert into public.club_members(club_id, user_id, role, status)
select club, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_g;

select test_as_user('c3333333-3333-4333-8333-333333333333');
select public.create_club('로컬족구', 'jokgu', null, 'KR', 'event_first', null);
reset role;
create temporary table tmp_j as select id as club from public.clubs where name = '로컬족구';
grant select on tmp_j to authenticated;

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.upsert_local_rule(
    (select club from tmp_g),
    '{"title":"몰래","body":"본문","scope":["all"]}'::jsonb
  )$$,
  '42501', 'FORBIDDEN',
  '회원은 로컬 규칙을 만들지 못한다'
);

select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select public.upsert_local_rule(
    (select club from tmp_g),
    '{"title":"다른클럽","body":"본문","scope":["all"]}'::jsonb
  )$$,
  '42501', 'FORBIDDEN',
  '다른 클럽 운영진은 쓰지 못한다'
);

reset role;
select set_config('request.jwt.claim.sub', '', true);
select throws_ok(
  $$select public.upsert_local_rule(
    (select club from tmp_g),
    '{"title":"로그인전","body":"본문","scope":["all"]}'::jsonb
  )$$,
  'P0001', 'NOT_AUTHENTICATED',
  '로그인 없이는 로컬 규칙을 쓰지 못한다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_up as
select public.upsert_local_rule(
  (select club from tmp_g),
  jsonb_build_object(
    'title', '컨시드(OK) 거리',
    'body', '퍼터 한 클럽',
    'scope', jsonb_build_array('screen','field')
  )
) as j;
grant select on tmp_up to authenticated;

select is((select (j->>'version')::int from tmp_up), 1, '새로 만들면 버전 1');
select is(
  (select count(*)::int from public.local_rule_history h
    where h.rule_id = (select (j->>'rule_id')::uuid from tmp_up)),
  1,
  '만들면 이력 1건'
);

reset role;
select is(
  (select count(*)::int from public.notifications
    where key = 'rules.changed' and club_id = (select club from tmp_g)),
  2,
  '저장하면 클럽 회원에게 알림을 만든다'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select ok(
  exists (
    select 1 from public.search_rules((select club from tmp_g), '컨시드', 'golf')
    where source = 'local' and title = '컨시드(OK) 거리'
  ),
  '만든 로컬 규칙은 검색된다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (
    public.upsert_local_rule(
      (select club from tmp_g),
      jsonb_build_object(
        'id', (select j->>'rule_id' from tmp_up),
        'title', '컨시드(OK) 거리',
        'body', '그린에서 한 클럽',
        'scope', jsonb_build_array('screen','field')
      )
    )->>'version'
  )::int,
  2,
  'TC-DB-RU-02 수정하면 버전+1'
);
select is(
  (select count(*)::int from public.local_rule_history h
    where h.rule_id = (select (j->>'rule_id')::uuid from tmp_up)),
  2,
  'TC-DB-RU-02 수정하면 이력 1건 추가'
);
select is(
  (select h.snapshot->>'body' from public.local_rule_history h
    where h.rule_id = (select (j->>'rule_id')::uuid from tmp_up) and h.version = 2),
  '그린에서 한 클럽',
  '이력 스냅샷에 바뀐 본문이 있다'
);

reset role;
select is(
  (select count(*)::int from public.notifications
    where key = 'rules.changed' and club_id = (select club from tmp_g)),
  4,
  'TC-DB-RU-02 수정하면 알림을 다시 만든다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (
    public.upsert_local_rule(
      (select club from tmp_g),
      jsonb_build_object(
        'id', (select j->>'rule_id' from tmp_up),
        'title', '컨시드(OK) 거리',
        'body', '그린에서 한 클럽',
        'scope', jsonb_build_array('screen','field')
      )
    )->>'version'
  )::int,
  2,
  '같은 내용이면 버전을 올리지 않는다'
);
select is(
  (select count(*)::int from public.local_rule_history h
    where h.rule_id = (select (j->>'rule_id')::uuid from tmp_up)),
  2,
  '같은 내용이면 이력을 넣지 않는다'
);

select throws_ok(
  $$select public.upsert_local_rule(
    (select club from tmp_g),
    '{"title":"잘못된 범위","body":"본문","scope":["nope"]}'::jsonb
  )$$,
  'P0001', 'VALIDATION_FAILED',
  '적용 범위가 아니면 거절'
);
select throws_ok(
  $$select public.upsert_local_rule(
    (select club from tmp_g),
    '{"title":"","body":"본문","scope":["all"]}'::jsonb
  )$$,
  'P0001', 'VALIDATION_FAILED',
  '제목 없는 규칙은 거절'
);
select throws_ok(
  format(
    $q$select public.upsert_local_rule(
      (select club from tmp_g),
      jsonb_build_object(
        'title', '멀리건',
        'body', '티샷만',
        'template_id', %L::uuid,
        'value', jsonb_build_object('value', 4),
        'scope', jsonb_build_array('all')
      )
    )$q$,
    (select id from public.local_rule_templates where code = 'mulligan')
  ),
  'P0001', 'VALIDATION_FAILED',
  '템플릿 값 범위를 넘으면 거절'
);

select is(
  (
    public.upsert_local_rule(
      (select club from tmp_g),
      jsonb_build_object(
        'title', '멀리건 허용',
        'body', '티샷만 1번',
        'template_id', (select id from public.local_rule_templates where code = 'mulligan'),
        'value', jsonb_build_object('value', 1),
        'scope', jsonb_build_array('all')
      )
    )->>'version'
  )::int,
  1,
  '템플릿에서 값을 넣어 추가한다'
);

select throws_ok(
  format(
    $q$select public.upsert_local_rule(
      (select club from tmp_g),
      jsonb_build_object(
        'title', '듀스 상한',
        'body', '족구 규칙',
        'template_id', %L::uuid,
        'value', jsonb_build_object('value', 2),
        'scope', jsonb_build_array('all')
      )
    )$q$,
    (select id from public.local_rule_templates where code = 'jokgu_deuce_cap')
  ),
  'P0001', 'VALIDATION_FAILED',
  '다른 종목 템플릿은 거절'
);

select throws_ok(
  $$select public.upsert_local_rule(
    (select club from tmp_g),
    jsonb_build_object(
      'title', '없는 조항',
      'body', '본문',
      'related_article_id', 'ffffffff-ffff-4fff-8fff-ffffffffffff',
      'scope', jsonb_build_array('all')
    )
  )$$,
  'P0001', 'VALIDATION_FAILED',
  '없는 공식 조항은 거절'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select ok(
  (public.ack_local_rules((select club from tmp_g)) ? 'acked_version_at'),
  '회원은 확인함을 누를 수 있다'
);
select is(
  (select count(*)::int from public.local_rule_acks
    where club_id = (select club from tmp_g)
      and user_id = 'b2222222-2222-4222-8222-222222222222'),
  1,
  '확인하면 확인 기록이 생긴다'
);

select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select public.ack_local_rules((select club from tmp_g))$$,
  '42501', 'FORBIDDEN',
  '다른 클럽 회원은 확인하지 못한다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (
    public.upsert_local_rule(
      (select club from tmp_g),
      jsonb_build_object(
        'id', (select j->>'rule_id' from tmp_up),
        'title', '컨시드(OK) 거리',
        'body', '그린에서 한 클럽',
        'scope', jsonb_build_array('screen','field'),
        'is_active', false
      )
    )->>'version'
  )::int,
  3,
  '쓰지 않음으로 바꾸면 버전이 오른다'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from public.search_rules((select club from tmp_g), '컨시드', 'golf')
    where title = '컨시드(OK) 거리'),
  0,
  '쓰지 않는 규칙은 검색에서 빠진다'
);
select ok(
  (select count(*) >= 2 from public.local_rule_history h
    join public.local_rules r on r.id = h.rule_id
    where r.club_id = (select club from tmp_g)),
  '회원은 우리 클럽 이력을 읽는다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$insert into public.local_rules (club_id, title, body)
    select club, '직접쓰기', '본문' from tmp_g$$,
  '42501', null,
  '운영진도 로컬 규칙 직접 쓰기는 없다'
);

select * from finish();
rollback;
