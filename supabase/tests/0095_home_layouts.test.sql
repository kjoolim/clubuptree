-- T-066: home_layouts 초안·게시·되돌리기 (FR-E02·E04)
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ho@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','hm@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','hj@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id, nickname) values
 ('a1111111-1111-4111-8111-111111111111','운영'),
 ('b2222222-2222-4222-8222-222222222222','회원'),
 ('c3333333-3333-4333-8333-333333333333','다른');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('홈골프', 'golf', '경기', 'KR', 'event_first', null);
reset role;
create temporary table tmp_g as select id as club from public.clubs where name = '홈골프';
grant select on tmp_g to authenticated;
insert into public.club_members(club_id, user_id, role, status)
select club, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_g;

select test_as_user('c3333333-3333-4333-8333-333333333333');
select public.create_club('홈족구', 'jokgu', null, 'KR', 'ranking_first', null);
reset role;
create temporary table tmp_j as select id as club from public.clubs where name = '홈족구';
grant select on tmp_j to authenticated;

select is(
  (select jsonb_array_length(blocks) from public.home_layouts
    where club_id = (select club from tmp_g) and status = 'published'),
  9,
  'event_first published 블록 9개'
);

select is(
  (select blocks->0->>'key' from public.home_layouts
    where club_id = (select club from tmp_j) and status = 'published'),
  'ranking_top',
  'ranking_first 첫 블록 ranking_top'
);

select is(
  public.normalize_home_blocks(
    '[{"key":"ranking_top3","enabled":true,"ord":1},{"key":"next_event","enabled":true,"ord":2}]'::jsonb
  )->0->>'key',
  'ranking_top',
  'normalize ranking_top3 → ranking_top'
);

select throws_ok(
  $$select public.normalize_home_blocks(
      ('[{"key":"custom_text","enabled":true,"ord":1,"config":{"text":"' || repeat('가', 501) || '"}}]')::jsonb
    )$$,
  'P0001',
  'VALIDATION_FAILED',
  'custom_text 500자 초과 거부'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.save_home_layout_draft(
      (select club from tmp_g),
      '[{"key":"next_event","enabled":true,"ord":1}]'::jsonb,
      null,
      null
    )$$,
  '42501',
  'FORBIDDEN',
  '회원 draft 저장 거부'
);
reset role;

select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select public.save_home_layout_draft(
      (select club from tmp_g),
      '[{"key":"next_event","enabled":true,"ord":1}]'::jsonb,
      null,
      null
    )$$,
  '42501',
  'FORBIDDEN',
  '다른 클럽 운영진 draft 거부'
);
reset role;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  $$select public.save_home_layout_draft(
      (select club from tmp_g),
      '[{"key":"next_event","enabled":true,"ord":1},{"key":"pinned_notice","enabled":false,"ord":2},{"key":"ranking_top","enabled":true,"ord":3},{"key":"activity_feed","enabled":false,"ord":4},{"key":"gallery","enabled":true,"ord":5},{"key":"rules_shortcut","enabled":true,"ord":6},{"key":"dues_status","enabled":true,"ord":7},{"key":"hall_of_fame","enabled":false,"ord":8},{"key":"custom_text","enabled":true,"ord":9,"config":{"text":"환영합니다"}}]'::jsonb,
      'event_first',
      null
    )$$,
  '운영진 초안 저장'
);
reset role;

create temporary table tmp_d as
  select id as draft from public.home_layouts
  where club_id = (select club from tmp_g) and status = 'draft';
grant select on tmp_d to authenticated;

select is(
  (select (b->>'enabled')::boolean
    from public.home_layouts h,
         lateral jsonb_array_elements(h.blocks) b
    where h.id = (select draft from tmp_d) and b->>'key' = 'custom_text'),
  true,
  '초안 custom_text 켜짐'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  public.get_home_layout((select club from tmp_g))->'draft',
  'null'::jsonb,
  '회원 draft 비노출'
);
select is(
  (public.get_home_layout((select club from tmp_g))->>'can_revert')::boolean,
  false,
  '회원 can_revert false'
);
reset role;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select isnt(
  public.get_home_layout((select club from tmp_g))->'draft',
  'null'::jsonb,
  '운영진 draft 노출'
);

select throws_ok(
  $$select public.save_home_layout_draft(
      (select club from tmp_g),
      '[{"key":"next_event","enabled":true,"ord":1}]'::jsonb,
      null,
      'ffffffff-ffff-4fff-8fff-ffffffffffff'::uuid
    )$$,
  'P0001',
  'CONFLICT',
  'expected_version 불일치 CONFLICT'
);

select lives_ok(
  $$select public.publish_home_layout((select draft from tmp_d))$$,
  '초안 게시'
);
reset role;

select is(
  (select count(*)::int from public.home_layouts
    where club_id = (select club from tmp_g) and status = 'published'),
  1,
  '게시 후 published 1건'
);

select is(
  (select b->'config'->>'text'
    from public.home_layouts h,
         lateral jsonb_array_elements(h.blocks) b
    where h.club_id = (select club from tmp_g) and h.status = 'published'
      and b->>'key' = 'custom_text'),
  '환영합니다',
  '게시 본문에 custom_text 반영'
);

select is(
  (select count(*)::int from public.home_layouts
    where club_id = (select club from tmp_g) and status = 'archived'),
  1,
  '이전 published → archived'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.publish_home_layout(
      (select id from public.home_layouts
        where club_id = (select club from tmp_g) and status = 'published')
    )$$,
  'P0001',
  'INVALID_STATE',
  'published 재게시 거부'
);

select lives_ok(
  $$select public.revert_home_layout((select club from tmp_g))$$,
  '직전 버전 되돌리기'
);
reset role;

select is(
  (select (b->>'enabled')::boolean
    from public.home_layouts h,
         lateral jsonb_array_elements(h.blocks) b
    where h.club_id = (select club from tmp_g) and h.status = 'published'
      and b->>'key' = 'custom_text'),
  false,
  '되돌리면 custom_text 꺼진 기본본'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from public.home_layouts where club_id = (select club from tmp_g)),
  1,
  '회원은 published만 보임'
);
reset role;

-- 1단계 되돌리기 후 재되돌리기 거부
select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (public.get_home_layout((select club from tmp_g))->>'can_revert')::boolean,
  false,
  '되돌린 뒤 can_revert false'
);
select throws_ok(
  $$select public.revert_home_layout((select club from tmp_g))$$,
  'P0001',
  'INVALID_STATE',
  '1단계 되돌리기 후 재되돌리기 거부'
);
reset role;

select is(
  (select has_table_privilege('authenticated', 'public.home_layouts', 'INSERT')),
  false,
  'home_layouts INSERT grant 없음'
);

select is(
  (select has_table_privilege('authenticated', 'public.home_layouts', 'UPDATE')),
  false,
  'home_layouts UPDATE grant 없음'
);

select * from finish();
rollback;
