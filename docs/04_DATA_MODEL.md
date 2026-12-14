# 04. 데이터 모델 (Supabase Postgres)

- 기준: `01_PRD.md` v0.3(+FR-B27), `03_ARCHITECTURE.md`
- 이 문서의 SQL은 `supabase/migrations/`의 **초기 마이그레이션 초안**이다. Cursor는 영역별로 나눠 마이그레이션 파일을 만든다 (`0001_core.sql`, `0002_events.sql` …).
- 규칙: 모든 PK는 `uuid default gen_random_uuid()`, 시간은 `timestamptz`(UTC), 금액은 `bigint` 최소단위 + `currency char(3)`, 모든 테이블 RLS ON

---

## 0. ERD 개요

```mermaid
erDiagram
  profiles ||--o{ club_members : joins
  clubs ||--o{ club_members : has
  clubs ||--|| club_settings : has
  clubs ||--o{ events : schedules
  events ||--o{ event_rsvps : receives
  events ||--o{ attendance : records
  events ||--o{ team_sheets : "편짜기"
  team_sheets ||--o{ team_slots : contains
  clubs ||--o{ matches : records
  matches ||--o{ match_participants : has
  matches ||--o{ jokgu_sets : "족구 세트"
  matches ||--o| golf_rounds : "골프 라운드"
  matches ||--o{ match_confirmations : verified_by
  clubs ||--o{ player_ratings : ranks
  player_ratings ||--o{ rating_events : history
  clubs ||--o{ local_rules : defines
  rule_articles ||--o{ local_rules : relates
  clubs ||--o{ bylaw_versions : governs
  bylaw_versions ||--o{ bylaw_articles : contains
  clubs ||--o{ albums : has
  albums ||--o{ media : contains
  clubs ||--|| storage_usage : meters
  clubs ||--o| club_subscriptions : pays
  clubs ||--o{ home_layouts : designs
```

---

## 1. 공통 타입·확장

```sql
create extension if not exists pgcrypto;
create extension if not exists pg_trgm;
create extension if not exists pg_cron;

create type sport_code      as enum ('golf', 'jokgu');           -- 종목 추가 시 확장
create type club_role       as enum ('owner', 'admin', 'member');
create type member_status   as enum ('pending', 'active', 'left', 'banned');
create type rsvp_status     as enum ('going', 'not_going', 'maybe', 'waitlist');
create type match_status    as enum ('draft', 'pending', 'confirmed', 'disputed', 'void');
create type team_policy     as enum ('admins_only', 'admins_and_facilitators', 'all_members');
create type media_status    as enum ('reserved', 'ready', 'hidden', 'deleted');
create type media_kind      as enum ('image', 'video');
create type rating_metric   as enum ('elo', 'handicap_screen', 'handicap_field');
create type vote_status     as enum ('open', 'passed', 'rejected', 'cancelled');

-- updated_at 자동 갱신
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
```

---

## 2. 사용자·클럽

```sql
create table profiles (
  id            uuid primary key,                     -- 가입 시 auth.users.id와 같음. T-090 이후 auth FK 없음(tombstone)
  nickname      text not null check (char_length(nickname) between 1 and 20),
  avatar_path   text,
  locale        text not null default 'ko',          -- 'ko' | 'en'
  timezone      text not null default 'Asia/Seoul',
  distance_unit text not null default 'm' check (distance_unit in ('m','yd')),
  is_placeholder boolean not null default false,      -- 명부 회원(FR-A21): 로그인 수단 없는 자리 계정. 서버(service role)가 auth 사용자를 만들어 연결
  placeholder_club_id uuid,                           -- 명부 회원을 만든 클럽
  merged_into   uuid references profiles,             -- 계정 연결(병합) 후 실제 계정 id
  deleted_at    timestamptz,                          -- 계정 삭제 완료 시 (T-090). 표시는 "탈퇴한 회원"
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
-- 이메일은 profiles에 복사하지 않는다. 본인만 auth.users·세션에서 읽는다(FR-A34, 03 §5.1a).
-- 계정 삭제(T-090): profiles 행은 경기·출석 FK를 위해 남기고, auth.users는 워커가 삭제한다.
-- profiles.id → auth.users FK는 0077에서 제거(tombstone 프로필).

-- 계정 삭제 요청·7일 유예 (NFR-04, FR-A00 ⑤). 쓰기는 RPC만, RLS는 본인 SELECT.
create table account_deletions (
  user_id       uuid primary key references profiles,
  requested_at  timestamptz not null,
  scheduled_at  timestamptz not null,                 -- requested_at + 7일
  cancelled_at  timestamptz,
  completed_at  timestamptz,
  reason        text,
  snapshot      jsonb not null default '{}',          -- 취소 복원용(닉네임·멤버십)
  delete_solo_clubs boolean not null default false,
  last_error    text,
  attempt_count int not null default 0
);

-- 카카오가 알려 준 이메일 인증 여부 (T-010d, FR-A34). GoTrue가 카카오 이메일을 항상 인증됨으로 저장해서 따로 둔다.
-- service role(`kakao-oidc`)만 쓰고 읽는다. 클라이언트 grant 없음, `account_status()`로만 결과가 보인다.
create table kakao_email_checks (
  kakao_sub      text primary key,                  -- 카카오 회원번호 = id_token sub = identities.provider_id
  email_verified boolean not null,                  -- is_email_valid && is_email_verified
  checked_at     timestamptz not null default now()
);

create table clubs (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 2 and 30),
  sport         sport_code not null,
  region        text,
  country       char(2) not null default 'KR',
  intro         text,
  emblem_path   text,
  cover_path    text,
  theme_color   text not null default '#2E7D32',
  founded_on    date,
  club_xp       bigint not null default 0,            -- FR-C04
  club_level    int not null default 1,
  created_by    uuid not null references profiles,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table club_members (
  club_id       uuid references clubs on delete cascade,
  user_id       uuid references profiles on delete cascade,
  role          club_role not null default 'member',
  status        member_status not null default 'active',
  xp            bigint not null default 0,            -- 서버만 갱신
  level         int not null default 1,
  celebrated_level int not null default 1,           -- SCR-504 확인한 레벨. level보다 작으면 다음 실행에 축하 1회 (FR-C01). 서버만 갱신. 1 ≤ celebrated_level ≤ level
  equipped_title_id uuid,
  is_facilitator boolean not null default false,      -- 상시 진행자 (FR-B27)
  display_name  text check (char_length(display_name) between 1 and 20), -- 클럽 내 표시 이름 (FR-A14), null이면 profiles.nickname
  join_message  text,                                 -- 공개 클럽 가입 신청 인사말 (FR-A16)
  invited_via   uuid,                                 -- 사용한 초대 링크 (FR-A13 추적)
  joined_at     timestamptz not null default now(),
  left_at       timestamptz,                          -- 탈퇴·강퇴 시각 (FR-A15)
  removed_by    uuid references profiles,             -- 강퇴한 운영진 (본인 탈퇴면 null)
  removed_reason text,                                -- 운영진만 열람
  rejoin_blocked boolean not null default false,      -- 재가입 차단
  primary key (club_id, user_id)
);
-- 재가입 시 같은 행을 status='active'로 되살려 xp·level·기록을 이어받는다 (새 행을 만들지 않음)
create index on club_members (user_id) where status = 'active';

create table club_settings (
  club_id              uuid primary key references clubs on delete cascade,
  join_mode            text not null default 'auto' check (join_mode in ('auto','approval')),
  golf_tee_interval_min smallint not null default 7 check (golf_tee_interval_min between 5 and 15),   -- FR-B18
  golf_split_min_groups smallint not null default 5 check (golf_split_min_groups between 2 and 30),  -- FR-B18 이 조 수 이상이면 OUT/IN 동시 출발
  golf_course_labels    text[] not null default '{OUT,IN}',                                          -- FR-B18
  operation_mode       text not null default 'invite' check (operation_mode in ('invite','roster')), -- FR-A22 폐쇄(명부) 운영
  readonly_share       text not null default 'none' check (readonly_share in ('none','cards','link')), -- 명부 운영 시 회원 공개 범위
  invite_policy        text not null default 'admins_only' check (invite_policy in ('admins_only','all_members')), -- FR-A13
  require_real_name    boolean not null default false,    -- FR-A14
  visibility           text not null default 'private' check (visibility in ('private','public')), -- FR-A16
  public_slug          text unique check (public_slug ~ '^[a-z0-9-]{3,40}$'), -- 웹 /c/{slug}
  require_bylaw_consent boolean not null default false,  -- FR-F06
  auto_confirm_hours   int not null default 48,           -- FR-B02, 0이면 끔
  team_making_policy   team_policy not null default 'admins_only', -- FR-B27
  season_months        int not null default 6,
  jokgu_players        int not null default 4 check (jokgu_players in (3,4)),
  jokgu_sets_to_win    int not null default 2,
  jokgu_points_per_set int not null default 15,
  jokgu_deuce_cap      int,                               -- 로컬룰 연동 (FR-D06)
  golf_handicap_uses_local_rules boolean not null default false,
  quiet_start          int not null default 22 check (quiet_start between 0 and 23), -- 클럽 기본 방해금지 (자정 넘김 허용)
  quiet_end            int not null default 8  check (quiet_end between 0 and 23),
  payer_user_id        uuid references profiles,          -- 결제자 (FR-G15)
  updated_at           timestamptz not null default now()
);

create table invites (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs on delete cascade,
  code        char(6) not null unique,                    -- 대문자+숫자, 혼동 문자 제외
  created_by  uuid not null references profiles,
  expires_at  timestamptz,
  max_uses    int,
  used_count  int not null default 0,
  revoked_at  timestamptz,                                -- 운영진·발급자 폐기
  created_at  timestamptz not null default now()
);
```

### 2.1 권한 함수 (RLS·Edge Function 공용)

> `can_make_teams`는 `events`·`event_facilitators`를 참조하므로 4장(편짜기) 끝에 정의한다. SQL 함수 본문은 생성 시점에 검증되므로 **마이그레이션 순서를 지켜야 한다**.

```sql
create or replace function is_club_member(p_club uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from club_members
                 where club_id = p_club and user_id = auth.uid() and status = 'active');
$$;

create or replace function is_club_admin(p_club uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from club_members
                 where club_id = p_club and user_id = auth.uid()
                   and status = 'active' and role in ('owner','admin'));
$$;


create or replace function can_pay_for_club(p_club uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from club_members m left join club_settings s on s.club_id = m.club_id
                 where m.club_id = p_club and m.user_id = auth.uid() and m.status = 'active'
                   and (m.role = 'owner' or s.payer_user_id = auth.uid()));
$$;

-- 초대 링크 발급 권한 (FR-A13)
create or replace function can_invite(p_club uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_club_admin(p_club)
      or (is_club_member(p_club)
          and exists (select 1 from club_settings where club_id = p_club and invite_policy = 'all_members'));
$$;

-- 공개 클럽 목록 (FR-A16): 회원 정보 없이 공개 항목만
create or replace view club_directory with (security_invoker = false) as
  select c.id, c.name, c.sport, c.region, c.country, c.intro, c.emblem_path, c.cover_path,
         c.club_level, s.public_slug,
         (select count(*) from club_members m where m.club_id = c.id and m.status = 'active') as member_count
  from clubs c join club_settings s on s.club_id = c.id
  where s.visibility = 'public';
```

### 2.2 공개 클럽·동네·모집·가입 관리 (v0.8, FR-A16·A26~A29)

```sql
alter table clubs
  add column region_sido   text,             -- '경기도'
  add column region_sigungu text,            -- '화성시'
  add column region_dong   text,             -- '동탄2동' (행정동)
  add column region_code   text,             -- 행정표준코드(법정/행정동) — 검색·인접 판단용
  add column home_place_id uuid;             -- 활동 장소 = 기본 장소 (§3-1 club_places, FR-A30). FK는 §3-1에서 추가

create table region_neighbors (              -- 인접 시군구 (정적 시드)
  sigungu_code text, neighbor_code text, primary key (sigungu_code, neighbor_code)
);

alter table profiles add column home_region_code text;  -- '내 동네' (선택)

create table club_recruitment (              -- 모집 안내 (FR-A26)
  club_id      uuid primary key references clubs on delete cascade,
  status       text not null default 'closed' check (status in ('open','closed')),
  audience     jsonb not null default '{}',  -- {"gender":"any","age":["40s","50s"],"level":"초보 환영","grade_min":null}
  schedule_summary text,                     -- '매주 목 19~22시, 토 07~10시'
  time_slots   text[] not null default '{}', -- 필터용: {'wkday_eve','wkend_am',…}
  dues_note    text,                         -- '월 3만원' / '문의'
  bring_note   text,
  trial_fee_note text,
  methods      text[] not null default '{apply}' check (methods <@ array['apply','inquiry','trial','openchat']),
  openchat_url text check (openchat_url is null or openchat_url ~ '^https://open\.kakao\.com/'),
  questions    jsonb not null default '[]',  -- [{"id":"q1","label":"구력","type":"text","required":true}]
  updated_at   timestamptz not null default now()
);

create table join_requests (                 -- 가입 신청·문의·체험 공용 (FR-A27·A28)
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs on delete cascade,
  user_id     uuid not null references profiles on delete cascade,
  kind        text not null check (kind in ('apply','inquiry','trial')),
  status      text not null default 'pending' check (status in ('pending','held','approved','rejected','answered','accepted','withdrawn','expired')),
  answers     jsonb,                         -- apply: 질문지 답변
  message     text check (char_length(message) <= 500),
  reply       text check (char_length(reply) <= 500),  -- inquiry 답변 / 거절 사유(선택)
  trial_event_id uuid references events,     -- trial: 참석할 일정
  handled_by  uuid references profiles,
  handled_at  timestamptz,
  created_at  timestamptz not null default now(),
  purge_after timestamptz                    -- 거절·미처리 90일 뒤 삭제 (pg_cron)
);
create unique index one_open_request on join_requests (club_id, user_id, kind) where status in ('pending','held');

create table reply_templates (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references clubs on delete cascade,
  label text not null, body text not null check (char_length(body) <= 500)
);

-- club_directory 뷰 확장: region_*, home_place(기본 장소의 name·map_url만), recruitment(status, audience, schedule_summary, time_slots, dues_note, methods)
```
- 검색 RPC `search_clubs(region_code, sport?, time_slots?, level?, recruiting_only?, q?, cursor)`: 같은 동 → 같은 시군구 → 인접 시군구 → 나머지 순, 같은 단계 안에서는 모집 중·최근 활동 순. 위치 좌표는 정렬 보조로만 쓰고 저장하지 않음
- RPC: `upsert_recruitment`(운영진), `submit_join_request(club, kind, answers|message|trial_event_id)`(로그인 사용자, FR-A29 제한 검사), `withdraw_join_request`, `handle_join_request(id, action, reply?)`(운영진: approve → club_members 생성 / accept trial → 게스트 RSVP 생성 / answer), `invite_trial_guest(id)`
- RLS: join_requests는 본인 행 + 해당 클럽 운영진만. 쓰기는 RPC 전용
- 알림 키: `join.requested`(기존), `join.inquiry`, `join.trial`, `join.answered`, `join.approved`, `join.rejected`, `join.trial_accepted`

---

## 3. 일정·참석·출석·공지·회비

```sql
create table events (
  id            uuid primary key default gen_random_uuid(),
  club_id       uuid not null references clubs on delete cascade,
  kind          text not null default 'regular' check (kind in ('regular','tournament','social')),
  handicap_policy_id uuid,                -- 월례회 네트 계산 정책 (FR-B16), 6-2장 테이블 참조(순서상 FK는 6-2에서 추가)
  title         text not null,
  starts_at     timestamptz not null,
  ends_at       timestamptz,
  place_name    text,
  place_url     text,
  capacity      int,
  rsvp_deadline timestamptz,
  recurrence    text,                   -- RRULE 문자열 (FR-A04). v0.9부터는 event_series.rrule이 기준, 이 열은 표시용 복사
  series_id     uuid,                   -- 반복 일정 묶음 (v0.9: event_series FK, §3-1)
  qr_secret     text,                   -- QR 출석 토큰 서명용 (FR-A09)
  created_by    uuid not null references profiles,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on events (club_id, starts_at);

create table event_facilitators (       -- 일정별 진행자 (FR-B27)
  event_id uuid references events on delete cascade,
  user_id  uuid references profiles,
  primary key (event_id, user_id)
);

-- §3-1 장소·반복 일정 (v0.9, FR-A30~A32) — 마이그레이션은 새 파일로 (기존 0021·0054 수정 금지)
create table club_places (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  map_url     text check (map_url ~* '^https?://'),
  note        text check (char_length(note) <= 200),
  course_labels text[],                        -- 골프 코스 이름 2개(없으면 club_settings.golf_course_labels)
  lat numeric, lng numeric,
  is_default  boolean not null default false,
  sort        int not null default 0,
  archived_at timestamptz,                     -- 삭제 대신 보관 (FR-A25)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index club_places_one_default on club_places (club_id) where is_default and archived_at is null;
-- 클럽당 보관 안 한 장소 20개 이하: upsert_place에서 검사
alter table clubs add constraint clubs_home_place_fk foreign key (home_place_id) references club_places on delete set null;
-- set_default_place가 clubs.home_place_id도 같이 바꾼다 (기본 장소와 활동 장소는 항상 같음)

create table event_series (
  id            uuid primary key default gen_random_uuid(),
  club_id       uuid not null references clubs on delete cascade,
  rrule         text not null,               -- 지원 범위: 아래 주석
  dtstart_local timestamp not null,          -- 클럽 시간대 기준 첫 회 시작 (벽시계 시각)
  tz            text not null,               -- 만들 때 clubs.timezone 복사
  until_date    date,                        -- '날짜까지'
  max_count     int check (max_count between 1 and 200),  -- 'N회'
  template      jsonb not null,              -- {title, kind, duration_min, place_id, place_name, place_url, capacity,
                                             --  rsvp_deadline_offset_min, handicap_policy_id, round_kind, course_name,
                                             --  tee_offset_min, facilitator_ids[]}
  generated_until date not null,             -- 여기까지 인스턴스를 만들었음
  ended_at      timestamptz,                 -- [끝내기] 또는 규칙 변경으로 나뉨
  split_from    uuid references event_series,-- '이후 일정' 규칙 변경으로 나뉜 이전 시리즈
  season_label  text check (char_length(season_label) <= 40),  -- '2027 월례회' (연간 일정표 제목, FR-A33)
  next_of       uuid references event_series,-- '다음 해 이어 만들기'로 만든 경우 이전 해 시리즈
  created_by    uuid not null references profiles,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
-- rrule 지원 범위 (그 밖은 VALIDATION_FAILED):
--   FREQ=WEEKLY;INTERVAL=1|2;BYDAY=MO[,TU…]          매주·격주, 요일 여러 개
--   FREQ=MONTHLY;BYDAY=1SU|2SU|3SU|4SU|-1SU (요일 아무거나)  N번째/마지막 X요일
--   FREQ=MONTHLY;BYMONTHDAY=1..31|-1                  매월 N일(없는 달은 건너뜀)/말일
--   UNTIL·COUNT는 rrule에 넣지 않고 until_date·max_count 열로 관리

alter table events
  add column place_id        uuid references club_places on delete set null,  -- 고른 저장 장소(직접 쓴 장소면 null)
  add column series_index    int,                 -- 시리즈 안 회차(1부터). 정렬·중복 방지
  add column overridden      text[] not null default '{}',  -- '이 일정만'으로 바꾼 항목 이름 ('place','time','title',…)
  add column cancelled_at    timestamptz,
  add column cancel_reason   text check (char_length(cancel_reason) <= 200),
  add constraint events_series_fk foreign key (series_id) references event_series on delete set null;
create unique index events_series_index_uq on events (series_id, series_index) where series_id is not null;
-- 기존 series_id 값(0054로 만든 매주 반복)은 마이그레이션에서 event_series 행을 만들어 이어 붙인다
--   (rrule·dtstart는 첫 인스턴스에서, template는 첫 인스턴스 값, generated_until = 마지막 인스턴스 날짜)
-- 취소된 일정: 참석 응답 불가(rsvp → EVENT_CANCELLED), 출석·경기 입력 불가, 목록에는 '취소됨'으로 남음
-- 기록 보호: attendance·matches·golf 스코어·award_grants가 하나라도 있는 일정은 시리즈 수정·취소·재생성 대상에서 제외

create table event_rsvps (
  event_id      uuid references events on delete cascade,
  user_id       uuid references profiles,   -- 게스트 응답은 event_guest_rsvps에 별도 저장
  status        rsvp_status not null,
  waitlist_pos  int,
  responded_at  timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table event_guest_rsvps (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references events on delete cascade,
  guest_name text not null,
  status     rsvp_status not null,
  token_hash text not null,
  created_at timestamptz not null default now()
);

create table attendance (
  event_id     uuid references events on delete cascade,
  user_id      uuid references profiles,
  method       text not null check (method in ('admin','qr')),
  checked_by   uuid references profiles,
  checked_at   timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table no_shows (                   -- FR-A11, 출석 확정 시 자동 생성
  event_id uuid references events on delete cascade,
  user_id  uuid references profiles,
  primary key (event_id, user_id)
);

create table notices (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs on delete cascade,
  title       text not null,
  body        text not null,
  pinned      boolean not null default false,
  created_by  uuid not null references profiles,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create table notice_reads (
  notice_id uuid references notices on delete cascade,
  user_id   uuid references profiles,
  read_at   timestamptz not null default now(),
  primary key (notice_id, user_id)
);

create table dues_items (                 -- FR-A10
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs on delete cascade,
  title      text not null,               -- '2027년 1월 회비'
  amount     bigint not null,             -- 최소 단위 (KRW는 원)
  currency   char(3) not null default 'KRW',
  due_on     date,
  created_by uuid not null references profiles,
  created_at timestamptz not null default now()
);
create table dues_payments (
  item_id   uuid references dues_items on delete cascade,
  user_id   uuid references profiles,
  paid      boolean not null default false,
  paid_at   timestamptz,
  marked_by uuid references profiles,
  memo      text,
  primary key (item_id, user_id)
);
```

---

## 4. 편짜기·조편성

```sql
create table team_sheets (               -- 일정 1건당 여러 판(게임별 편성) 가능
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references events on delete cascade,
  club_id     uuid not null references clubs on delete cascade,
  kind        text not null check (kind in ('jokgu_teams','golf_groups')),
  mode        text not null check (mode in ('auto','manual','draft')),
  team_count  int not null,
  seed        int,                        -- 자동 편성 재현용
  constraints jsonb not null default '[]',-- [{type:'same',a,b},{type:'diff',a,b}] (FR-B26)
  status      text not null default 'editing' check (status in ('editing','final')),
  version     int not null default 1,     -- 낙관적 잠금
  created_by  uuid not null references profiles,
  updated_by  uuid references profiles,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create table team_slots (
  sheet_id uuid references team_sheets on delete cascade,
  user_id  uuid references profiles,
  team_no  int not null,                  -- 1..team_count (골프는 조 번호)
  is_captain boolean not null default false,
  primary key (sheet_id, user_id)
);
```

편짜기 권한 함수 (FR-B27)
```sql
create or replace function can_make_teams(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when is_club_admin(e.club_id) then true                       -- 운영진은 항상 가능
    when s.team_making_policy = 'all_members' then is_club_member(e.club_id)
    when s.team_making_policy = 'admins_and_facilitators' then
         exists (select 1 from event_facilitators f where f.event_id = e.id and f.user_id = auth.uid())
      or exists (select 1 from club_members m where m.club_id = e.club_id and m.user_id = auth.uid()
                   and m.status = 'active' and m.is_facilitator)
    else false end
  from events e join club_settings s on s.club_id = e.club_id
  where e.id = p_event;
$$;
```

---

## 5. 경기·검증·레이팅

```sql
create table matches (
  id             uuid primary key default gen_random_uuid(),
  club_id        uuid not null references clubs on delete cascade,
  sport          sport_code not null,
  event_id       uuid references events on delete set null,
  team_sheet_id  uuid references team_sheets on delete set null,
  played_at      timestamptz not null,
  status         match_status not null default 'pending',
  entered_by     uuid not null references profiles,
  entered_as_admin boolean not null default false,  -- 운영진 입력은 즉시 확정 (FR-B03)
  idempotency_key uuid unique,                      -- 오프라인 아웃박스 중복 방지
  confirmed_at   timestamptz,
  auto_confirm_at timestamptz,                      -- entered + club_settings.auto_confirm_hours
  local_rules_applied jsonb not null default '[]',  -- [{rule_id, value}] (FR-D06)
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index on matches (club_id, sport, played_at desc);
create index on matches (status, auto_confirm_at) where status = 'pending';

create table match_participants (
  match_id  uuid references matches on delete cascade,
  user_id   uuid references profiles,
  side      int not null,                 -- 족구: 1|2 팀, 골프: 1 (동반자 모두 같은 side)
  result    numeric,                      -- 족구: 1 승 / 0 패
  primary key (match_id, user_id)
);

create table jokgu_sets (
  match_id  uuid references matches on delete cascade,
  set_no    int not null,
  side1     int not null check (side1 >= 0),
  side2     int not null check (side2 >= 0),
  primary key (match_id, set_no)
);

create table golf_rounds (
  match_id     uuid primary key references matches on delete cascade,
  round_kind   text not null check (round_kind in ('screen','field')),
  course_name  text not null,
  holes        int not null check (holes in (9,18)),
  par          int not null,              -- 코스 기준타수 (18홀 72 등)
  course_rating numeric,                  -- 있으면 WHS 공식 사용 (확장)
  slope_rating  int
);
create table golf_scores (
  match_id  uuid references matches on delete cascade,
  user_id   uuid references profiles,
  gross     int not null check (gross between 18 and 200),
  hole_scores int[],                      -- 선택 (FR-B10·B14). null=총타수만. 있으면 길이=golf_rounds.holes, 각 원소 1~15, sum=gross (RPC 검증)
  mulligans_used int not null default 0,
  primary key (match_id, user_id)
);
-- 스코어카드 표시(SCR-204): core가 OUT(1~9)·IN(10~18)·TOT·파 대비·마크(버디↓○ / 이글↓◎ / 파·보기□ / 더블↑■)를 계산.
-- 홀별 파: 연결된 front/back course의 hole_pars를 이어 붙이거나(18홀 OUT+IN), 없으면 파 미상(표시만 생략, 기본 입력값 4).
-- 수정: 확정 전 입력자·동반자 / 확정 후 운영진+사유. 변경은 audit_logs.

create table match_confirmations (
  match_id   uuid references matches on delete cascade,
  user_id    uuid references profiles,
  action     text not null check (action in ('confirm','dispute')),
  reason     text,
  created_at timestamptz not null default now(),
  primary key (match_id, user_id)
);
create table match_disputes (
  id          uuid primary key default gen_random_uuid(),
  match_id    uuid not null references matches on delete cascade,
  opened_by   uuid not null references profiles,
  reason      text not null,
  resolved_by uuid references profiles,
  resolution  text check (resolution in ('upheld','corrected','voided')),
  resolved_at timestamptz
);

create table seasons (
  id        uuid primary key default gen_random_uuid(),
  club_id   uuid not null references clubs on delete cascade,
  name      text not null,
  starts_on date not null,
  ends_on   date not null,
  closed_at timestamptz,
  final_standings jsonb                    -- 시즌 박제 (FR-B06)
);

create table player_ratings (              -- 현재값 (서버만 갱신)
  club_id   uuid references clubs on delete cascade,
  user_id   uuid references profiles,
  metric    rating_metric not null,
  value     numeric not null,              -- elo: 1500 기준 / handicap: 소수 1자리
  games     int not null default 0,
  provisional boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (club_id, user_id, metric)
);
create table rating_events (               -- 변동 이력 (재계산 원천)
  id        bigserial primary key,
  club_id   uuid not null,
  user_id   uuid not null,
  metric    rating_metric not null,
  match_id  uuid not null references matches on delete cascade,
  before    numeric not null,
  delta     numeric not null,
  after     numeric not null,
  created_at timestamptz not null default now()
);
create index on rating_events (club_id, user_id, metric, created_at);
```

### 5.1 상태 전이
```
draft ─저장→ pending ─상대 확인 / 운영진 입력 / 자동확정 시각 경과→ confirmed
pending ─이의제기→ disputed ─판정(upheld/corrected)→ confirmed
                           └─판정(voided)→ void
confirmed ─운영진 수정(감사로그)→ confirmed (rebuild_ratings 실행)
```
- 트리거 `on_match_confirmed`: `apply_match_rating()` → `award_xp()` → `feed_items` 생성 → 알림

### 5.2 레이팅 공식 (packages/core와 동일, 테스트 벡터 공유)

**족구 Elo**
```
R_team = 팀원 레이팅 평균
E_us   = 1 / (1 + 10^((R_them − R_us)/400))
K      = (선수 games < 10) ? 40 : 24
S      = 1(승) / 0(패)
(옵션) margin_weight = 0.5 + 0.5 × min(1, 세트득실차합 / (points_per_set × sets_to_win))
Δ      = round(K × (S − E_us) × margin_weight, 1)   -- 팀원 각자 자신의 K로 계산
```
테스트 벡터
| 팀A 평균 | 팀B 평균 | 결과 | K | 기대 Δ(A 선수, 가중치 없음) |
|---|---|---|---|---|
| 1500 | 1500 | A 승 | 24 | +12.0 |
| 1600 | 1400 | A 승 | 24 | +5.8 |
| 1400 | 1600 | A 승 | 24 | +18.2 |
| 1500 | 1500 | A 승 | 40 | +20.0 |

**골프 클럽 핸디캡**
```
차이값 d = gross − par   (course_rating/slope가 있으면 (113/slope) × (gross − course_rating))
9홀 2개 → 18홀 1개로 합산
보유 라운드 n:  n<3 → 배치 중
  (WHS 소수 라운드 표를 따름)
  3 → 최저 1개 − 2.0 / 4 → 최저 1개 − 1.0 / 5 → 최저 1개
  6 → 최저 2개 평균 − 1.0 / 7~8 → 최저 2개 / 9~11 → 3개 / 12~14 → 4개
  15~16 → 5개 / 17~18 → 6개 / 19 → 7개 / 20 이상 → 최근 20개 중 최저 8개 평균
핸디캡 = round(평균, 1)   (스크린·필드 별도)
로컬룰(멀리건 등) 적용 라운드는 club_settings.golf_handicap_uses_local_rules=false면 제외
```

---

## 6. 성장 시스템

```sql
create table xp_rules (                    -- 서버 설정값 (PRD 5장 C 표)
  key        text primary key,             -- 'rsvp','attend','match_confirmed','confirm_other','win','personal_best','streak4'
  amount     int not null,
  daily_cap  int
);

create table xp_events (
  id        bigserial primary key,
  club_id   uuid not null references clubs on delete cascade,
  user_id   uuid not null references profiles,
  rule_key  text not null references xp_rules,
  amount    int not null,
  ref_id    uuid,                          -- 일정·경기 id
  created_at timestamptz not null default now(),
  unique (club_id, user_id, rule_key, ref_id)   -- 같은 대상 중복 지급 방지
);

create table level_thresholds (level int primary key, xp_required bigint not null);

create table badges (
  id          uuid primary key default gen_random_uuid(),
  code        text unique not null,        -- 'first_match','attend_10','streak_4w','life_best','win_10_row'
  sport       sport_code,                  -- null이면 공통
  name_key    text not null,               -- i18n 키
  desc_key    text not null,
  icon        text not null,
  rule        jsonb not null               -- 판정 조건 (core/gamification에서 해석)
);
create table user_badges (
  club_id  uuid references clubs on delete cascade,
  user_id  uuid references profiles,
  badge_id uuid references badges,
  earned_at timestamptz not null default now(),
  featured boolean not null default false, -- 대표 배지 3개
  primary key (club_id, user_id, badge_id)
);
create table titles (
  id        uuid primary key default gen_random_uuid(),
  code      text unique not null,
  name_key  text not null,
  unlock    jsonb not null                 -- {level:10} | {badge:'attend_50'}
);

create table feed_items (
  id        uuid primary key default gen_random_uuid(),
  club_id   uuid not null references clubs on delete cascade,
  actor_id  uuid references profiles,
  kind      text not null,                 -- 'level_up','badge','life_best','win_streak','season_champion','storage_upgraded'
  payload   jsonb not null,
  created_at timestamptz not null default now()
);
create table feed_reactions (
  feed_id  uuid references feed_items on delete cascade,
  user_id  uuid references profiles,
  emoji    text not null default '👏',
  primary key (feed_id, user_id)
);
```

---

## 6-1. 댓글 (FR-A19)

```sql
create type comment_target as enum ('event', 'match', 'media', 'feed');

create table comments (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references clubs on delete cascade,
  target_type  comment_target not null,
  target_id    uuid not null,                       -- events / matches / media / feed_items 의 id (RPC에서 같은 클럽인지 검증)
  author_id    uuid not null references profiles,
  body         text not null check (char_length(body) between 1 and 500),
  mentions     uuid[] not null default '{}',        -- 언급된 회원 (RPC가 같은 클럽 활성 회원만 남김)
  status       text not null default 'visible' check (status in ('visible','hidden','deleted')),
  hidden_by    uuid references profiles,
  hidden_reason text,                               -- 운영진만 열람
  edited_at    timestamptz,
  created_at   timestamptz not null default now()
);
create index on comments (target_type, target_id, created_at);
create index on comments (club_id, created_at desc);

create table comment_reports (
  id         uuid primary key default gen_random_uuid(),
  comment_id uuid not null references comments on delete cascade,
  reporter   uuid not null references profiles,
  reason     text not null,
  status     text not null default 'open' check (status in ('open','hidden','dismissed')),
  created_at timestamptz not null default now(),
  unique (comment_id, reporter)
);
```
- 쓰기는 RPC만(`add_comment`, `edit_comment`, `delete_comment`, `hide_comment`, `report_comment`): 대상이 같은 클럽인지, 대상 접근 권한(예: 운영진 전용 앨범 사진)이 있는지, 1인 1분 5개 제한을 검사한다
- 삭제는 소프트 삭제(`status='deleted'`, 본문 비움). 계정 삭제 시 본문은 남기고 작성자를 "탈퇴한 회원"으로 표시
- 대상 행이 지워지면(경기 void, 사진 삭제) 댓글은 목록에서 숨기고 30일 뒤 정리 작업이 삭제
- 일정·경기의 댓글 수는 조회 시 집계(`count(*) filter (where status='visible')`), 필요하면 이후 캐시 열 추가

## 6-2. 굿샷 요구: 명부·임기·핸디 정책·시상·찬조 (v0.7)

```sql
-- (1) 명부 회원 계정 연결 (FR-A21, A22)
create table roster_links (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references clubs on delete cascade,
  placeholder_id uuid not null references profiles,   -- 명부 회원(is_placeholder=true)
  token_hash   text not null unique,
  expires_at   timestamptz not null,
  created_by   uuid not null references profiles,
  claimed_by   uuid references profiles,              -- 로그인한 실제 계정
  claimed_at   timestamptz
);

-- 회원 개인 항목: 운영진과 본인만 (핸디 조건에 사용)
create table member_private (
  club_id      uuid references clubs on delete cascade,
  user_id      uuid references profiles on delete cascade,
  birth_year   smallint check (birth_year between 1900 and 2100),
  gender       text check (gender in ('male','female','other')),
  joined_year  smallint,                                -- 입회 연도
  tags         text[] not null default '{}',            -- '시니어', '신입' 등 클럽 자유 태그
  memo         text,                                    -- 운영진 메모
  updated_by   uuid references profiles,
  updated_at   timestamptz not null default now(),
  primary key (club_id, user_id)
);

-- (2) 운영진 임기·인수인계 (FR-A23, A24)
create table club_terms (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs on delete cascade,
  name        text not null,                            -- '2026년 운영진'
  starts_on   date not null,
  ends_on     date,
  status      text not null default 'active' check (status in ('planned','active','closed')),
  created_at  timestamptz not null default now()
);
create unique index one_active_term on club_terms (club_id) where status = 'active';

create table club_titles (                              -- 직책 목록, 클럽별 운영진 관리 (FR-A23)
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references clubs on delete cascade,
  name         text not null,                           -- '회장', '총무', '경기이사', '고문'
  role         club_role not null default 'admin',      -- 이 직책에 줄 앱 권한 (owner는 회장 직책만)
  is_owner     boolean not null default false,          -- 회장 직책: 클럽당 1개, 보관 불가
  sort_order   int not null default 0,
  archived_at  timestamptz,                             -- 삭제 = 보관. 과거 임기 기록은 유지
  created_at   timestamptz not null default now(),
  check (is_owner = (role = 'owner'))
);
create unique index one_owner_title on club_titles (club_id) where is_owner;
create unique index club_title_name on club_titles (club_id, name) where archived_at is null;

create table term_officers (
  term_id   uuid references club_terms on delete cascade,
  user_id   uuid references profiles,
  title_id  uuid references club_titles,
  title     text not null,                              -- 지정 당시 직책 이름 스냅샷 (이름 변경·보관과 무관하게 유지)
  role      club_role not null,                         -- 수락 시 적용될 앱 권한 (owner는 1명)
  primary key (term_id, user_id)
);

create table handovers (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references clubs on delete cascade,
  from_term_id uuid not null references club_terms,
  to_term_id   uuid not null references club_terms,
  status       text not null default 'draft' check (status in ('draft','pending_accept','completed','cancelled','reverted')),
  checklist    jsonb not null default '{}',             -- 서버가 채운 점검 항목 스냅샷 + 확인 여부
  note         text,                                    -- 인계 메모
  export_path  text,                                    -- 기록 내보내기 파일(스토리지 키)
  initiated_by uuid not null references profiles,
  accepted_by  uuid references profiles,
  completed_at timestamptz,
  revert_until timestamptz,                             -- 완료 후 7일
  created_at   timestamptz not null default now()
);
create unique index one_open_handover on handovers (club_id) where status in ('draft','pending_accept');

-- (3) 핸디 정책 (FR-B16)
create table handicap_policies (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs on delete cascade,
  name        text not null,                            -- '2027 월례회 기본'
  base        text not null check (base in ('club_screen','club_field','fixed','recent_avg')),
  recent_n    int check (recent_n between 1 and 20),    -- base='recent_avg'
  rules       jsonb not null default '[]',              -- [{"id":"r1","label":"60세 이상","when":{"age_gte":60},"adjust":{"op":"add","value":2}}, {"id":"r2","label":"신입","when":{"tag":"신입"},"adjust":{"op":"set","value":20}}]  -- add 값 = 핸디에 더하는 타수(+가 유리)
  combine     text not null default 'sum' check (combine in ('sum','best_one')),  -- best_one: 가산 규칙 중 가장 큰 1개만
  min_value   numeric not null default 0,
  max_value   numeric not null default 36,
  rounding    text not null default 'round' check (rounding in ('round','floor','ceil','one_decimal')),
  age_basis   text not null default 'year_end' check (age_basis in ('year_end','event_date')), -- 나이 계산 기준
  is_default  boolean not null default false,
  updated_by  uuid references profiles,
  updated_at  timestamptz not null default now()
);
create unique index one_default_policy on handicap_policies (club_id) where is_default;
alter table events add constraint events_handicap_policy_fk foreign key (handicap_policy_id) references handicap_policies;

create table member_fixed_handicaps (           -- base='fixed' 또는 규칙 op='set'에서 회원별 고정값
  club_id  uuid references clubs on delete cascade,
  user_id  uuid references profiles,
  value    numeric not null check (value >= 0 and value <= 54 and value = round(value, 1)),  -- 수동 핸디 0~54·소수 1자리 (CLU-174)
  set_by   uuid references profiles,
  set_at   timestamptz not null default now(),
  primary key (club_id, user_id)
);
-- 조편성 list_group_handicaps 우선순위 (CLU-174 / FR-B17):
--   1) handicap_snapshots.final_value (대회 고정, source=snapshot)
--   2) member_fixed_handicaps.value   (운영진 수동, source=fixed)  ← 계산보다 우선
--   3) player_ratings (클럽 핸디캡 스크린/필드, source=handicap_screen|handicap_field)
-- set_member_fixed_handicap: 골프 클럽·운영진만. null이면 행 삭제.

create table handicap_snapshots (               -- 대회 시작 시 고정 (결과 재현성)
  event_id    uuid references events on delete cascade,
  user_id     uuid references profiles,
  policy_id   uuid not null references handicap_policies,
  base_value  numeric,
  applied     jsonb not null default '[]',        -- [{"rule_id":"r1","label":"60세 이상","delta":-2}]
  final_value numeric not null,
  overridden_by uuid references profiles,         -- 운영진 수동 조정 시
  override_reason text,
  created_at  timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- (4) 시상 (FR-H01~H04)
create table award_types (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs on delete cascade,
  name        text not null,                            -- '메달리스트', '네트 1위', '롱기스트'
  sport       sport_code,
  method      text not null check (method in ('rank','stat','manual')),
  criteria    jsonb not null default '{}',              -- {"metric":"gross","rank":1} / {"metric":"net","rank":2} / {"stat":"birdies","order":"desc"}
  prize       text,                                     -- 상품 설명
  prize_amount bigint,
  currency    char(3) not null default 'KRW',
  priority    int not null default 100,                 -- 작을수록 먼저 배정
  group_key   text,                                     -- 상 묶음 ('순위상')
  dedupe      jsonb not null default '{}',              -- {"max_per_event":1,"same_award_cooldown":{"unit":"months","value":6},"group_once_per_event":true,"max_per_year":2}
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table award_grants (
  id            uuid primary key default gen_random_uuid(),
  club_id       uuid not null references clubs on delete cascade,
  award_type_id uuid not null references award_types,
  event_id      uuid references events on delete set null,
  user_id       uuid not null references profiles,
  status        text not null default 'granted' check (status in ('granted','revoked')),
  basis         jsonb not null default '{}',            -- {"rank":2,"value":71,"passed_from":"<user_id>","skip_reasons":[{"user_id":"..","reason":"same_award_cooldown"}]}
  granted_at    timestamptz not null default now(),
  granted_by    uuid not null references profiles,
  override_reason text                                   -- 운영진이 자동 결과를 바꾼 경우 필수
);
create index on award_grants (club_id, user_id, award_type_id, granted_at desc) where status = 'granted';
create unique index one_grant_per_event_award on award_grants (event_id, award_type_id, user_id) where status = 'granted';

-- (5) 찬조 (FR-H05)
create table sponsorships (
  id            uuid primary key default gen_random_uuid(),
  club_id       uuid not null references clubs on delete cascade,
  sponsor_user_id uuid references profiles,              -- 회원 찬조
  sponsor_name  text,                                    -- 외부인 찬조
  kind          text not null check (kind in ('cash','goods')),
  amount        bigint,                                  -- 현금(최소 단위) 또는 물품 환산가(선택)
  currency      char(3) not null default 'KRW',
  item          text,                                    -- 물품명·수량
  received_on   date not null,
  event_id      uuid references events on delete set null,
  award_type_id uuid references award_types on delete set null, -- 상품으로 쓴 경우
  visibility    text not null default 'admins' check (visibility in ('admins','members')),
  note          text,
  recorded_by   uuid not null references profiles,
  created_at    timestamptz not null default now(),
  constraint sponsor_identity check (sponsor_user_id is not null or sponsor_name is not null),
  constraint goods_or_cash check ((kind = 'cash' and amount is not null) or (kind = 'goods' and item is not null))
);

-- (6) 자주 쓰는 조편성 조건 (FR-B17)
create table saved_group_constraints (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs on delete cascade,
  label       text not null,                            -- '부부 함께', '회장·총무 분리'
  constraint_def jsonb not null,                        -- {"type":"same"|"diff"|"fixed_group"|"captain","members":[...],"group_no":1}
  active      boolean not null default true,
  created_by  uuid references profiles,
  created_at  timestamptz not null default now()
);
```

- **명부 회원 생성**: Edge Function `roster-add`가 service role로 auth 사용자(로그인 수단 없음)를 만들고 `profiles.is_placeholder=true`, `club_members`에 추가. 그래서 출석·경기·시상·찬조 등 모든 테이블이 기존 `user_id` 구조 그대로 동작한다
- **기록 영구 보존 (FR-A25)**: 인수인계·임기·직책·설정 변경 RPC는 기록 테이블(경기·출석·핸디 스냅샷·시상·찬조·회비·사진·회칙 이력)을 수정·삭제하지 않는다. 조회 권한은 RLS가 `auth.uid()`의 **현재** 멤버십 역할로 판단하므로 인수 즉시 새 운영진이 지난 기록 전체를 보고, 이전 운영진은 일반 회원 범위로 바뀐다. 임기별 필터는 `club_terms.starts_on~ends_on` 기간으로 건다(기록 행에 term_id를 따로 두지 않음)
- `create_club`은 회장(owner)·총무(admin)·경기이사(admin) 기본 직책과 첫 임기를 만든다
- **계정 연결(병합)**: `claim_roster_member(token)` — 로그인한 실제 계정이 이미 같은 클럽 회원이 아니면, 트랜잭션 안에서 명부 회원 id를 참조하는 **모든 테이블**의 `user_id`를 실제 계정으로 바꾸고(중복 키는 합침), `merged_into` 기록, 자리 계정은 비활성. 참조 테이블 목록은 마이그레이션의 `merge_member_references()` 함수 한 곳에서 관리하고 pgTAP이 "user_id 열을 가진 모든 테이블이 목록에 있는지" 검사한다
- **경기 확정**: 참가자 중 명부 회원이 있으면 상대 확인 대신 운영진 확인으로 확정(`submit_*`에서 운영진 입력 = 즉시 확정 규칙과 동일)
- **인수 수락(`accept_handover`)**: 트랜잭션으로 ① to_term 운영진의 `club_members.role` 적용(회장 owner) ② from_term 운영진 중 to_term에 없는 사람은 member로 ③ `club_settings.payer_user_id` 이관 안내 플래그 ④ from_term `closed`, to_term `active` ⑤ 감사 로그
- **핸디 계산**: 순수 함수 `packages/core/handicap/policy.ts`(기준값 + 규칙 + combine + 상·하한 + 반올림, 나이는 age_basis로 계산). DB에는 스냅샷 결과만 저장
- **시상 배정**: 순수 함수 `packages/core/awards/assign.ts` — 입력(대회 순위·통계, 시상 항목, 최근 수상 이력, 수동 지정) → 출력(배정 + 건너뛴 사유). 우선순위 순으로 배정하고 중복 방지 규칙에 걸리면 다음 후보로 승계

## 6-2a. 골프장·코스 기초데이터 (v0.9, FR-B28·B29)
모든 클럽이 같이 쓰는 공용 데이터다(클럽 소속 아님). 쓰기는 RPC·운영팀(service role)만.

```sql
create table golf_venues (
  id            uuid primary key default gen_random_uuid(),
  source        text not null check (source in ('mcst','mois','user')),  -- 문체부 현황 / 행안부 인허가 / 클럽 추가
  source_key    text,                       -- 원본 식별(인허가 관리번호 등). (source, source_key) 고유
  kind          text not null check (kind in ('field','screen')),
  name          text not null check (char_length(name) between 1 and 60),
  name_norm     text not null,              -- 소문자·공백·'CC/GC/컨트리클럽' 등 접미어 정리 → 검색용 (pg_trgm 인덱스)
  sido          text, sigungu text, address text,
  region_code   text,                       -- 시군구 코드 (FR-A16 지역과 같은 체계, 가까운 순 정렬)
  holes_total   int check (holes_total between 1 and 99),
  ownership     text,                       -- 회원제·대중제 등 원문
  status        text not null default 'open' check (status in ('open','closed')),
  map_url       text check (map_url ~* '^https?://'),  -- 카카오 지도 링크(검색 결과 자체는 저장 안 함)
  verified      boolean not null default false, -- 공공데이터는 true, user는 운영팀 확인 후 true
  created_by    uuid references profiles,   -- user 출처만
  updated_at    timestamptz not null default now(),
  unique (source, source_key)
);
create index golf_venues_name_trgm on golf_venues using gin (name_norm extensions.gin_trgm_ops);

create table golf_venue_courses (
  id         uuid primary key default gen_random_uuid(),
  venue_id   uuid not null references golf_venues on delete cascade,
  name       text not null check (char_length(name) between 1 and 20),  -- '레이크', '전체 18홀'
  holes      int not null check (holes in (9,18)),
  par        int not null check (par between 27 and 80),
  hole_pars  int[],                     -- 선택 (T-048a / FR-B10). null=파 미상(코스 이름만). 있으면 길이=holes, 원소∈{3,4,5,6}, sum=par
  hole_handicaps int[],                 -- 선택. 홀 핸디캡(SI) 순서. 길이=holes, 원소 1~18. UI 비표시(참고값)
  hole_source text,                     -- 홀 파 출처(예: golfpass:2026-12-15)
  hole_confidence text check (hole_confidence is null or hole_confidence in ('official','cross_checked','single_source')),
  -- verified=true 는 official|cross_checked 만. single_source·null hole_pars 는 확인 전.
  sort       int not null default 0,
  status     text not null default 'active' check (status in ('active','archived')),  -- 삭제 대신 보관
  verified   boolean not null default false,
  created_by uuid references profiles,
  created_at timestamptz not null default now(),
  unique (venue_id, name)
);
-- SCR-438b: 코스 등록·수정 제안에 "홀별 파 입력" 펼침(기본 4, 3·4·5·6). add_golf_courses·suggest_golf_course_change payload에 hole_pars 선택.
-- 마스터 직접 수정은 service_role/플랫폼만. 클럽 운영진은 club_course_overrides만 (CLU-177).

create table club_course_overrides (
  id             uuid primary key default gen_random_uuid(),
  club_id        uuid not null references clubs on delete cascade,
  course_id      uuid not null references golf_venue_courses on delete cascade,
  hole_pars      int[] not null,          -- golf_hole_pars_ok(코스 holes·par)
  hole_handicaps int[],
  updated_by     uuid not null references profiles,
  updated_at     timestamptz not null default now(),
  unique (club_id, course_id)
);
-- RLS: 같은 클럽 회원 select. 쓰기는 upsert_club_course_override(운영진)만.

create table golf_course_hole_history (
  id         bigserial primary key,
  course_id  uuid not null references golf_venue_courses on delete cascade,
  club_id    uuid references clubs on delete cascade,  -- null=마스터
  before     jsonb not null,
  after      jsonb not null,
  changed_by uuid references profiles,
  changed_at timestamptz not null default now()
);
-- RLS: is_platform_admin() select. 쓰기는 RPC·service_role.

create table golf_course_suggestions (
  id          uuid primary key default gen_random_uuid(),
  venue_id    uuid not null references golf_venues on delete cascade,
  kind        text not null check (kind in ('add_course','rename','par','hole_pars','archive','venue_info','close_venue')),
  payload     jsonb not null,
  status      text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_by  uuid not null references profiles,
  reviewed_at timestamptz,
  created_at  timestamptz not null default now()
);

-- 연결
alter table club_places add column golf_venue_id uuid references golf_venues on delete set null;
-- club_places.course_labels는 골프장 연결 시 그 골프장 코스 이름(active)으로 채운다(사용자 수정 가능)
alter table golf_rounds
  add column venue_id        uuid references golf_venues on delete set null,
  add column front_course_id uuid references golf_venue_courses on delete set null,
  add column back_course_id  uuid references golf_venue_courses on delete set null,
  add column hole_pars       int[];  -- 저장 시점 스냅샷(override 반영). 이후 마스터·override 변경과 무관
-- course_name·holes·par·hole_pars는 복사본으로 남긴다(기록 보존). 예: '솔빛레이크CC · 레이크/밸리'
```
- RLS: 세 테이블 모두 `authenticated` select 허용(제안은 본인 것만), insert·update는 grant 없음 → RPC(security definer)만.
- 가져오기: `scripts/golf-venues/import-mcst.ts`가 문체부 CSV를 정리해 service role로 upsert(멱등, `source_key`). CSV 원본은 저장소에 넣지 않고 내려받는 주소와 기준일만 README에 적는다. 행안부 API 동기화(폐업 반영)는 P1 Edge cron.
- 홀 마스터 시드: 마이그레이션 또는 `scripts/golf-venues/seed-hole-master.ts`가 `golf_name_norm`으로 골프장을 찾아 코스 hole_pars를 넣는다. 없으면 건너뛰고 로그.

## 6-3. 배드민턴 게임판 (v0.8, FR-I01~I12)

```sql
alter type sport_code add value 'badminton';

-- 클럽 설정: 경기 방식 기본값 목록·급수 단계·게임판 규칙 기본값
alter table club_settings
  add column bm_formats jsonb not null default
    '[{"id":"25x1","label":"25점 1게임","points":25,"games_to_win":1,"deuce_cap":30},
      {"id":"21x3","label":"21점 3게임","points":21,"games_to_win":2,"deuce_cap":30}]',
  add column bm_grades text[] not null default '{S,A,B,C,D,초심,입문}',
  add column bm_rules jsonb not null default
    '{"queue_modes":["solo","pair","four"],"max_grade_gap":1,"max_consecutive":2,
      "call_timeout_min":3,"game_overtime_min":25,"auto_close_hours":2,"require_score":false}';

-- 회원 급수(클럽별). 성별은 member_private.gender 사용
create table member_grades (
  club_id   uuid references clubs on delete cascade,
  user_id   uuid references profiles on delete cascade,
  grade     text not null,                 -- club_settings.bm_grades 중 하나 (서버 검증)
  region_note text,                        -- '화성 C' 등 지역 급수 메모
  updated_by uuid references profiles,
  updated_at timestamptz not null default now(),
  primary key (club_id, user_id)
);

create table play_sessions (               -- 게임판 = 일정 1개당 0..1
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs on delete cascade,
  event_id    uuid unique references events on delete set null,
  status      text not null default 'open' check (status in ('open','closed')),
  courts      jsonb not null,              -- [{"no":1,"label":"1번","blocked":false}]
  default_format jsonb not null,           -- 열 때 고른 bm_formats 항목 스냅샷
  rules       jsonb not null,              -- 열 때 bm_rules 스냅샷(+수정)
  display_token text unique,               -- 큰 화면 보기 전용 토큰(닫히면 null)
  kiosk_enabled boolean not null default false,
  state_version bigint not null default 0, -- Edge 매칭 경합용(apply_session_dispatch)
  opened_by   uuid not null references profiles,
  opened_at   timestamptz not null default now(),
  auto_close_at timestamptz,
  closed_at   timestamptz,
  locked_at   timestamptz                  -- 잠금 = 닫힘 시각. 이후 운영진만 수정
);

create table session_players (             -- 체크인 상태
  session_id  uuid references play_sessions on delete cascade,
  user_id     uuid references profiles,
  state       text not null check (state in ('in','resting','out')),
  checked_in_at  timestamptz not null default now(),
  checked_out_at timestamptz,
  checked_in_by uuid references profiles,  -- 대리 체크인
  games_played int not null default 0,     -- 서버 갱신
  consecutive_games int not null default 0, -- 쉬기/체크아웃 시 0 (FR-I06 연속 제한)
  primary key (session_id, user_id)
);

create table session_queue (               -- 줄: 혼자/짝은 매칭 전 항목, 4명은 바로 게임 후보
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references play_sessions on delete cascade,
  mode        text not null check (mode in ('solo','pair','four')),
  user_ids    uuid[] not null,             -- solo 1, pair 2, four 4
  game_type   text not null default 'any' check (game_type in ('any','md','wd','xd')),
  created_by  uuid not null references profiles,
  created_at  timestamptz not null default now(),
  matched_game_id uuid                     -- 매칭되면 채움
);

create table session_games (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references play_sessions on delete cascade,
  seq         int not null,                -- 코트 대기 순서
  status      text not null check (status in ('queued','called','playing','finished','void')),
  court_no    int,
  team1       uuid[] not null check (cardinality(team1) = 2),
  team2       uuid[] not null check (cardinality(team2) = 2),
  format      jsonb not null,              -- 기본값 또는 코트 인 때 바꾼 값
  scores      jsonb not null default '[]', -- [{"t1":25,"t2":21}, …]
  winner      smallint check (winner in (1,2)),
  source      text not null check (source in ('auto','pair','four','manual')),
  called_at   timestamptz, started_at timestamptz, finished_at timestamptz,
  recall_notified_at timestamptz,          -- FR-I07: call_timeout 후 bm.recall 1회. 한 번 더 초과 시 void
  overtime_notified_at timestamptz,        -- FR-I08: game_overtime 후 bm.overtime 1회
  pending_format jsonb,                    -- 첫 점수 후 방식 변경 대기(상대 1명 확인, FR-I09)
  pending_format_by uuid references profiles,
  updated_by  uuid references profiles,
  updated_at  timestamptz not null default now()
);
create unique index one_game_per_court on session_games (session_id, court_no)
  where status in ('called','playing');

create table session_game_edits (          -- 점수·방식 변경 이력 (FR-I09)
  id bigserial primary key,
  game_id uuid not null references session_games on delete cascade,
  edited_by uuid not null references profiles,
  before jsonb not null, after jsonb not null,
  reason text,                             -- 잠금 후 운영진 수정은 필수
  created_at timestamptz not null default now()
);
```

- **쓰기는 RPC 전용**(모든 테이블). 회원 읽기: 같은 클럽 회원은 열린 게임판 전체 조회. 큰 화면은 Edge `session-display`가 `display_token`으로 읽기 전용 스냅샷 제공(이름은 표시 이름만)
- RPC: `open_session`, `close_session`, `check_in(session, user?)`(대리는 운영진·키오스크), `check_out`, `set_resting`, `enqueue(mode, user_ids, game_type)`, `leave_queue`, `court_start(game, format?)`, `update_score(game, scores, format?)`, `confirm_format_change(game)`, `court_finish(game, scores)`, `clear_court`(운영진·키오스크·다음 순서), `admin_reorder`, `admin_swap_player`, `admin_block_court`, `admin_revert`, `edit_locked_game(reason)`
- **매칭은 core 한 곳, 배정·잠금은 DB 한 곳** (AGENTS 2-3: 매칭 공식을 SQL에 다시 쓰지 않는다)
  - Edge `session-dispatch`: 게임판 상태(큐·선수·이력·규칙·`state_version`)를 읽어 core `badminton/matchmaking.ts`(시드 고정)로 게임 후보를 만들고 → RPC `apply_session_dispatch(session_id, games jsonb, state_version)`를 호출한다
  - `apply_session_dispatch`(service role 전용, advisory lock): `state_version`이 달라졌거나 선수가 이미 다른 게임에 있으면 그 후보는 버린다(경합 안전) → 게임 생성 → 빈 코트 배정 → 호출 알림(`bm.called`). 코트 배정·시간 초과 처리는 SQL이 한다(계산 공식이 아니라 상태 전이)
  - `process_session_timeouts`: 호출 n분→`bm.recall` → 한 번 더 n분→void; playing 초과→`bm.overtime` 1회. 점수·방식 수정 RPC는 편집자 제외 `bm.edited`(3분 묶음)
  - 트리거: 앱이 enqueue·court_finish·clear_court·check_out 성공 후 `session-dispatch` 호출(실패해도 쓰기 RPC는 이미 성공 — 흐름 비차단), pg_cron 30초 `tick_play_sessions`가 시간 초과 처리 후 대기 큐가 남은 세션만 `net.http_post`로 `session-dispatch` 호출(Vault URL·bearer, push-dispatch와 같은 방식)
- Realtime: private 채널 `session:{id}:board`(클럽 회원 select·insert) + `play_sessions`/`session_players`/`session_queue`/`session_games` postgres_changes
- 수정 권한: 게임판 open && 요청자가 그 게임 참여자 && session_players.state <> 'out' → 허용. 아니면 운영진만, 잠금 후엔 reason 필수. 첫 점수 후 방식 변경은 `pending_format` + 상대 1명 `confirm_format_change`
- 실력 점수: `close_session` 때 잠금·토큰 만료. finished 게임 Elo 일괄(`bm_doubles`)은 T-137
- 병합 대상: 사용자 참조 열 모두 `merge_member_reference_targets()`에, `user_ids`/`team1`/`team2` 배열은 `merge_member_array_targets()` + `_bm_uuid_array_replace` (TC-DB-BM-09)

## 7. 규칙(룰북)

```sql
create table rule_sources (               -- 공식 규칙 출처·버전
  id            uuid primary key default gen_random_uuid(),
  sport         sport_code not null,
  publisher     text not null,             -- 'R&A·USGA', '대한민국족구협회'
  edition       text not null,             -- '2023', '2028', '2021-02-06 개정'
  effective_from date not null,
  effective_to  date,
  official_url  text not null,
  locale        text not null default 'ko'
);

create table rule_articles (              -- 공식 규칙 요약 (원문 전체 수록 금지)
  id          uuid primary key default gen_random_uuid(),
  source_id   uuid not null references rule_sources on delete cascade,
  ref_code    text not null,               -- 'Rule 18.2', '제12조'
  title       text not null,
  summary     text not null,               -- 직접 작성한 요약
  situation_tags text[] not null default '{}',
  official_url text,
  search_tsv  tsvector generated always as (to_tsvector('simple', title || ' ' || summary)) stored,
  chosung     text                         -- 초성 (트리거로 생성)
);
create index on rule_articles using gin (search_tsv);
create index on rule_articles using gin (title gin_trgm_ops);

create table rule_synonyms (               -- '오비'→'OB', '해저드'→'페널티 구역'
  term       text primary key,
  canonical  text not null,
  sport      sport_code
);

create table local_rule_templates (
  id        uuid primary key default gen_random_uuid(),
  sport     sport_code not null,
  code      text unique not null,          -- 'mulligan','concede_distance','double_par_cap','jokgu_deuce_cap'
  title_key text not null,
  value_schema jsonb not null,             -- {type:'int',min:0,max:3}
  affects_scoring boolean not null default false
);

create table local_rules (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references clubs on delete cascade,
  template_id  uuid references local_rule_templates,
  title        text not null,
  body         text not null,
  value        jsonb,                      -- 템플릿 값 (예: {"count":1})
  scope        text[] not null default '{all}',  -- all|screen|field|tournament|regular
  related_article_id uuid references rule_articles,
  is_active    boolean not null default true,
  version      int not null default 1,
  updated_by   uuid references profiles,
  updated_at   timestamptz not null default now(),
  search_tsv   tsvector generated always as (to_tsvector('simple', title || ' ' || body)) stored,
  chosung      text
);
create table local_rule_history (           -- FR-D05
  id         bigserial primary key,
  rule_id    uuid not null references local_rules on delete cascade,
  version    int not null,
  snapshot   jsonb not null,
  changed_by uuid not null references profiles,
  changed_at timestamptz not null default now()
);
create table local_rule_acks (
  club_id  uuid references clubs on delete cascade,
  user_id  uuid references profiles,
  acked_version_at timestamptz not null,   -- 마지막으로 확인한 변경 시각
  primary key (club_id, user_id)
);
```

- RPC `search_rules(p_club uuid, p_query text, p_sport sport_code)`: 동의어 정규화 → 초성 질의면 `chosung like` / 아니면 `search_tsv @@` + `similarity(title, q) > 0.2` → 로컬 규칙 먼저, 공식 규칙 다음, 각 결과에 `source: 'local'|'official'` 반환

---

## 8. 회칙

```sql
create table bylaw_versions (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs on delete cascade,
  version_no  int not null,
  status      text not null check (status in ('draft','proposed','active','superseded','rejected')),
  reason      text,                        -- 개정 사유
  effective_at timestamptz,
  created_by  uuid not null references profiles,
  created_at  timestamptz not null default now(),
  unique (club_id, version_no)
);
create unique index one_active_bylaw on bylaw_versions (club_id) where status = 'active';

create table bylaw_articles (
  id          uuid primary key default gen_random_uuid(),
  version_id  uuid not null references bylaw_versions on delete cascade,
  chapter     text,                        -- '제2장 회원'
  ord         int not null,
  number      text not null,               -- '제5조'
  title       text not null,
  body        text not null,
  linked_setting text,                     -- FR-F08: 'dues.monthly_amount' 등
  search_tsv  tsvector generated always as (to_tsvector('simple', title || ' ' || body)) stored
);

create table bylaw_votes (                  -- FR-F05
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references clubs on delete cascade,
  proposal_version_id uuid not null references bylaw_versions,
  opens_at     timestamptz not null default now(),
  closes_at    timestamptz not null,
  pass_ratio   numeric not null default 0.5,   -- 찬성 비율 기준
  quorum_ratio numeric not null default 0.0,   -- 최소 투표율
  status       vote_status not null default 'open',
  result       jsonb
);
create table bylaw_ballots (
  vote_id  uuid references bylaw_votes on delete cascade,
  user_id  uuid references profiles,
  choice   text not null check (choice in ('yes','no')),
  cast_at  timestamptz not null default now(),
  primary key (vote_id, user_id)
);
create table bylaw_consents (               -- FR-F04, F06
  club_id    uuid references clubs on delete cascade,
  user_id    uuid references profiles,
  version_id uuid references bylaw_versions,
  consented_at timestamptz not null default now(),
  primary key (club_id, user_id, version_id)
);
```

- 템플릿(FR-F02)은 `supabase/seed/bylaw_templates.json`으로 제공
- 붙여넣기 자동 분리는 `packages/core/bylaws/parse.ts` (`제n조(제목)` 패턴, 장 패턴 인식)

---

## 9. 클럽 홈

```sql
create table home_layouts (                 -- FR-E01~E04
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs on delete cascade,
  status      text not null check (status in ('draft','published','archived')),
  blocks      jsonb not null,                -- [{key:'next_event',enabled:true,ord:1,config:{}} ...]
  template    text,                          -- 'event_first'|'ranking_first'|'community_first'
  published_by uuid references profiles,
  published_at timestamptz,
  created_at  timestamptz not null default now()
);
create unique index one_published_layout on home_layouts (club_id) where status = 'published';
```
- 되돌리기: 직전 `archived` 1건을 `published`로 교체

---

## 10. 미디어·스토리지·과금

```sql
create table albums (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references clubs on delete cascade,
  event_id   uuid references events on delete set null,
  title      text not null,
  cover_media_id uuid,
  visibility text not null default 'members' check (visibility in ('members','admins')),
  created_by uuid not null references profiles,
  created_at timestamptz not null default now()
);

create table media (
  id           uuid primary key default gen_random_uuid(),
  club_id      uuid not null references clubs on delete cascade,
  album_id     uuid references albums on delete set null,
  uploader_id  uuid not null references profiles,
  kind         media_kind not null,
  status       media_status not null default 'reserved',
  provider     text not null default 'r2',   -- 'r2'|'supabase'|'gdrive'|'onedrive'
  key_prefix   text not null,                 -- clubs/{club}/albums/{album}/{id}/
  variants     jsonb not null,                -- {"orig":{"bytes":..},"lg":{...},"th":{...}}
  total_bytes  bigint not null default 0,
  sha256       text not null,
  width int, height int, duration_ms int,
  reservation_id uuid,
  created_at   timestamptz not null default now(),
  deleted_at   timestamptz                    -- 30일 휴지통
);
create unique index media_dedupe on media (club_id, sha256) where status in ('reserved','ready');
create index on media (album_id, created_at desc) where status = 'ready';

create table storage_usage (                  -- 서버만 갱신
  club_id        uuid primary key references clubs on delete cascade,
  used_bytes     bigint not null default 0,
  reserved_bytes bigint not null default 0,
  quota_bytes    bigint not null,              -- 플랜 + 애드온 합계
  file_count     int not null default 0,
  last_alert_pct int not null default 0,       -- 80|95|100 중복 알림 방지
  reconciled_at  timestamptz,
  constraint within_quota check (used_bytes + reserved_bytes <= quota_bytes + 52428800) -- 50MB 오차 허용
);

create table upload_reservations (
  id          uuid primary key default gen_random_uuid(),
  club_id     uuid not null references clubs on delete cascade,
  user_id     uuid not null references profiles,
  bytes       bigint not null,
  expires_at  timestamptz not null,
  completed_at timestamptz
);

create table user_upload_daily (               -- FR-G17
  club_id  uuid, user_id uuid, day date,
  bytes    bigint not null default 0,
  files    int not null default 0,
  primary key (club_id, user_id, day)
);

create table plans (                           -- 가격·한도는 데이터로 관리
  code            text primary key,            -- 'free','plus','pro','addon_50g'
  kind            text not null check (kind in ('base','addon')),
  quota_bytes     bigint not null,
  max_video_sec   int not null,
  max_video_bytes bigint not null,
  original_quality boolean not null,
  price_minor     bigint not null,
  currency        char(3) not null default 'KRW',
  store_product_ids jsonb not null default '{}',  -- {"ios":"...","android":"...","rc_entitlement":"plus"}
  active          boolean not null default true
);

create table club_subscriptions (
  club_id      uuid primary key references clubs on delete cascade,
  plan_code    text not null references plans default 'free',
  addons       jsonb not null default '[]',       -- [{"code":"addon_50g","qty":2}]
  payer_user_id uuid references profiles,
  provider     text not null default 'revenuecat',
  status       text not null default 'active' check (status in ('active','grace','expired','cancelled')),
  current_period_end timestamptz,
  grace_until  timestamptz,
  updated_at   timestamptz not null default now()
);
create table billing_events (                    -- 웹훅 원본 보관 (멱등 처리)
  id           text primary key,                 -- RevenueCat event id
  club_id      uuid,
  payload      jsonb not null,
  received_at  timestamptz not null default now(),
  processed_at timestamptz
);

create table media_reports (                     -- FR-G07
  id        uuid primary key default gen_random_uuid(),
  media_id  uuid not null references media on delete cascade,
  reporter  uuid not null references profiles,
  reason    text not null,
  status    text not null default 'open' check (status in ('open','hidden','dismissed','removed')),
  created_at timestamptz not null default now()
);
```

---

## 11. 알림·운영

```sql
create table push_tokens (
  token      text primary key,                 -- Expo 토큰 또는 웹 푸시 endpoint
  user_id    uuid not null references profiles on delete cascade,
  platform   text not null check (platform in ('ios','android','web')),
  web_keys   jsonb,                            -- 웹 푸시 구독 키 {p256dh, auth} (platform='web'일 때 필수)
  user_agent text,                             -- 기기 구분 표시용
  updated_at timestamptz not null default now(),
  constraint web_keys_required check (platform <> 'web' or web_keys is not null)
);
create table notification_prefs (
  user_id     uuid primary key references profiles on delete cascade,
  disabled_keys text[] not null default '{}',     -- 02_IA 6장 키
  quiet_start int not null default 22,
  quiet_end   int not null default 8
);
create table notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles on delete cascade,
  club_id     uuid references clubs on delete cascade,
  key         text not null,                       -- 'match.confirm_request' 등
  group_key   text,                                -- 묶음 발송
  title_key   text not null, body_key text not null, params jsonb not null default '{}',
  deeplink    text not null,
  scheduled_at timestamptz not null default now(),
  sent_at     timestamptz,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index on notifications (scheduled_at) where sent_at is null;

create table audit_logs (
  id        bigserial primary key,
  club_id   uuid,
  actor_id  uuid,
  action    text not null,                         -- 'match.edit','role.change','bylaw.amend','billing.status'
  target    text not null,
  before    jsonb, after jsonb,
  created_at timestamptz not null default now()
);

create table analytics_events (
  id bigserial primary key, user_id uuid, club_id uuid,
  name text not null, props jsonb, created_at timestamptz not null default now()
);
```

---

## 12. RLS 정책 패턴

모든 테이블: `alter table <t> enable row level security;`

| 패턴 | 적용 테이블 | 정책 |
|---|---|---|
| **P1 클럽 회원 읽기** | clubs, events, event_rsvps, attendance, notices, matches 및 하위, player_ratings, rating_events, seasons, feed_items, local_rules, bylaw_*, home_layouts(published), albums, media(ready) | `select using (is_club_member(club_id))` |
| **P2 운영진 쓰기** | events, notices, dues_*, local_rules, bylaw_versions/articles, home_layouts, club_settings, invites | `insert/update/delete with check (is_club_admin(club_id))` |
| **P3 본인 행** | event_rsvps, notice_reads, match_confirmations, bylaw_ballots, bylaw_consents, local_rule_acks, feed_reactions, push_tokens, notification_prefs | `using (user_id = auth.uid())` + 클럽 회원 조건 |
| **P4 편짜기** | team_sheets, team_slots | `insert/update using (can_make_teams(event_id))` |
| **P5 경기 입력** | matches(insert), match_participants, jokgu_sets, golf_scores | insert: 클럽 회원이고 본인이 참가자이거나 운영진 / update: `status='pending'`이고 입력자 본인 또는 운영진. `confirmed` 이후 수정은 운영진 RPC만 |
| **P6 서버 전용** | player_ratings(쓰기), rating_events, xp_events, storage_usage, upload_reservations, club_subscriptions, billing_events, audit_logs, notifications(insert) | 클라이언트 쓰기 정책 없음 (service role·security definer만) |
| **P7 운영진 읽기** | dues_payments(타인), no_shows, media_reports, storage_usage, local_rule_acks(집계) | `select using (is_club_admin(club_id) or user_id = auth.uid())` |
| **P9 클럽 회원 상태** | club_members | 읽기: 같은 클럽 회원은 `status='active'` 행의 공개 열만(`removed_reason`은 운영진만 → 뷰 `club_members_public`로 노출), 본인 행은 항상. 쓰기: 본인 `display_name`(require_real_name이어도 가능), 나머지는 RPC(`leave_club`, `remove_member`, `approve_member`) |
| **P11 명부·개인 항목** | roster_links, member_private, member_fixed_handicaps | 운영진 읽기·쓰기, member_private·member_fixed_handicaps는 본인 읽기 허용. roster_links는 운영진만 |
| **P12 임기·인수인계** | club_terms, term_officers, club_titles, handovers | 회원 읽기(club_terms, term_officers = 역대 운영진, club_titles), handovers는 **현재** 운영진만(지난 인수인계 전부 포함, 이전 운영진은 인수 후 읽기 불가). 쓰기는 RPC 전용(`start_handover`, `accept_handover`, `upsert_club_title` 등) |
| **P13 핸디·시상·찬조** | handicap_policies, handicap_snapshots, award_types, award_grants, sponsorships, saved_group_constraints | 회원 읽기(sponsorships는 `visibility='members'` 행 + 본인 찬조만, handicap_snapshots는 본인 행 + 운영진 전체), 쓰기는 운영진(award_grants는 RPC `confirm_awards` 전용) |
| **P14 배드민턴 게임판** | play_sessions, session_players, session_queue, session_games, session_game_edits | 클럽 회원 읽기(`is_club_member`). 쓰기는 RPC 전용(테이블 grant는 SELECT만) |
| **P10 댓글** | comments, comment_reports | 읽기: 클럽 회원(`status='visible'` 행 + 본인 행, 운영진은 전체). `hidden_reason`은 운영진만(뷰 `comments_public`으로 노출). 쓰기 정책 없음 → RPC 전용. comment_reports 읽기: 운영진 + 본인 |
| **P8 공식 데이터** | rule_sources, rule_articles, rule_synonyms, local_rule_templates, badges, titles, plans, xp_rules, level_thresholds | `select using (true)` (로그인 사용자), 쓰기 없음 |

예시
```sql
alter table matches enable row level security;
create policy matches_read on matches for select using (is_club_member(club_id));
create policy matches_insert on matches for insert with check (
  is_club_member(club_id) and entered_by = auth.uid()
);
create policy matches_update_pending on matches for update using (
  status = 'pending' and (entered_by = auth.uid() or is_club_admin(club_id))
) with check (status in ('pending','void'));
```

> **pgTAP 필수 테스트**: 각 패턴마다 ① 다른 클럽 회원이 읽지 못함 ② 일반 회원이 운영진 쓰기 불가 ③ 편짜기 정책 3종 × 역할 3종 매트릭스 ④ 서버 전용 테이블 클라이언트 쓰기 거부

---

## 13. 시드 데이터 (supabase/seed)
| 파일 | 내용 |
|---|---|
| `rule_sources.sql` | 골프: R&A·USGA 2023판(시행 2023-01-01 ~ 2027-12-31), 2028판 자리(시행 2028-01-01) / 족구: 대한민국족구협회 최신 개정판 |
| `rule_articles_golf.sql` · `_jokgu.sql` | 상황별 요약 30~50개씩 (직접 작성, 원문 링크) |
| `rule_synonyms.sql` | 오비/OB, 해저드/페널티 구역, 양파/더블파, 컨시드/OK, 멀리건 등 |
| `local_rule_templates.sql` | PRD FR-D04 목록 |
| `bylaw_templates.json` | 생활체육 동호회 표준 회칙 (총칙·회원·임원·회의·재정·징계·부칙) |
| `badges.sql`, `titles.sql`, `xp_rules.sql`, `level_thresholds.sql` | 성장 시스템 기본값 |
| `plans.sql` | Free / Plus / Pro / addon_50g (03_ARCHITECTURE 4.3) |
| `pilot_clubs.sql` (staging 전용) | 위시티 자이 굿샷(골프), 위시티 족구 동호회 — Owner·회칙·로컬규칙 초안은 플레이스홀더/주입 변수(실값은 git 금지). 적용·롤백: `docs/deploy/pilot-staging-seed.md`. 대량 가상 회원은 로컬 `demo.sql` 쪽(화면 데모) |
