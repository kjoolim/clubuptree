-- T-120: 운영진 임기·직책 (FR-A23·A25, TC-DB-HO-08·09·10)
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','x@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','회장님'),
 ('b2222222-2222-4222-8222-222222222222','회원'),
 ('c3333333-3333-4333-8333-333333333333','외부인'),
 ('d4444444-4444-4444-8444-444444444444','총무님');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('임기골프','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as
select c.id as club,
  (select id from club_terms where club_id = c.id and status = 'active') as term,
  (select id from club_titles where club_id = c.id and is_owner) as owner_title,
  (select id from club_titles where club_id = c.id and name = '총무') as treasurer,
  (select id from club_titles where club_id = c.id and name = '경기이사') as games
from clubs c where c.name = '임기골프';
grant select on tmp_c to authenticated;
insert into club_members(club_id,user_id,role,status)
select club, 'b2222222-2222-4222-8222-222222222222'::uuid, 'member'::club_role, 'active'::member_status from tmp_c
union all
select club, 'd4444444-4444-4444-8444-444444444444'::uuid, 'admin'::club_role, 'active'::member_status from tmp_c;

create temporary table tmp_k (k text primary key, id uuid);
grant all on tmp_k to authenticated;

-- ── 직책 관리 (SCR-433a) ──
select test_as_user('d4444444-4444-4444-8444-444444444444');
insert into tmp_k select 'adviser', public.upsert_club_title(club,
  jsonb_build_object('name', '고문', 'role', 'member')) from tmp_c;

select is(
  (select role::text || ':' || sort_order from club_titles where id = (select id from tmp_k where k = 'adviser')),
  'member:3',
  '운영진이 직책을 추가하면 권한(일반 회원)과 맨 뒤 순서로 저장된다'
);
select throws_ok(
  format('select public.upsert_club_title(%L, %L)', (select club from tmp_c), '{"name":"총무"}'),
  'P0001', 'VALIDATION_FAILED', '같은 이름 직책은 만들 수 없다'
);
select throws_ok(
  format('select public.upsert_club_title(%L, %L)', (select club from tmp_c), '{"name":"대표","role":"owner"}'),
  'P0001', 'VALIDATION_FAILED', '회장 권한 직책은 새로 만들 수 없다'
);
select lives_ok(
  format('select public.upsert_club_title(%L, %L)', (select club from tmp_c),
    jsonb_build_object('id', (select owner_title from tmp_c), 'name', '대표', 'role', 'admin')),
  '회장 직책 이름은 바꿀 수 있다'
);
select is(
  (select name || ':' || role::text from club_titles where id = (select owner_title from tmp_c)),
  '대표:owner',
  '회장 직책의 권한은 바뀌지 않는다'
);
select throws_ok(
  format('select public.archive_club_title(%L)', (select owner_title from tmp_c)),
  'P0001', 'INVALID_STATE', '회장 직책은 보관할 수 없다 (TC-DB-HO-09)'
);
reset role;
select throws_ok(
  format($q$insert into club_titles (club_id, name, role, is_owner) values (%L, '공동회장', 'owner', true)$q$,
    (select club from tmp_c)),
  '23505', null, '회장 직책은 클럽당 1개다 (TC-DB-HO-09)'
);

select test_as_user('d4444444-4444-4444-8444-444444444444');
select lives_ok(
  format('select public.reorder_club_titles(%L, %L::uuid[])', (select club from tmp_c),
    array[(select owner_title from tmp_c), (select id from tmp_k where k = 'adviser'),
          (select games from tmp_c), (select treasurer from tmp_c)]),
  '직책 순서를 바꾼다'
);
select is(
  (select array_agg(name order by sort_order) from club_titles where club_id = (select club from tmp_c)),
  array['대표', '고문', '경기이사', '총무'],
  '바꾼 순서대로 저장된다'
);
select throws_ok(
  format('select public.reorder_club_titles(%L, %L::uuid[])', (select club from tmp_c),
    array[(select owner_title from tmp_c), (select games from tmp_c)]),
  'P0001', 'VALIDATION_FAILED', '직책 일부만 보내면 순서를 바꾸지 않는다'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format('select public.upsert_club_title(%L, %L)', (select club from tmp_c), '{"name":"홍보"}'),
  'P0001', 'FORBIDDEN', '일반 회원은 직책을 바꿀 수 없다'
);
select throws_ok(
  format('select public.create_term(%L, %L, current_date)', (select club from tmp_c), '2027년 운영진'),
  'P0001', 'FORBIDDEN', '일반 회원은 임기를 만들 수 없다'
);

-- ── 지금 임기 운영진 지정 ──
select test_as_user('d4444444-4444-4444-8444-444444444444');
select lives_ok(
  format('select public.set_term_officers(%L, %L)', (select term from tmp_c), jsonb_build_array(
    jsonb_build_object('user_id', 'a1111111-1111-4111-8111-111111111111', 'title_id', (select owner_title from tmp_c)),
    jsonb_build_object('user_id', 'd4444444-4444-4444-8444-444444444444', 'title_id', (select treasurer from tmp_c)),
    jsonb_build_object('user_id', 'b2222222-2222-4222-8222-222222222222', 'title_id', (select id from tmp_k where k = 'adviser'))
  )),
  '지금 임기 운영진을 지정한다'
);
select is(
  (select array_agg(title || ':' || role::text order by title) from term_officers where term_id = (select term from tmp_c)),
  array['고문:member', '대표:owner', '총무:admin'],
  '직책 이름·권한을 지정 시점 값으로 저장한다'
);
select is(
  (select role::text from club_members where club_id = (select club from tmp_c) and user_id = 'b2222222-2222-4222-8222-222222222222'),
  'member',
  '운영진 기록만 바뀌고 앱 권한은 인수인계 전까지 그대로다'
);
select throws_ok(
  format('select public.set_term_officers(%L, %L)', (select term from tmp_c), jsonb_build_array(
    jsonb_build_object('user_id', 'd4444444-4444-4444-8444-444444444444', 'title_id', (select treasurer from tmp_c))
  )),
  'P0001', 'VALIDATION_FAILED', '지금 임기에는 회장이 꼭 1명 있어야 한다'
);
select throws_ok(
  format('select public.set_term_officers(%L, %L)', (select term from tmp_c), jsonb_build_array(
    jsonb_build_object('user_id', 'd4444444-4444-4444-8444-444444444444', 'title_id', (select owner_title from tmp_c))
  )),
  'P0001', 'VALIDATION_FAILED', '운영진이 지금 임기 회장을 자기로 바꿀 수 없다 (회장 = 앱 Owner)'
);
select throws_ok(
  format('select public.set_term_officers(%L, %L)', (select term from tmp_c), jsonb_build_array(
    jsonb_build_object('user_id', 'a1111111-1111-4111-8111-111111111111', 'title_id', (select owner_title from tmp_c)),
    jsonb_build_object('user_id', 'c3333333-3333-4333-8333-333333333333', 'title_id', (select games from tmp_c))
  )),
  'P0001', 'VALIDATION_FAILED', '클럽 회원이 아니면 운영진으로 지정할 수 없다'
);
select throws_ok(
  format('select public.archive_club_title(%L)', (select treasurer from tmp_c)),
  'P0001', 'INVALID_STATE', '지금 임기에 맡은 사람이 있는 직책은 보관할 수 없다'
);

-- ── 다음 임기 → 마감 → 직책 이름 변경·보관 후에도 지난 기록은 그대로 (TC-DB-HO-08) ──
insert into tmp_k select 'next', public.create_term(club, '다음 운영진', current_date + 30) from tmp_c;
select is(
  (select status from club_terms where id = (select id from tmp_k where k = 'next')),
  'planned',
  '지금 임기가 있으면 새 임기는 다음 임기로 만들어진다'
);
select throws_ok(
  format('select public.create_term(%L, %L, current_date, current_date - 1)', (select club from tmp_c), '거꾸로'),
  'P0001', 'VALIDATION_FAILED', '종료일이 시작일보다 빠르면 만들 수 없다'
);
select lives_ok(
  format('select public.set_term_officers(%L, %L)', (select id from tmp_k where k = 'next'), jsonb_build_array(
    jsonb_build_object('user_id', 'd4444444-4444-4444-8444-444444444444', 'title_id', (select owner_title from tmp_c)),
    jsonb_build_object('user_id', 'b2222222-2222-4222-8222-222222222222', 'title_id', (select games from tmp_c))
  )),
  '다음 임기 회장은 Owner가 아닌 회원으로 미리 적어 둘 수 있다'
);
select lives_ok(
  format('select public.set_term_officers(%L, %L)', (select id from tmp_k where k = 'next'), jsonb_build_array(
    jsonb_build_object('user_id', 'b2222222-2222-4222-8222-222222222222', 'title_id', (select games from tmp_c))
  )),
  '다음 임기는 회장 없이도 운영진을 미리 적어 둘 수 있다'
);
reset role;
update club_terms set status = 'closed', ends_on = current_date + 60 where id = (select id from tmp_k where k = 'next');

select test_as_user('d4444444-4444-4444-8444-444444444444');
select public.upsert_club_title(club, jsonb_build_object('id', treasurer, 'name', '재무', 'role', 'admin')) from tmp_c;
select is(
  (select title from term_officers where term_id = (select term from tmp_c) and title_id = (select treasurer from tmp_c)),
  '재무',
  '지금 임기 명단은 바뀐 직책 이름을 따른다'
);
select public.upsert_club_title(club, jsonb_build_object('id', games, 'name', '경기위원장', 'role', 'admin')) from tmp_c;
select public.archive_club_title(games) from tmp_c;
select is(
  (select title from term_officers where term_id = (select id from tmp_k where k = 'next')),
  '경기이사',
  '직책 이름을 바꾸고 보관해도 지난 임기에는 그때 이름이 남는다'
);
select throws_ok(
  format('select public.update_term(%L, %L)', (select id from tmp_k where k = 'next'), '{"name":"바꾼 이름"}'),
  'P0001', 'INVALID_STATE', '마감된 임기는 고칠 수 없다'
);
select throws_ok(
  format('select public.set_term_officers(%L, %L)', (select id from tmp_k where k = 'next'), '[]'),
  'P0001', 'INVALID_STATE', '마감된 임기의 운영진은 바꿀 수 없다'
);

-- ── 임기 요약 (SCR-433, TC-DB-HO-10) ──
reset role;
-- received_on 은 임기 starts_on(KST)과 맞춰 넣는다. current_date(세션 TZ=UTC)는
-- 서울 자정 이후(UTC 15:00–23:59)에 starts_on보다 하루 빨라 합계 0이 된다.
insert into sponsorships (club_id, sponsor_name, kind, amount, received_on, visibility, recorded_by)
select club, '공개 찬조', 'cash', 50000, (select starts_on from club_terms where id = term),
  'members', 'a1111111-1111-4111-8111-111111111111'::uuid from tmp_c
union all
select club, '비공개 찬조', 'cash', 100000, (select starts_on from club_terms where id = term),
  'admins', 'a1111111-1111-4111-8111-111111111111'::uuid from tmp_c;
insert into dues_items (id, club_id, title, amount, created_by)
select 'dd000000-0000-4000-8000-0000000000aa'::uuid, club, '회비', 30000, 'a1111111-1111-4111-8111-111111111111'::uuid from tmp_c;
insert into dues_payments (item_id, user_id, paid, paid_at)
values ('dd000000-0000-4000-8000-0000000000aa', 'b2222222-2222-4222-8222-222222222222', true, now());

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select jsonb_build_object(
     'n', jsonb_array_length(s->'officers'),
     'first', s->'officers'->0->>'title',
     'name', s->'officers'->0->>'name',
     'sponsor', s->'sponsorship_total',
     'has_dues', s ? 'dues_total')
   from (select public.get_term_summary(club, term) as s from tmp_c) x),
  jsonb_build_object('n', 3, 'first', '대표', 'name', '회장님', 'sponsor', 50000, 'has_dues', false),
  '회원은 운영진 명단과 공개 찬조 합계만 보고 회비 합계는 없다'
);
select is(
  (select jsonb_array_length(public.get_term_summary(club, (select id from tmp_k where k = 'next'))->'officers') from tmp_c),
  1,
  '회원도 지난 임기 운영진(역대 운영진)을 본다'
);
select test_as_user('d4444444-4444-4444-8444-444444444444');
select is(
  (select jsonb_build_object('sponsor', s->'sponsorship_total', 'dues', s->'dues_total')
   from (select public.get_term_summary(club, term) as s from tmp_c) x),
  jsonb_build_object('sponsor', 150000, 'dues', 30000),
  '운영진은 회비 합계와 전체 찬조 합계를 본다'
);
select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  format('select public.get_term_summary(%L, %L)', (select club from tmp_c), (select term from tmp_c)),
  'P0001', 'FORBIDDEN', '클럽 회원이 아니면 임기 요약을 볼 수 없다'
);

select * from finish();
rollback;
