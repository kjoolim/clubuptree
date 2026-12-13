-- 화면 대조용 데모 데이터 (docs/audits/2026-12-10-conformance-audit.md 3.1)
-- 로컬 전용: `supabase start` 뒤 `psql "$DB_URL" -f supabase/seed/demo.sql`
-- 운영·스테이징 DB에 넣지 않는다. 기본 seed(config의 sql_paths)에도 넣지 않는다.
--
-- 로그인: demo@clubuptree.test / demo-pass-1234 (로컬 GoTrue 전용 계정)
-- 클럽: 골프 "위시티 자이 굿샷"(월례회·핸디·시상·조편성), 족구 "위시티 족구"(편성·경기·확인 요청)
-- 날짜는 now() 기준 상대값이라 언제 넣어도 "다가오는 일정"이 생긴다.

begin;

create or replace function pg_temp.demo_uid(n int) returns uuid
language sql immutable as $$
  select ('d0000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;

create or replace function pg_temp.demo_as(p_uid uuid) returns void
language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end;
$$;

-- 일정 이름의 요일·달과 실제 날짜가 맞게 (UTC 0시 기준, 한국 시간은 같은 날 9시).
-- 다음 요일은 2~8일 뒤(전날 응답 마감이 늘 미래), 지난 요일은 1~7일 전. p_isodow: 월 1 … 일 7.
create or replace function pg_temp.demo_weekday(p_isodow int, p_next boolean) returns timestamptz
language sql stable as $$
  select date_trunc('day', now()) + make_interval(days => case
    when p_next then
      case when (p_isodow - extract(isodow from now())::int + 7) % 7 < 2
        then (p_isodow - extract(isodow from now())::int + 7) % 7 + 7
        else (p_isodow - extract(isodow from now())::int + 7) % 7 end
    else
      -case when (extract(isodow from now())::int - p_isodow + 7) % 7 = 0
        then 7
        else (extract(isodow from now())::int - p_isodow + 7) % 7 end
  end);
$$;

create or replace function pg_temp.demo_thursday(p_next boolean) returns timestamptz
language sql stable as $$ select pg_temp.demo_weekday(4, p_next); $$;

create or replace function pg_temp.demo_third_saturday(p_month timestamptz) returns timestamptz
language sql stable as $$
  select m + make_interval(days => (6 - extract(isodow from m)::int + 7) % 7 + 14)
  from (select date_trunc('month', p_month) as m) s;
$$;

-- 월례회는 매달 셋째 주 토요일(클럽 소개·공지와 같음).
-- 다음 월례회는 9일 뒤 이후라 늘 화요 스크린보다 늦고, 지난 월례회는 오늘보다 앞이다.
create or replace function pg_temp.demo_monthly(p_next boolean) returns timestamptz
language sql stable as $$
  select case
    when p_next then
      case when pg_temp.demo_third_saturday(now() + interval '9 days') >= date_trunc('day', now()) + interval '9 days'
        then pg_temp.demo_third_saturday(now() + interval '9 days')
        else pg_temp.demo_third_saturday(date_trunc('month', now() + interval '9 days') + interval '1 month') end
    else
      case when pg_temp.demo_third_saturday(now()) < date_trunc('day', now())
        then pg_temp.demo_third_saturday(now())
        else pg_temp.demo_third_saturday(date_trunc('month', now()) - interval '1 month') end
  end;
$$;

create or replace function pg_temp.demo_monthly_title(p_next boolean) returns text
language sql stable as $$ select extract(month from pg_temp.demo_monthly(p_next))::int || '월 월례회'; $$;

create or replace function pg_temp.demo_reset() returns void
language plpgsql as $$
begin
  execute 'set local role postgres';
  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;

-- ── 회원 16명 (14명 계정 + 명부 회원 2명) ───────────────────
create temporary table demo_people (n int primary key, nickname text, email text, placeholder boolean);
insert into demo_people values
  (1,  '김운영', 'demo@clubuptree.test', false),
  (2,  '박총무', 'demo02@clubuptree.test', false),
  (3,  '이경기', 'demo03@clubuptree.test', false),
  (4,  '최민수', 'demo04@clubuptree.test', false),
  (5,  '정현우', 'demo05@clubuptree.test', false),
  (6,  '강지훈', 'demo06@clubuptree.test', false),
  (7,  '조성민', 'demo07@clubuptree.test', false),
  (8,  '윤태호', 'demo08@clubuptree.test', false),
  (9,  '장동건', 'demo09@clubuptree.test', false),
  (10, '임재석', 'demo10@clubuptree.test', false),
  (11, '한상철', 'demo11@clubuptree.test', false),
  (12, '오영수', 'demo12@clubuptree.test', false),
  (13, '서준호', 'demo13@clubuptree.test', false),
  (14, '신동욱', 'demo14@clubuptree.test', false),
  (15, '권명부', null, true),
  (16, '황명부', null, true);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select
  pg_temp.demo_uid(n), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  email,
  case when email is null then null else extensions.crypt('demo-pass-1234', extensions.gen_salt('bf')) end,
  case when email is null then null else now() end,
  case when email is null then '{}'::jsonb else '{"provider":"email","providers":["email"]}'::jsonb end,
  jsonb_build_object('name', nickname),
  now() - interval '120 days', now(),
  '', '', '', ''
from demo_people;

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select
  gen_random_uuid(), pg_temp.demo_uid(n), pg_temp.demo_uid(n)::text, 'email',
  jsonb_build_object('sub', pg_temp.demo_uid(n)::text, 'email', email, 'email_verified', true),
  now(), now(), now()
from demo_people
where email is not null;

insert into public.profiles (id, nickname, is_placeholder)
select pg_temp.demo_uid(n), nickname, placeholder from demo_people;

-- ── 클럽 2개 (create_club RPC로 설정·직책·임기·홈 레이아웃까지) ──
select pg_temp.demo_as(pg_temp.demo_uid(1));
select public.create_club('위시티 자이 굿샷', 'golf', '경기 의정부', 'KR', 'event_first', null);
select public.create_club('위시티 족구', 'jokgu', '경기 의정부', 'KR', 'event_first', null);
select pg_temp.demo_reset();

create temporary table demo_club as
select
  (select id from public.clubs where name = '위시티 자이 굿샷' and created_by = pg_temp.demo_uid(1)) as golf,
  (select id from public.clubs where name = '위시티 족구' and created_by = pg_temp.demo_uid(1)) as jokgu;
grant select on demo_club to authenticated;

update public.clubs set
  intro = '매달 셋째 주 토요일 월례회, 화·목 저녁 스크린',
  founded_on = date '2019-03-01',
  theme_color = '#1e7a4c'
where id = (select golf from demo_club);
update public.clubs set
  intro = '매주 목요일 저녁 8시 위시티 체육공원',
  founded_on = date '2021-05-01',
  theme_color = '#1565c0'
where id = (select jokgu from demo_club);

update public.profiles set placeholder_club_id = (select golf from demo_club) where is_placeholder and id in (pg_temp.demo_uid(15), pg_temp.demo_uid(16));

-- 골프: 1~12 + 명부 15·16, 족구: 1, 5~14
insert into public.club_members (club_id, user_id, role, status, joined_at)
select (select golf from demo_club), pg_temp.demo_uid(n),
  case when n in (2, 3) then 'admin'::public.club_role else 'member'::public.club_role end,
  'active'::public.member_status, now() - make_interval(days => 100 - n)
from generate_series(2, 12) n
union all
select (select golf from demo_club), pg_temp.demo_uid(n), 'member'::public.club_role, 'active'::public.member_status, now() - interval '60 days'
from generate_series(15, 16) n
union all
select (select jokgu from demo_club), pg_temp.demo_uid(n),
  case when n = 5 then 'admin'::public.club_role else 'member'::public.club_role end,
  'active'::public.member_status, now() - make_interval(days => 90 - n)
from generate_series(5, 14) n;

update public.club_members set display_name = '김운영(회장)'
where user_id = pg_temp.demo_uid(1) and club_id = (select golf from demo_club);

-- T-014a: 골프 클럽 가입 대기 2명(족구만 있던 13·14). 승인·거절 화면 캡처·E2E용
insert into public.club_members (club_id, user_id, role, status, display_name, join_message, joined_at)
values
  (
    (select golf from demo_club),
    pg_temp.demo_uid(13),
    'member',
    'pending',
    '서준호',
    '평일 저녁 스크린에 나가고 싶어요',
    now() - interval '2 hours'
  ),
  (
    (select golf from demo_club),
    pg_temp.demo_uid(14),
    'member',
    'pending',
    '신동욱',
    '목요일 위주로 나갈게요',
    now() - interval '1 day'
  );
update public.club_settings set join_mode = 'approval'
where club_id = (select golf from demo_club);

insert into public.member_private (club_id, user_id, birth_year, gender, joined_year)
select (select golf from demo_club), pg_temp.demo_uid(n), 1958 + n * 2, 'male', 2019 + (n % 5)
from generate_series(1, 12) n;

update public.club_settings set operation_mode = 'invite', team_making_policy = 'admins_and_facilitators'
where club_id = (select golf from demo_club);

-- T-061 규칙 검색 캡처·E2E: 골프 클럽 로컬 규칙 (공식 Rule 18.2와 연결).
-- 수정자는 기존 데모 회원 박총무(demo_uid 2). display_name은 다른 E2E(박총무)가 쓰므로 바꾸지 않는다.
insert into public.local_rules (
  club_id, title, body, scope, related_article_id, updated_by, updated_at, is_active
)
select
  (select golf from demo_club),
  'OB 나면 특설티에서 4타째',
  '월례회·필드 라운드에서 OB가 나면 다음 티샷은 해당 홀 특설티에서 4타째로 칩니다. 스크린은 기기 설정을 따릅니다.',
  array['field', 'tournament']::text[],
  a.id,
  pg_temp.demo_uid(2),
  timestamptz '2025-11-03 10:00:00+09',
  true
from public.rule_articles a
where a.ref_code = 'Rule 18.2'
limit 1;

-- T-062 이력·비교 캡처: v1 → v2
update public.local_rules
set version = 2
where club_id = (select golf from demo_club)
  and title = 'OB 나면 특설티에서 4타째';
insert into public.local_rule_history (rule_id, version, snapshot, changed_by, changed_at)
select
  r.id,
  1,
  jsonb_build_object(
    'title', r.title,
    'body', 'OB가 나면 그 자리에서 한 타 더하고 칩니다.',
    'value', null,
    'scope', to_jsonb(r.scope),
    'related_article_id', r.related_article_id,
    'is_active', true,
    'template_id', null
  ),
  r.updated_by,
  timestamptz '2025-10-01 10:00:00+09'
from public.local_rules r
where r.club_id = (select golf from demo_club)
  and r.title = 'OB 나면 특설티에서 4타째';
insert into public.local_rule_history (rule_id, version, snapshot, changed_by, changed_at)
select
  r.id,
  2,
  jsonb_build_object(
    'title', r.title,
    'body', r.body,
    'value', null,
    'scope', to_jsonb(r.scope),
    'related_article_id', r.related_article_id,
    'is_active', true,
    'template_id', null
  ),
  r.updated_by,
  r.updated_at
from public.local_rules r
where r.club_id = (select golf from demo_club)
  and r.title = 'OB 나면 특설티에서 4타째';

-- ── 골프 임기·직책 (T-120, SCR-433·433a): 고문(일반 회원 권한) 추가, 지금 임기 운영진 4명, 지난 임기 1개 ──
insert into public.club_titles (club_id, name, role, is_owner, sort_order)
values ((select golf from demo_club), '고문', 'member', false, 3);
insert into public.term_officers (term_id, user_id, title_id, title, role)
select t.id, pg_temp.demo_uid(x.n), ti.id, ti.name, ti.role
from public.club_terms t
join (values (2, '총무'), (3, '경기이사'), (4, '고문')) as x(n, title) on true
join public.club_titles ti on ti.club_id = t.club_id and ti.name = x.title
where t.club_id = (select golf from demo_club) and t.status = 'active';
with past as (
  insert into public.club_terms (club_id, name, starts_on, ends_on, status, created_at)
  values (
    (select golf from demo_club),
    (extract(year from timezone('Asia/Seoul', now()))::int - 1) || '년 운영진',
    make_date(extract(year from timezone('Asia/Seoul', now()))::int - 1, 1, 1),
    make_date(extract(year from timezone('Asia/Seoul', now()))::int - 1, 12, 31),
    'closed',
    now() - interval '1 year'
  )
  returning id, club_id
)
insert into public.term_officers (term_id, user_id, title_id, title, role)
select past.id, pg_temp.demo_uid(x.n), ti.id, x.title, ti.role
from past
join (values (1, '회장'), (3, '총무'), (2, '경기이사'), (5, '고문')) as x(n, title) on true
join public.club_titles ti on ti.club_id = past.club_id and ti.name = x.title;
update public.club_settings set jokgu_players = 4, jokgu_sets_to_win = 2, jokgu_points_per_set = 15, jokgu_deuce_cap = 17
where club_id = (select jokgu from demo_club);

-- ── 공지 ───────────────────────────────────────────────────
insert into public.notices (club_id, title, body, pinned, created_by, created_at)
values
  ((select golf from demo_club), pg_temp.demo_monthly_title(true) || ' 안내', pg_temp.demo_monthly_title(true) || '는 셋째 주 토요일 오전 7시 티오프예요. 회비는 현장에서 받아요.', true, pg_temp.demo_uid(1), now() - interval '2 days'),
  ((select golf from demo_club), '연말 시상 기준', '올해 시상은 메달리스트·롱기스트·니어리스트 3종이에요.', false, pg_temp.demo_uid(2), now() - interval '10 days'),
  ((select jokgu from demo_club), '목요 정기전 장소 변경', '이번 주부터 위시티 체육공원 2코트에서 해요.', true, pg_temp.demo_uid(1), now() - interval '1 day');

-- ── 회비·찬조 ─────────────────────────────────────────────
insert into public.dues_items (id, club_id, title, amount, due_on, created_by)
values ('dd000000-0000-4000-8000-000000000001', (select golf from demo_club), '12월 월회비', 30000, (now() + interval '5 days')::date, pg_temp.demo_uid(2));
insert into public.dues_payments (item_id, user_id, paid, paid_at, marked_by)
select 'dd000000-0000-4000-8000-000000000001', pg_temp.demo_uid(n), n <= 8, case when n <= 8 then now() - interval '1 day' end, pg_temp.demo_uid(2)
from generate_series(1, 12) n;

insert into public.sponsorships (club_id, sponsor_user_id, kind, amount, item, received_on, visibility, recorded_by)
values
  ((select golf from demo_club), pg_temp.demo_uid(4), 'cash', 200000, null, (now() - interval '8 days')::date, 'members', pg_temp.demo_uid(2)),
  ((select golf from demo_club), pg_temp.demo_uid(7), 'goods', null, '골프공 2더즌', (now() - interval '8 days')::date, 'members', pg_temp.demo_uid(2));

-- ── 핸디 정책 (월례회 네트 기준) ───────────────────────────
select pg_temp.demo_as(pg_temp.demo_uid(1));
select public.upsert_handicap_policy(jsonb_build_object(
  'club_id', (select golf from demo_club),
  'name', '월례회 기본',
  'base', 'club_screen',
  'combine', 'sum',
  'rules', jsonb_build_array(jsonb_build_object(
    'id', 'r60', 'label', '60세 이상', 'when', jsonb_build_object('age_gte', 60),
    'adjust', jsonb_build_object('op', 'add', 'value', 2)
  )),
  'is_default', true
));
select pg_temp.demo_reset();

-- ── 자주 쓰는 장소 (FR-A30): 첫 장소가 기본 장소, 골프는 보관한 장소 1개 ──
select pg_temp.demo_as(pg_temp.demo_uid(1));
select public.upsert_place(jsonb_build_object('club_id', (select golf from demo_club), 'name', '레이크우드CC',
  'map_url', 'https://map.kakao.com/?q=레이크우드CC', 'course_labels', jsonb_build_array('OUT', 'IN')));
select public.upsert_place(jsonb_build_object('club_id', (select golf from demo_club), 'name', '골프존파크 위시티점',
  'map_url', 'https://map.kakao.com/?q=골프존파크', 'note', '화요 스크린'));
select public.upsert_place(jsonb_build_object('club_id', (select golf from demo_club), 'name', '솔빛CC',
  'map_url', 'https://map.kakao.com/?q=솔빛CC'));
select public.archive_place(public.upsert_place(jsonb_build_object('club_id', (select golf from demo_club), 'name', '옛 스크린 연습장')));
select public.upsert_place(jsonb_build_object('club_id', (select jokgu from demo_club), 'name', '위시티 체육공원 2코트',
  'map_url', 'https://map.kakao.com/?q=위시티체육공원'));
select public.upsert_place(jsonb_build_object('club_id', (select jokgu from demo_club), 'name', '위시티 실내체육관',
  'note', '비 올 때'));
select pg_temp.demo_reset();

-- ── 골프장 기초데이터 (FR-B28, 목업 CourseSearch). 실제 공공데이터는 scripts/golf-venues/import-mcst.ts ──
insert into public.golf_venues (id, source, source_key, kind, name, sido, sigungu, holes_total, ownership, verified) values
  ('9d000000-0000-4000-8000-000000000001', 'mcst', 'demo:솔빛레이크', 'field', '솔빛레이크CC', '경기', '양주시', 27, '대중제', true),
  ('9d000000-0000-4000-8000-000000000002', 'mcst', 'demo:하늘레이크', 'field', '하늘레이크CC', '경기', '화성시', 18, '대중제', true),
  ('9d000000-0000-4000-8000-000000000003', 'mcst', 'demo:누리레이크', 'field', '누리레이크GC', '강원', '원주시', 27, '회원제', true);
insert into public.golf_venue_courses (venue_id, name, holes, par, sort, verified) values
  ('9d000000-0000-4000-8000-000000000001', '레이크', 9, 36, 0, true),
  ('9d000000-0000-4000-8000-000000000001', '밸리', 9, 36, 1, true),
  ('9d000000-0000-4000-8000-000000000001', '마운틴', 9, 36, 2, true),
  ('9d000000-0000-4000-8000-000000000002', '전체 18홀', 18, 72, 0, true);

-- ── 일정 ───────────────────────────────────────────────────
-- e…01 골프 화요 스크린(다가옴)  e…02 골프 지난 월례회(결과·시상)  e…03 골프 다음 월례회(다가옴·조편성 중)
-- e…11 족구 목요 정기전(다가옴·편성 확정)  e…12 족구 지난주 정기전(경기 기록)
insert into public.events (id, club_id, kind, title, starts_at, ends_at, place_name, place_url, capacity, rsvp_deadline, created_by, handicap_policy_id)
values
  ('e0000000-0000-4000-8000-000000000001', (select golf from demo_club), 'regular', '화요 스크린 라운드',
    pg_temp.demo_weekday(2, true) + interval '11 hours', pg_temp.demo_weekday(2, true) + interval '14 hours',
    '골프존파크 위시티점', 'https://map.kakao.com/?q=골프존파크', 12, pg_temp.demo_weekday(2, true) - interval '1 day' + interval '12 hours', pg_temp.demo_uid(1), null),
  -- 월례회: 한국 시간 오전 7시 티오프(UTC 전날 22시) ~ 오후 1시, 응답 마감은 사흘 전(수) 밤 9시
  ('e0000000-0000-4000-8000-000000000002', (select golf from demo_club), 'tournament', pg_temp.demo_monthly_title(false),
    pg_temp.demo_monthly(false) - interval '2 hours', pg_temp.demo_monthly(false) + interval '4 hours',
    '레이크우드CC', 'https://map.kakao.com/?q=레이크우드CC', 16, pg_temp.demo_monthly(false) - interval '3 days' + interval '12 hours', pg_temp.demo_uid(1),
    (select id from public.handicap_policies where club_id = (select golf from demo_club) and is_default)),
  ('e0000000-0000-4000-8000-000000000003', (select golf from demo_club), 'tournament', pg_temp.demo_monthly_title(true),
    pg_temp.demo_monthly(true) - interval '2 hours', pg_temp.demo_monthly(true) + interval '4 hours',
    '레이크우드CC', 'https://map.kakao.com/?q=레이크우드CC', 16, pg_temp.demo_monthly(true) - interval '3 days' + interval '12 hours', pg_temp.demo_uid(1),
    (select id from public.handicap_policies where club_id = (select golf from demo_club) and is_default)),
  ('e0000000-0000-4000-8000-000000000011', (select jokgu from demo_club), 'regular', '목요 정기전',
    pg_temp.demo_thursday(true) + interval '11 hours', pg_temp.demo_thursday(true) + interval '13 hours',
    '위시티 체육공원 2코트', 'https://map.kakao.com/?q=위시티체육공원', 12, pg_temp.demo_thursday(true) - interval '1 day' + interval '12 hours', pg_temp.demo_uid(1), null),
  ('e0000000-0000-4000-8000-000000000012', (select jokgu from demo_club), 'regular', '목요 정기전',
    pg_temp.demo_thursday(false) + interval '11 hours', pg_temp.demo_thursday(false) + interval '13 hours',
    '위시티 체육공원 2코트', 'https://map.kakao.com/?q=위시티체육공원', 12, null, pg_temp.demo_uid(1), null);

update public.events e set place_id = p.id
from public.club_places p
where p.club_id = e.club_id and p.name = e.place_name and p.archived_at is null
  and e.id::text like 'e0000000-0000-4000-8000-0000000000%';

-- QR 출석 서명 비밀 (upsert_event와 동일, T-022a / FR-A09)
update public.events
set qr_secret = encode(extensions.gen_random_bytes(16), 'hex')
where qr_secret is null;

insert into public.event_facilitators (event_id, user_id) values
  ('e0000000-0000-4000-8000-000000000001', pg_temp.demo_uid(3)),
  ('e0000000-0000-4000-8000-000000000003', pg_temp.demo_uid(3)),
  ('e0000000-0000-4000-8000-000000000011', pg_temp.demo_uid(5));

-- 참석 응답: 데모 사용자(1)는 정기 스크린·족구 정기전은 아직 미응답(응답 버튼 상태 확인용)
insert into public.event_rsvps (event_id, user_id, status, responded_at)
select 'e0000000-0000-4000-8000-000000000001'::uuid, pg_temp.demo_uid(n),
  (case when n <= 9 then 'going' when n = 10 then 'maybe' else 'not_going' end)::public.rsvp_status, now() - make_interval(hours => n)
from generate_series(2, 11) n
union all
select 'e0000000-0000-4000-8000-000000000002'::uuid, pg_temp.demo_uid(n), 'going'::public.rsvp_status, pg_temp.demo_monthly(false) - interval '5 days'
from generate_series(1, 12) n
union all
select 'e0000000-0000-4000-8000-000000000003'::uuid, pg_temp.demo_uid(n), 'going', now() - make_interval(hours => n)
from generate_series(1, 12) n
union all
select 'e0000000-0000-4000-8000-000000000003'::uuid, pg_temp.demo_uid(n), 'going', now() - interval '3 hours'
from generate_series(15, 16) n
union all
select 'e0000000-0000-4000-8000-000000000011'::uuid, pg_temp.demo_uid(n),
  (case when n <= 12 then 'going' when n = 13 then 'maybe' else 'not_going' end)::public.rsvp_status, now() - make_interval(hours => n)
from generate_series(5, 14) n
union all
select 'e0000000-0000-4000-8000-000000000012'::uuid, pg_temp.demo_uid(n), 'going', pg_temp.demo_thursday(false) - interval '1 day'
from (select 1 as n union all select generate_series(5, 12)) t;

insert into public.attendance (event_id, user_id, method, checked_by, checked_at)
select 'e0000000-0000-4000-8000-000000000002'::uuid, pg_temp.demo_uid(n), 'admin', pg_temp.demo_uid(1), pg_temp.demo_monthly(false) - interval '3 hours'
from generate_series(1, 12) n
union all
select 'e0000000-0000-4000-8000-000000000012'::uuid, pg_temp.demo_uid(n), 'admin', pg_temp.demo_uid(1), pg_temp.demo_thursday(false) + interval '13 hours'
from (select 1 as n union all select generate_series(5, 12)) t;

-- ── 골프 라운드 (핸디 산출용 지난 라운드 + 지난 월례회 결과) ──
select pg_temp.demo_as(pg_temp.demo_uid(1));
select public.submit_golf_round(jsonb_build_object(
  'club_id', (select golf from demo_club),
  'played_at', pg_temp.demo_monthly(false) - make_interval(days => 40 - r * 6),
  'round_kind', 'screen',
  'course_name', (array['골프존 스카이72', '골프존 남서울', '골프존 레이크사이드'])[1 + r % 3],
  'holes', 18, 'par', 72,
  'scores', (
    select jsonb_agg(jsonb_build_object('user_id', pg_temp.demo_uid(g * 4 + k), 'gross', 78 + (g * 4 + k) * 2 + ((r + k) % 5)))
    from generate_series(1, 4) k
  )
))
from generate_series(0, 2) g, generate_series(0, 4) r
where g * 4 + 4 <= 12;

select public.freeze_handicap_snapshot('e0000000-0000-4000-8000-000000000002'::uuid);

select public.submit_bulk_results('e0000000-0000-4000-8000-000000000002'::uuid, (
  select jsonb_agg(jsonb_build_object(
    'played_at', pg_temp.demo_monthly(false) + interval '3 hours',
    'round_kind', 'field', 'course_name', '레이크우드CC', 'holes', 18, 'par', 72,
    'scores', (
      select jsonb_agg(jsonb_build_object('user_id', pg_temp.demo_uid(g * 4 + k), 'gross', 80 + ((g * 4 + k) * 7) % 19))
      from generate_series(1, 4) k
    )
  ))
  from generate_series(0, 2) g
));

-- 지난 월례회 조편성(확정) · 다음 월례회 조편성(편집 중)
select public.save_team_sheet(jsonb_build_object(
  'event_id', 'e0000000-0000-4000-8000-000000000002', 'kind', 'golf_groups', 'mode', 'auto', 'team_count', 3, 'seed', 7,
  'slots', (select jsonb_agg(jsonb_build_object('user_id', pg_temp.demo_uid(n), 'team_no', 1 + (n - 1) % 3, 'is_captain', n <= 3)) from generate_series(1, 12) n)
));
select public.save_team_sheet(jsonb_build_object(
  'event_id', 'e0000000-0000-4000-8000-000000000003', 'kind', 'golf_groups', 'mode', 'auto', 'team_count', 4, 'seed', 11,
  'slots', (
    select jsonb_agg(jsonb_build_object('user_id', u, 'team_no', 1 + (rn - 1) % 4, 'is_captain', rn <= 4))
    from (select u, row_number() over () as rn from unnest(array[
      pg_temp.demo_uid(1), pg_temp.demo_uid(2), pg_temp.demo_uid(3), pg_temp.demo_uid(4), pg_temp.demo_uid(5), pg_temp.demo_uid(6), pg_temp.demo_uid(7),
      pg_temp.demo_uid(8), pg_temp.demo_uid(9), pg_temp.demo_uid(10), pg_temp.demo_uid(11), pg_temp.demo_uid(12), pg_temp.demo_uid(15), pg_temp.demo_uid(16)
    ]) as u) t
  )
));

select public.finalize_team_sheet((select id from public.team_sheets where event_id = 'e0000000-0000-4000-8000-000000000002'));

-- 시상 항목·지난 월례회 시상 확정
select public.upsert_award_type(jsonb_build_object(
  'club_id', (select golf from demo_club), 'name', '메달리스트', 'sport', 'golf', 'method', 'rank',
  'criteria', jsonb_build_object('metric', 'gross', 'rank', 1), 'prize', '트로피', 'priority', 10, 'group_key', 'main'
));
select public.upsert_award_type(jsonb_build_object(
  'club_id', (select golf from demo_club), 'name', '네트 우승', 'sport', 'golf', 'method', 'rank',
  'criteria', jsonb_build_object('metric', 'net', 'rank', 1), 'prize', '상품권 10만 원', 'prize_amount', 100000, 'priority', 20, 'group_key', 'main'
));
select public.upsert_award_type(jsonb_build_object(
  'club_id', (select golf from demo_club), 'name', '롱기스트', 'sport', 'golf', 'method', 'manual', 'prize', '골프공', 'priority', 30
));
select public.confirm_awards(
  'e0000000-0000-4000-8000-000000000002'::uuid,
  (
    select jsonb_agg(
      jsonb_build_object('award_type_id', a->>'award_type_id', 'user_id', a->>'user_id', 'basis', a->'basis')
      || case when a->'basis'->>'method' = 'manual' then jsonb_build_object('override_reason', '현장 측정') else '{}'::jsonb end
    )
    from jsonb_array_elements(public.preview_awards(
      'e0000000-0000-4000-8000-000000000002'::uuid,
      jsonb_build_array(jsonb_build_object(
        'award_type_id', (select id from public.award_types where club_id = (select golf from demo_club) and name = '롱기스트'),
        'user_id', pg_temp.demo_uid(6)
      ))
    )) a
    where a->>'user_id' is not null
  )
);
select pg_temp.demo_reset();

-- ── 족구: 다가오는 정기전 편성(확정) · 지난주 경기 ─────────────
select pg_temp.demo_as(pg_temp.demo_uid(1));
select public.save_team_sheet(jsonb_build_object(
  'event_id', 'e0000000-0000-4000-8000-000000000011', 'kind', 'jokgu_teams', 'mode', 'auto', 'team_count', 2, 'seed', 3,
  'slots', (
    select jsonb_agg(jsonb_build_object('user_id', u, 'team_no', t, 'is_captain', false))
    from (values
      (pg_temp.demo_uid(1), 1), (pg_temp.demo_uid(6), 1), (pg_temp.demo_uid(8), 1), (pg_temp.demo_uid(11), 1),
      (pg_temp.demo_uid(5), 2), (pg_temp.demo_uid(7), 2), (pg_temp.demo_uid(9), 2), (pg_temp.demo_uid(12), 2)
    ) as v(u, t)
  )
));
select public.finalize_team_sheet((select id from public.team_sheets where event_id = 'e0000000-0000-4000-8000-000000000011'));

-- 운영진(1)이 넣은 경기는 바로 확정 → 실력 점수 반영
select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select jokgu from demo_club),
  'event_id', 'e0000000-0000-4000-8000-000000000012',
  'played_at', pg_temp.demo_thursday(false) + interval '11 hours' + make_interval(mins => i * 20),
  'side1', (array[
    jsonb_build_array(pg_temp.demo_uid(1), pg_temp.demo_uid(6), pg_temp.demo_uid(8), pg_temp.demo_uid(11)),
    jsonb_build_array(pg_temp.demo_uid(1), pg_temp.demo_uid(7), pg_temp.demo_uid(9), pg_temp.demo_uid(10)),
    jsonb_build_array(pg_temp.demo_uid(5), pg_temp.demo_uid(6), pg_temp.demo_uid(9), pg_temp.demo_uid(12)),
    jsonb_build_array(pg_temp.demo_uid(1), pg_temp.demo_uid(5), pg_temp.demo_uid(8), pg_temp.demo_uid(12))
  ])[i + 1],
  'side2', (array[
    jsonb_build_array(pg_temp.demo_uid(5), pg_temp.demo_uid(7), pg_temp.demo_uid(9), pg_temp.demo_uid(12)),
    jsonb_build_array(pg_temp.demo_uid(5), pg_temp.demo_uid(6), pg_temp.demo_uid(8), pg_temp.demo_uid(11)),
    jsonb_build_array(pg_temp.demo_uid(7), pg_temp.demo_uid(8), pg_temp.demo_uid(10), pg_temp.demo_uid(11)),
    jsonb_build_array(pg_temp.demo_uid(6), pg_temp.demo_uid(7), pg_temp.demo_uid(10), pg_temp.demo_uid(11))
  ])[i + 1],
  'sets', (array[
    '[{"s1":15,"s2":12},{"s1":13,"s2":15},{"s1":15,"s2":11}]'::jsonb,
    '[{"s1":15,"s2":9},{"s1":15,"s2":13}]'::jsonb,
    '[{"s1":12,"s2":15},{"s1":16,"s2":14},{"s1":14,"s2":16}]'::jsonb,
    '[{"s1":16,"s2":14},{"s1":15,"s2":10}]'::jsonb
  ])[i + 1]
))
from generate_series(0, 3) i;
select pg_temp.demo_reset();

-- 일반 회원(6)이 넣은 경기: 데모 사용자(1)가 상대팀이라 기록 탭에 "확인 요청"이 뜬다
select pg_temp.demo_as(pg_temp.demo_uid(6));
select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select jokgu from demo_club),
  'played_at', now() - interval '3 hours',
  'side1', jsonb_build_array(pg_temp.demo_uid(6), pg_temp.demo_uid(9), pg_temp.demo_uid(10), pg_temp.demo_uid(13)),
  'side2', jsonb_build_array(pg_temp.demo_uid(1), pg_temp.demo_uid(7), pg_temp.demo_uid(8), pg_temp.demo_uid(14)),
  'sets', '[{"s1":15,"s2":13},{"s1":11,"s2":15},{"s1":15,"s2":12}]'::jsonb
));
select pg_temp.demo_reset();

-- 데모 사용자(1)와 같은 팀인 회원(7)이 넣은 경기: 최근 경기에 "상대 확인을 기다리는 중"이 뜬다
select pg_temp.demo_as(pg_temp.demo_uid(7));
select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select jokgu from demo_club),
  'played_at', now() - interval '1 hour',
  'side1', jsonb_build_array(pg_temp.demo_uid(7), pg_temp.demo_uid(1), pg_temp.demo_uid(13), pg_temp.demo_uid(14)),
  'side2', jsonb_build_array(pg_temp.demo_uid(8), pg_temp.demo_uid(10), pg_temp.demo_uid(11), pg_temp.demo_uid(12)),
  'sets', '[{"s1":15,"s2":10},{"s1":15,"s2":12}]'::jsonb
));
select pg_temp.demo_reset();

-- T-053 / SCR-504: 시드에서 쌓인 XP로 레벨이 올라도 축하 모달이 캡처·E2E를 가리지 않게 확인 처리
update public.club_members
set celebrated_level = level
where celebrated_level <> level;

commit;
