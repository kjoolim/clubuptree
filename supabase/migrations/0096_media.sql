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

-- club_id·created_by 변경 금지 + event_id/cover_media_id 클럽·앨범 정합
create or replace function public.albums_validate_refs()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.club_id is distinct from old.club_id
       or new.created_by is distinct from old.created_by then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
  end if;

  if new.event_id is not null
     and not exists (
       select 1 from public.events e
       where e.id = new.event_id and e.club_id = new.club_id
     ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if new.cover_media_id is not null
     and not exists (
       select 1 from public.media m
       where m.id = new.cover_media_id
         and m.album_id = new.id
         and m.club_id = new.club_id
         and m.status = 'ready'
     ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

-- P1: 회원 읽기 (admins 공개는 운영진만)
create policy albums_select_member on public.albums
  for select to authenticated
  using (
    public.is_club_member(club_id)
    and (visibility = 'members' or public.is_club_admin(club_id))
  );

-- 회원 누구나 앨범 생성 (FR-G01). event_id는 같은 클럽 일정만.
create policy albums_insert_member on public.albums
  for insert to authenticated
  with check (
    public.is_club_member(club_id)
    and created_by = auth.uid()
    and (
      event_id is null
      or exists (
        select 1 from public.events e
        where e.id = event_id and e.club_id = club_id
      )
    )
  );

-- 수정·삭제는 작성자 또는 운영진. with check에 회원 유지 강제(클럽 이전 차단).
create policy albums_update_owner_or_admin on public.albums
  for update to authenticated
  using (public.is_club_admin(club_id) or created_by = auth.uid())
  with check (
    public.is_club_member(club_id)
    and (public.is_club_admin(club_id) or created_by = auth.uid())
    and (
      event_id is null
      or exists (
        select 1 from public.events e
        where e.id = event_id and e.club_id = club_id
      )
    )
  );

create policy albums_delete_owner_or_admin on public.albums
  for delete to authenticated
  using (public.is_club_admin(club_id) or created_by = auth.uid());

revoke all on table public.albums from public, anon, authenticated;
grant select, insert, delete on table public.albums to authenticated;
-- club_id·created_by·created_at 은 컬럼 UPDATE 없음 (클럽 이전·작성자 위조 차단)
grant update (title, visibility, cover_media_id, event_id) on table public.albums to authenticated;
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

-- media 존재 후 앨범 참조 검증 트리거
drop trigger if exists albums_validate_refs_trg on public.albums;
create trigger albums_validate_refs_trg
  before insert or update on public.albums
  for each row execute function public.albums_validate_refs();

revoke all on function public.albums_validate_refs() from public, anon, authenticated;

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

-- ══════════════════════════════════════════════════════════════
-- 7. 명부 병합 대상 (TC-DB-RS-04) — profiles FK 5열
-- ══════════════════════════════════════════════════════════════

create or replace function public.merge_member_reference_targets()
returns table(table_name text, column_name text)
language sql
immutable
set search_path = public
as $$
  values
    ('club_members', 'user_id'),
    ('club_members', 'removed_by'),
    ('invites', 'created_by'),
    ('term_officers', 'user_id'),
    ('home_layouts', 'published_by'),
    ('audit_logs', 'actor_id'),
    ('clubs', 'created_by'),
    ('club_settings', 'payer_user_id'),
    ('roster_links', 'placeholder_id'),
    ('roster_links', 'created_by'),
    ('roster_links', 'claimed_by'),
    ('member_private', 'user_id'),
    ('member_private', 'updated_by'),
    ('profiles', 'merged_into'),
    ('events', 'created_by'),
    ('event_facilitators', 'user_id'),
    ('event_rsvps', 'user_id'),
    ('attendance', 'user_id'),
    ('attendance', 'checked_by'),
    ('no_shows', 'user_id'),
    ('notices', 'created_by'),
    ('notice_reads', 'user_id'),
    ('push_tokens', 'user_id'),
    ('notification_prefs', 'user_id'),
    ('notifications', 'user_id'),
    ('dues_items', 'created_by'),
    ('dues_payments', 'user_id'),
    ('dues_payments', 'marked_by'),
    ('sponsorships', 'sponsor_user_id'),
    ('sponsorships', 'recorded_by'),
    ('team_sheets', 'created_by'),
    ('team_sheets', 'updated_by'),
    ('team_slots', 'user_id'),
    ('matches', 'entered_by'),
    ('match_participants', 'user_id'),
    ('match_confirmations', 'user_id'),
    ('match_disputes', 'opened_by'),
    ('match_disputes', 'resolved_by'),
    ('player_ratings', 'user_id'),
    ('golf_scores', 'user_id'),
    ('saved_group_constraints', 'created_by'),
    ('handicap_policies', 'updated_by'),
    ('member_fixed_handicaps', 'user_id'),
    ('member_fixed_handicaps', 'set_by'),
    ('handicap_snapshots', 'user_id'),
    ('handicap_snapshots', 'overridden_by'),
    ('award_grants', 'user_id'),
    ('award_grants', 'granted_by'),
    ('event_series', 'created_by'),
    ('golf_venues', 'created_by'),
    ('golf_venue_courses', 'created_by'),
    ('golf_course_suggestions', 'created_by'),
    ('account_deletions', 'user_id'),
    ('account_export_events', 'user_id'),
    ('member_grades', 'user_id'),
    ('member_grades', 'updated_by'),
    ('play_sessions', 'opened_by'),
    ('session_players', 'user_id'),
    ('session_players', 'checked_in_by'),
    ('session_queue', 'created_by'),
    ('session_games', 'updated_by'),
    ('session_games', 'pending_format_by'),
    ('session_game_edits', 'edited_by'),
    ('xp_events', 'user_id'),
    ('user_badges', 'user_id'),
    ('local_rules', 'updated_by'),
    ('local_rule_history', 'changed_by'),
    ('local_rule_acks', 'user_id'),
    ('bylaw_versions', 'created_by'),
    ('bylaw_ballots', 'user_id'),
    ('bylaw_consents', 'user_id'),
    -- T-070 media
    ('albums', 'created_by'),
    ('media', 'uploader_id'),
    ('upload_reservations', 'user_id'),
    ('user_upload_daily', 'user_id'),
    ('media_reports', 'reporter')
$$;

create or replace function public.merge_member_composite_key_targets()
returns table(table_name text, column_name text)
language sql
immutable
set search_path = public
as $$
  values
    ('club_members', 'user_id'),
    ('term_officers', 'user_id'),
    ('member_private', 'user_id'),
    ('event_facilitators', 'user_id'),
    ('event_rsvps', 'user_id'),
    ('attendance', 'user_id'),
    ('no_shows', 'user_id'),
    ('notice_reads', 'user_id'),
    ('notification_prefs', 'user_id'),
    ('dues_payments', 'user_id'),
    ('profiles', 'merged_into'),
    ('team_slots', 'user_id'),
    ('match_participants', 'user_id'),
    ('match_confirmations', 'user_id'),
    ('player_ratings', 'user_id'),
    ('golf_scores', 'user_id'),
    ('member_fixed_handicaps', 'user_id'),
    ('handicap_snapshots', 'user_id'),
    ('account_deletions', 'user_id'),
    ('member_grades', 'user_id'),
    ('session_players', 'user_id'),
    ('xp_events', 'user_id'),
    ('user_badges', 'user_id'),
    ('local_rule_acks', 'user_id'),
    ('bylaw_ballots', 'user_id'),
    ('bylaw_consents', 'user_id'),
    -- T-070: PK (club_id, user_id, day)
    ('user_upload_daily', 'user_id')
$$;

create or replace function public.merge_member_references(
  p_from uuid,
  p_to uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  for r in select * from public.merge_member_reference_targets() loop
    if r.table_name = 'club_members' and r.column_name = 'user_id' then
      update public.club_members f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.club_members t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.club_members where user_id = p_from;
    elsif r.table_name = 'term_officers' and r.column_name = 'user_id' then
      update public.term_officers f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.term_officers t where t.term_id = f.term_id and t.user_id = p_to);
      delete from public.term_officers where user_id = p_from;
    elsif r.table_name = 'member_private' and r.column_name = 'user_id' then
      update public.member_private f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.member_private t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.member_private where user_id = p_from;
    elsif r.table_name = 'member_fixed_handicaps' and r.column_name = 'user_id' then
      update public.member_fixed_handicaps f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.member_fixed_handicaps t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.member_fixed_handicaps where user_id = p_from;
    elsif r.table_name = 'member_grades' and r.column_name = 'user_id' then
      update public.member_grades f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.member_grades t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.member_grades where user_id = p_from;
    elsif r.table_name = 'session_players' and r.column_name = 'user_id' then
      update public.session_players f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.session_players t where t.session_id = f.session_id and t.user_id = p_to);
      delete from public.session_players where user_id = p_from;
    elsif r.table_name = 'handicap_snapshots' and r.column_name = 'user_id' then
      update public.handicap_snapshots f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.handicap_snapshots t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.handicap_snapshots where user_id = p_from;
    elsif r.table_name = 'award_grants' and r.column_name = 'user_id' then
      update public.award_grants f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.award_grants t
        where t.event_id is not distinct from f.event_id
          and t.award_type_id = f.award_type_id
          and t.user_id = p_to
          and t.status = 'granted');
      delete from public.award_grants where user_id = p_from;
    elsif r.table_name = 'event_facilitators' and r.column_name = 'user_id' then
      update public.event_facilitators f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.event_facilitators t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.event_facilitators where user_id = p_from;
    elsif r.table_name = 'event_rsvps' and r.column_name = 'user_id' then
      update public.event_rsvps f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.event_rsvps t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.event_rsvps where user_id = p_from;
    elsif r.table_name = 'attendance' and r.column_name = 'user_id' then
      update public.attendance f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.attendance t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.attendance where user_id = p_from;
    elsif r.table_name = 'no_shows' and r.column_name = 'user_id' then
      update public.no_shows f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.no_shows t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.no_shows where user_id = p_from;
    elsif r.table_name = 'notice_reads' and r.column_name = 'user_id' then
      update public.notice_reads f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.notice_reads t where t.notice_id = f.notice_id and t.user_id = p_to);
      delete from public.notice_reads where user_id = p_from;
    elsif r.table_name = 'notification_prefs' and r.column_name = 'user_id' then
      delete from public.notification_prefs where user_id = p_from
        and exists (select 1 from public.notification_prefs t where t.user_id = p_to);
      update public.notification_prefs set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'dues_payments' and r.column_name = 'user_id' then
      update public.dues_payments t
      set paid = (t.paid or f.paid),
          paid_at = case
            when (t.paid or f.paid) and not (t.paid and f.paid) then
              case when f.paid then f.paid_at else t.paid_at end
            when t.paid and f.paid then coalesce(t.paid_at, f.paid_at)
            else null end,
          memo = case when f.paid and not t.paid then f.memo when t.paid then t.memo else coalesce(t.memo, f.memo) end,
          marked_by = case when f.paid and not t.paid then f.marked_by when t.paid then t.marked_by else coalesce(t.marked_by, f.marked_by) end
      from public.dues_payments f
      where f.user_id = p_from and t.user_id = p_to and t.item_id = f.item_id;
      delete from public.dues_payments f using public.dues_payments t
      where f.user_id = p_from and t.user_id = p_to and t.item_id = f.item_id;
      update public.dues_payments set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'team_slots' and r.column_name = 'user_id' then
      update public.team_slots f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.team_slots t where t.sheet_id = f.sheet_id and t.user_id = p_to);
      delete from public.team_slots where user_id = p_from;
    elsif r.table_name = 'match_participants' and r.column_name = 'user_id' then
      update public.match_participants f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.match_participants t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.match_participants where user_id = p_from;
    elsif r.table_name = 'golf_scores' and r.column_name = 'user_id' then
      update public.golf_scores f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.golf_scores t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.golf_scores where user_id = p_from;
    elsif r.table_name = 'match_confirmations' and r.column_name = 'user_id' then
      update public.match_confirmations f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.match_confirmations t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.match_confirmations where user_id = p_from;
    elsif r.table_name = 'xp_events' and r.column_name = 'user_id' then
      delete from public.xp_events f
      where f.user_id = p_from
        and exists (
          select 1 from public.xp_events t
          where t.club_id = f.club_id
            and t.user_id = p_to
            and t.rule_key = f.rule_key
            and t.ref_id = f.ref_id
        );
      update public.xp_events set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'user_badges' and r.column_name = 'user_id' then
      delete from public.user_badges f
      where f.user_id = p_from
        and exists (
          select 1 from public.user_badges t
          where t.club_id = f.club_id
            and t.user_id = p_to
            and t.badge_id = f.badge_id
        );
      update public.user_badges set user_id = p_to where user_id = p_from;
      update public.user_badges ub
      set featured = false
      from (
        select x.ctid as rid,
               row_number() over (
                 partition by x.club_id
                 order by x.earned_at asc, x.badge_id
               ) as rn
        from public.user_badges x
        where x.user_id = p_to and x.featured
      ) ranked
      where ub.ctid = ranked.rid and ranked.rn > 3;
    elsif r.table_name = 'player_ratings' and r.column_name = 'user_id' then
      delete from public.player_ratings f
      where f.user_id = p_from
        and exists (
          select 1 from public.player_ratings t
          where t.club_id = f.club_id and t.user_id = p_to and t.metric = f.metric
        );
      update public.player_ratings set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'profiles' and r.column_name = 'merged_into' then
      update public.profiles set merged_into = p_to where merged_into = p_from;
    elsif r.table_name = 'account_deletions' and r.column_name = 'user_id' then
      delete from public.account_deletions where user_id = p_from
        and exists (select 1 from public.account_deletions t where t.user_id = p_to);
      update public.account_deletions set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'local_rule_acks' and r.column_name = 'user_id' then
      update public.local_rule_acks t
      set acked_version_at = greatest(t.acked_version_at, f.acked_version_at)
      from public.local_rule_acks f
      where f.user_id = p_from and t.user_id = p_to and t.club_id = f.club_id;
      delete from public.local_rule_acks f
      using public.local_rule_acks t
      where f.user_id = p_from and t.user_id = p_to and t.club_id = f.club_id;
      update public.local_rule_acks set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'bylaw_ballots' and r.column_name = 'user_id' then
      update public.bylaw_ballots t
      set choice = case when t.cast_at >= f.cast_at then t.choice else f.choice end,
          cast_at = greatest(t.cast_at, f.cast_at)
      from public.bylaw_ballots f
      where f.user_id = p_from and t.user_id = p_to and t.vote_id = f.vote_id;
      delete from public.bylaw_ballots f
      using public.bylaw_ballots t
      where f.user_id = p_from and t.user_id = p_to and t.vote_id = f.vote_id;
      update public.bylaw_ballots set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'bylaw_consents' and r.column_name = 'user_id' then
      update public.bylaw_consents t
      set consented_at = least(t.consented_at, f.consented_at)
      from public.bylaw_consents f
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.version_id = f.version_id;
      delete from public.bylaw_consents f
      using public.bylaw_consents t
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.version_id = f.version_id;
      update public.bylaw_consents set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'user_upload_daily' and r.column_name = 'user_id' then
      update public.user_upload_daily t
      set bytes = t.bytes + f.bytes,
          files = t.files + f.files
      from public.user_upload_daily f
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.day = f.day;
      delete from public.user_upload_daily f
      using public.user_upload_daily t
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.day = f.day;
      update public.user_upload_daily set user_id = p_to where user_id = p_from;
    else
      execute format(
        'update public.%I set %I = $1 where %I = $2',
        r.table_name, r.column_name, r.column_name
      ) using p_to, p_from;
    end if;
  end loop;

  update public.session_queue
  set user_ids = public._bm_uuid_array_replace(user_ids, p_from, p_to)
  where p_from = any (user_ids);

  update public.session_games
  set team1 = public._bm_uuid_array_replace(team1, p_from, p_to),
      team2 = public._bm_uuid_array_replace(team2, p_from, p_to)
  where p_from = any (team1) or p_from = any (team2);

  update public.profiles
  set merged_into = p_to,
      is_placeholder = false,
      deleted_at = coalesce(deleted_at, now())
  where id = p_from;
end;
$$;

revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;
revoke execute on function public.merge_member_composite_key_targets() from public, anon, authenticated;
revoke execute on function public.merge_member_references(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_member_references(uuid, uuid) to service_role;
