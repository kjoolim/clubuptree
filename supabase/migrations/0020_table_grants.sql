-- 클라이언트 테이블 권한을 플랫폼 기본 grant에 의존하지 않고 명시한다.
-- RPC로만 쓰는 테이블에는 authenticated insert/update/delete를 주지 않는다.
-- 번호 0020. M2 일정 스택은 0021+ 로 둔다 (이 파일이 원격에 먼저 적용돼도 out-of-order 없음).

-- ── 0001 core ──────────────────────────────────────────────
revoke all on table public.profiles from public, anon, authenticated;
grant select, insert, update on table public.profiles to authenticated;

revoke all on table public.clubs from public, anon, authenticated;
grant select on table public.clubs to authenticated;

revoke all on table public.club_members from public, anon, authenticated;
grant select on table public.club_members to authenticated;

revoke all on table public.club_settings from public, anon, authenticated;
grant select on table public.club_settings to authenticated;

revoke all on table public.invites from public, anon, authenticated;
grant select on table public.invites to authenticated;

-- ── 0002 create_club (M1) ──────────────────────────────────
revoke all on table public.club_terms from public, anon, authenticated;
grant select on table public.club_terms to authenticated;

revoke all on table public.club_titles from public, anon, authenticated;
grant select on table public.club_titles to authenticated;

revoke all on table public.term_officers from public, anon, authenticated;
grant select on table public.term_officers to authenticated;

revoke all on table public.home_layouts from public, anon, authenticated;
grant select on table public.home_layouts to authenticated;

revoke all on table public.storage_usage from public, anon, authenticated;
grant select on table public.storage_usage to authenticated;

revoke all on table public.audit_logs from public, anon, authenticated;
grant select on table public.audit_logs to authenticated;

-- ── 0009 roster (M1) ───────────────────────────────────────
revoke all on table public.roster_links from public, anon, authenticated;
grant select on table public.roster_links to authenticated;

revoke all on table public.member_private from public, anon, authenticated;
grant select on table public.member_private to authenticated;
