-- authenticated가 실행할 수 있는 public 함수 = allow-list와 정확히 일치
begin;
create extension if not exists pgtap with schema extensions;
select plan(2);

create temporary table allow_list (sig text primary key);
insert into allow_list(sig) values
  ('is_club_member(p_club uuid)'),
  ('is_club_admin(p_club uuid)'),
  ('can_invite(p_club uuid)'),
  ('can_pay_for_club(p_club uuid)'),
  ('create_club(p_name text, p_sport sport_code, p_region text, p_country character, p_template text, p_setup jsonb)'),
  ('create_invite(p_club_id uuid, p_expires_at timestamp with time zone, p_max_uses integer)'),
  ('list_invites(p_club_id uuid)'),
  ('revoke_invite(p_invite_id uuid)'),
  ('preview_invite(p_code text)'),
  ('preview_event(p_event_id uuid)'),
  ('preview_match(p_match_id uuid)'),
  ('preview_bylaw(p_club_id uuid, p_article text)'),
  ('accept_invite(p_code text, p_display_name text, p_bylaw_version_id uuid)'),
  ('approve_member(p_club_id uuid, p_user_id uuid)'),
  ('reject_member(p_club_id uuid, p_user_id uuid)'),
  ('list_my_clubs()'),
  ('account_status()'),
  ('list_club_members(p_club_id uuid)'),
  ('list_pending_members(p_club_id uuid)'),
  ('set_member_role(p_club_id uuid, p_user_id uuid, p_role club_role)'),
  ('set_display_name(p_club_id uuid, p_user_id uuid, p_display_name text)'),
  ('leave_club(p_club_id uuid)'),
  ('remove_member(p_club_id uuid, p_user_id uuid, p_reason text, p_block_rejoin boolean)'),
  ('unblock_member(p_club_id uuid, p_user_id uuid)'),
  ('transfer_ownership(p_club_id uuid, p_new_owner uuid)'),
  ('update_club_settings(p_club_id uuid, p_patch jsonb)'),
  ('create_roster_link(p_club_id uuid, p_user_id uuid, p_expires_in_days integer)'),
  ('claim_roster_member(p_token text)'),
  ('list_roster_members(p_club_id uuid)'),
  ('preview_roster_claim(p_token text)'),
  ('update_member_private(p_club_id uuid, p_user_id uuid, p_patch jsonb)'),
  ('upsert_event(p_event jsonb)'),
  ('upsert_place(p_place jsonb, p_apply_to_future boolean)'),
  ('archive_place(p_place_id uuid)'),
  ('set_default_place(p_place_id uuid, p_apply_to_future boolean)'),
  ('create_series(p_series jsonb)'),
  ('preview_series(p_rrule text, p_dtstart_local timestamp without time zone, p_until_date date, p_max_count integer, p_n integer, p_tz text)'),
  ('update_series(p_event_id uuid, p_scope text, p_patch jsonb, p_overwrite_overridden boolean)'),
  ('cancel_event(p_event_id uuid, p_scope text, p_reason text)'),
  ('get_series_plan(p_series_id uuid)'),
  ('update_series_plan(p_series_id uuid, p_items jsonb)'),
  ('copy_series_next_year(p_series_id uuid, p_carry_month_places boolean)'),
  ('rsvp(p_event_id uuid, p_status rsvp_status, p_idempotency_key text)'),
  ('list_club_events(p_club_id uuid, p_from timestamp with time zone, p_to timestamp with time zone)'),
  ('get_event_detail(p_event_id uuid)'),
  ('issue_attendance_qr(p_event_id uuid)'),
  ('check_in_qr(p_token text)'),
  ('confirm_attendance(p_event_id uuid, p_user_ids uuid[])'),
  ('upsert_notice(p_notice jsonb)'),
  ('list_club_notices(p_club_id uuid)'),
  ('list_pinned_notices(p_club_id uuid)'),
  ('get_notice_detail(p_notice_id uuid)'),
  ('mark_notice_read(p_notice_id uuid)'),
  ('register_push_token(p_token text, p_platform text, p_web_keys jsonb, p_user_agent text)'),
  ('unregister_push_token(p_token text)'),
  ('get_notification_prefs()'),
  ('update_notification_prefs(p_patch jsonb)'),
  ('list_my_notifications(p_limit integer)'),
  ('mark_notification_read(p_notification_id uuid)'),
  ('count_push_subscribers(p_club_id uuid)'),
  ('upsert_dues_item(p_item jsonb)'),
  ('list_club_dues(p_club_id uuid)'),
  ('set_dues_payment(p_item_id uuid, p_user_id uuid, p_paid boolean, p_memo text)'),
  ('send_dues_reminders(p_item_id uuid)'),
  ('add_sponsorship(p_item jsonb)'),
  ('update_sponsorship(p_id uuid, p_patch jsonb)'),
  ('delete_sponsorship(p_id uuid)'),
  ('list_club_sponsorships(p_club_id uuid, p_year integer)'),
  ('sponsorship_summary(p_club_id uuid, p_year integer)'),
  ('club_finance_summary(p_club_id uuid, p_year integer)'),
  ('can_make_teams(p_event uuid)'),
  ('save_team_sheet(p_payload jsonb)'),
  ('finalize_team_sheet(p_sheet_id uuid)'),
  ('submit_jokgu_match(p_payload jsonb)'),
  ('submit_golf_round(p_payload jsonb)'),
  ('submit_bulk_results(p_event_id uuid, p_matches jsonb)'),
  ('get_tournament_standings(p_event_id uuid, p_mode text)'),
  ('confirm_match(p_match_id uuid)'),
  ('dispute_match(p_match_id uuid, p_reason text)'),
  ('resolve_dispute(p_dispute_id uuid, p_resolution text, p_corrected_payload jsonb)'),
  ('get_leaderboard(p_club_id uuid, p_metric rating_metric, p_season_id uuid, p_limit integer, p_offset integer)'),
  ('get_member_stats(p_club_id uuid, p_user_id uuid, p_sport sport_code, p_metric rating_metric)'),
  ('create_season(p_club_id uuid, p_name text, p_starts_on date)'),
  ('close_season(p_season_id uuid)'),
  ('edit_confirmed_match(p_match_id uuid, p_payload jsonb, p_reason text)'),
  ('void_match(p_match_id uuid, p_reason text)'),
  ('list_saved_group_constraints(p_club_id uuid)'),
  ('list_group_handicaps(p_event uuid)'),
  ('upsert_saved_group_constraint(p_item jsonb)'),
  ('delete_saved_group_constraint(p_id uuid)'),
  ('upsert_handicap_policy(p_policy jsonb)'),
  ('set_member_fixed_handicap(p_club_id uuid, p_user_id uuid, p_value numeric)'),
  ('get_handicap_preview(p_event_id uuid, p_policy_id uuid)'),
('freeze_handicap_snapshot(p_event_id uuid, p_overrides jsonb, p_reason text)'),
  ('set_event_handicap_policy(p_event_id uuid, p_policy_id uuid)'),
  ('upsert_award_type(p_award_type jsonb)'),
  ('preview_awards(p_event_id uuid, p_manual jsonb)'),
  ('confirm_awards(p_event_id uuid, p_grants jsonb, p_overrides jsonb)'),
  ('get_award_history(p_club_id uuid, p_user_id uuid, p_award_type_id uuid, p_from timestamp with time zone, p_to timestamp with time zone)'),
  ('revoke_award(p_grant_id uuid, p_reason text)'),
  ('update_club(p_club_id uuid, p_patch jsonb)'),
  ('upsert_club_title(p_club_id uuid, p_title jsonb)'),
  ('reorder_club_titles(p_club_id uuid, p_title_ids uuid[])'),
  ('archive_club_title(p_title_id uuid)'),
  ('create_term(p_club_id uuid, p_name text, p_starts_on date, p_ends_on date)'),
  ('update_term(p_term_id uuid, p_patch jsonb)'),
  ('set_term_officers(p_term_id uuid, p_officers jsonb)'),
  ('get_term_summary(p_club_id uuid, p_term_id uuid)'),
  ('search_golf_venues(p_q text, p_kind text, p_club_id uuid, p_mine_only boolean, p_limit integer)'),
  ('add_golf_courses(p_venue_id uuid, p_courses jsonb)'),
  ('add_golf_venue(p_venue jsonb)'),
  ('suggest_golf_course_change(p_venue_id uuid, p_kind text, p_payload jsonb)'),
  ('is_club_sport_locked(p_club_id uuid)');

create temporary table actual_auth_exec (sig text primary key);
insert into actual_auth_exec(sig)
select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')'
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prokind = 'f'
  and has_function_privilege('authenticated', p.oid, 'EXECUTE');

select is_empty(
  $$select sig from actual_auth_exec except select sig from allow_list$$,
  'authenticated EXECUTE에 allow-list 밖 함수 없음'
);

select is_empty(
  $$select sig from allow_list except select sig from actual_auth_exec$$,
  'allow-list 함수는 모두 authenticated가 EXECUTE 가능'
);

select * from finish();
rollback;
