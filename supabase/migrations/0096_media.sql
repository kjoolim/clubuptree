-- T-070: 미디어·스토리지 스키마 (04_DATA_MODEL §10, 03 §4)
-- albums, media, upload_reservations, user_upload_daily, plans(+시드), media_reports
-- storage_usage 는 0002에서 이미 생성·P7 운영진 SELECT. 이 마이그레이션에서 수정하지 않음.
-- migration 0096 (main 0095+1)

-- ══════════════════════════════════════════════════════════════
-- 1. plans (P8 공식 데이터) + 시드
-- ══════════════════════════════════════════════════════════════

create table public.plans (
  code text primary key,
  kind text not null check (kind in ('base', 'addon')),
  quota_bytes bigint not null check (quota_bytes >= 0),
  max_video_sec int not null check (max_video_sec >= 0),
  max_video_bytes bigint not null check (max_video_bytes >= 0),
  original_quality boolean not null,
  price_minor bigint not null check (price_minor >= 0),
  currency char(3) not null default 'KRW',
  store_product_ids jsonb not null default '{}'::jsonb,
  active boolean not null default true
);
comment on table public.plans is '용량 플랜·애드온 (FR-G14, 03 §4.3). 가격·한도는 데이터로 관리';

alter table public.plans enable row level security;

create policy plans_select on public.plans
  for select to authenticated
  using (true);

revoke all on table public.plans from public, anon, authenticated;
grant select on table public.plans to authenticated, service_role;

-- core DEFAULT_PLANS 와 동일 (5/50/200GB, addon +50GB)
insert into public.plans (
  code, kind, quota_bytes, max_video_sec, max_video_bytes,
  original_quality, price_minor, currency, store_product_ids, active
) values
  (
    'free', 'base', 5368709120, 60, 209715200,
    false, 0, 'KRW', '{}'::jsonb, true
  ),
  (
    'plus', 'base', 53687091200, 180, 524288000,
    true, 2900, 'KRW',
    '{"ios":"clubuptree.plus.monthly","android":"clubuptree.plus.monthly","rc_entitlement":"plus"}'::jsonb,
    true
  ),
  (
    'pro', 'base', 214748364800, 600, 1073741824,
    true, 7900, 'KRW',
    '{"ios":"clubuptree.pro.monthly","android":"clubuptree.pro.monthly","rc_entitlement":"pro"}'::jsonb,
    true
  ),
  (
    'addon_50g', 'addon', 53687091200, 0, 0,
    false, 1900, 'KRW',
    '{"ios":"clubuptree.addon50g","android":"clubuptree.addon50g","rc_entitlement":"addon_50g"}'::jsonb,
    true
  );

-- ══════════════════════════════════════════════════════════════
-- 2. albums
-- ══════════════════════════════════════════════════════════════

create table public.albums (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  event_id uuid references public.events on delete set null,
  title text not null check (char_length(title) between 1 and 80),
  cover_media_id uuid,
  visibility text not null default 'members'
    check (visibility in ('members', 'admins')),
  created_by uuid not null references public.profiles,
  created_at timestamptz not null default now()
);
comment on table public.albums is '클럽 앨범 (FR-G01). cover_media_id FK는 media 생성 후 추가';
create index albums_club_created_idx on public.albums (club_id, created_at desc);
create index albums_event_idx on public.albums (event_id) where event_id is not null;

alter table public.albums enable row level security;

-- P1: 회원 읽기 (admins 공개는 운영진만)
create policy albums_select_member on public.albums
  for select to authenticated
  using (
    public.is_club_member(club_id)
    and (visibility = 'members' or public.is_club_admin(club_id))
  );

-- 회원 누구나 앨범 생성 (FR-G01). 수정·삭제는 작성자 또는 운영진.
create policy albums_insert_member on public.albums
  for insert to authenticated
  with check (
    public.is_club_member(club_id)
    and created_by = auth.uid()
  );

create policy albums_update_owner_or_admin on public.albums
  for update to authenticated
  using (public.is_club_admin(club_id) or created_by = auth.uid())
  with check (public.is_club_admin(club_id) or created_by = auth.uid());

create policy albums_delete_owner_or_admin on public.albums
  for delete to authenticated
  using (public.is_club_admin(club_id) or created_by = auth.uid());

revoke all on table public.albums from public, anon, authenticated;
grant select, insert, update, delete on table public.albums to authenticated;
grant all on table public.albums to service_role;

-- ══════════════════════════════════════════════════════════════
-- 3. media
-- ══════════════════════════════════════════════════════════════

create table public.media (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  album_id uuid references public.albums on delete set null,
  uploader_id uuid not null references public.profiles,
  kind public.media_kind not null,
  status public.media_status not null default 'reserved',
  provider text not null default 'r2'
    check (provider in ('r2', 'supabase', 'gdrive', 'onedrive', 'minio')),
  key_prefix text not null,
  variants jsonb not null default '{}'::jsonb,
  total_bytes bigint not null default 0 check (total_bytes >= 0),
  sha256 text not null,
  width int,
  height int,
  duration_ms int,
  reservation_id uuid,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table public.media is '미디어 메타 (FR-G01~G11). 객체는 R2/MinIO. 쓰기는 Edge·service role';

create unique index media_dedupe
  on public.media (club_id, sha256)
  where status in ('reserved', 'ready');
create index media_album_ready_idx
  on public.media (album_id, created_at desc)
  where status = 'ready';
create index media_club_status_idx on public.media (club_id, status);
create index media_uploader_idx on public.media (uploader_id, created_at desc);

alter table public.media enable row level security;

-- P1: ready + 앨범 공개 범위
create policy media_select_ready on public.media
  for select to authenticated
  using (
    status = 'ready'
    and public.is_club_member(club_id)
    and (
      album_id is null
      or exists (
        select 1 from public.albums a
        where a.id = album_id
          and (a.visibility = 'members' or public.is_club_admin(club_id))
      )
    )
  );

-- 예약 중·숨김: 업로더 본인 또는 운영진
create policy media_select_own_or_admin on public.media
  for select to authenticated
  using (
    public.is_club_member(club_id)
    and (
      uploader_id = auth.uid()
      or public.is_club_admin(club_id)
    )
    and status in ('reserved', 'hidden', 'deleted')
  );

-- 쓰기는 Edge(service role) 전용 — insert/update/delete 정책 없음 (P6)
revoke all on table public.media from public, anon, authenticated;
grant select on table public.media to authenticated;
grant all on table public.media to service_role;

-- albums.cover_media_id → media
alter table public.albums
  add constraint albums_cover_media_id_fkey
  foreign key (cover_media_id) references public.media (id) on delete set null;

-- ══════════════════════════════════════════════════════════════
-- 4. upload_reservations (P6 서버 전용)
-- ══════════════════════════════════════════════════════════════

create table public.upload_reservations (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  user_id uuid not null references public.profiles,
  bytes bigint not null check (bytes > 0),
  expires_at timestamptz not null,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.upload_reservations is '업로드 용량 예약 (03 §4.5). 만료 15분. 클라이언트 쓰기 없음';
create index upload_reservations_expiry_idx
  on public.upload_reservations (expires_at)
  where completed_at is null;
create index upload_reservations_club_idx on public.upload_reservations (club_id);

alter table public.upload_reservations enable row level security;
-- P6: 정책 없음 (service role만)

revoke all on table public.upload_reservations from public, anon, authenticated;
grant all on table public.upload_reservations to service_role;

alter table public.media
  add constraint media_reservation_id_fkey
  foreign key (reservation_id) references public.upload_reservations (id) on delete set null;

-- ══════════════════════════════════════════════════════════════
-- 5. user_upload_daily (FR-G17, 서버 전용)
-- ══════════════════════════════════════════════════════════════

create table public.user_upload_daily (
  club_id uuid not null references public.clubs on delete cascade,
  user_id uuid not null references public.profiles,
  day date not null,
  bytes bigint not null default 0 check (bytes >= 0),
  files int not null default 0 check (files >= 0),
  primary key (club_id, user_id, day)
);
comment on table public.user_upload_daily is '1인 일일 업로드 집계 (FR-G17). Edge만 갱신';

alter table public.user_upload_daily enable row level security;
-- 서버 전용 — 정책 없음

revoke all on table public.user_upload_daily from public, anon, authenticated;
grant all on table public.user_upload_daily to service_role;

-- ══════════════════════════════════════════════════════════════
-- 6. media_reports (FR-G07, P7)
-- ══════════════════════════════════════════════════════════════

create table public.media_reports (
  id uuid primary key default gen_random_uuid(),
  media_id uuid not null references public.media on delete cascade,
  reporter uuid not null references public.profiles,
  reason text not null check (char_length(reason) between 1 and 500),
  status text not null default 'open'
    check (status in ('open', 'hidden', 'dismissed', 'removed')),
  created_at timestamptz not null default now()
);
comment on table public.media_reports is '미디어 신고 (FR-G07). 숨김·삭제는 T-075';
create index media_reports_media_idx on public.media_reports (media_id, created_at desc);
create index media_reports_open_idx on public.media_reports (status) where status = 'open';

alter table public.media_reports enable row level security;

-- P7: 운영진 또는 본인 신고 읽기
create policy media_reports_select on public.media_reports
  for select to authenticated
  using (
    reporter = auth.uid()
    or exists (
      select 1 from public.media m
      where m.id = media_id and public.is_club_admin(m.club_id)
    )
  );

-- 회원은 같은 클럽 ready 미디어에 신고 가능
create policy media_reports_insert on public.media_reports
  for insert to authenticated
  with check (
    reporter = auth.uid()
    and exists (
      select 1 from public.media m
      where m.id = media_id
        and m.status = 'ready'
        and public.is_club_member(m.club_id)
    )
  );

revoke all on table public.media_reports from public, anon, authenticated;
grant select, insert on table public.media_reports to authenticated;
grant all on table public.media_reports to service_role;
