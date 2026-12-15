-- CLU-186: 선입금 환급 완료/되돌리기 (0112)
-- prepaid_refund 장부를 prepaid_payment_id로 개별 링크. 되돌리기 시 그 건만 settlement_correction.

-- ══════════════════════════════════════════════════════════════
-- 1. 스키마: 환급 처리 기록
-- ══════════════════════════════════════════════════════════════

alter table public.event_prepaid_payments
  add column if not exists refund_amount bigint
    check (refund_amount is null or refund_amount >= 0),
  add column if not exists refund_method text
    check (refund_method is null or refund_method in ('transfer', 'cash')),
  add column if not exists refunded_at timestamptz,
  add column if not exists refunded_by uuid references public.profiles;

comment on column public.event_prepaid_payments.refund_amount is '환급 완료 금액. CLU-186 0112';
comment on column public.event_prepaid_payments.refund_method is '환급 방법 transfer|cash. CLU-186 0112';
comment on column public.event_prepaid_payments.refunded_at is '환급 완료 시각';
comment on column public.event_prepaid_payments.refunded_by is '환급 처리자(총무/운영진)';

-- 병합 대상에 refunded_by 추가 (0111 목록 + 1)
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
    ('event_rsvps', 'set_by'),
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
    ('club_course_overrides', 'updated_by'),
    ('golf_course_hole_history', 'changed_by'),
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
    ('albums', 'created_by'),
    ('media', 'uploader_id'),
    ('upload_reservations', 'user_id'),
    ('user_upload_daily', 'user_id'),
    ('media_reports', 'reporter'),
    ('media_edge_idempotency', 'user_id'),
    ('analytics_events', 'user_id'),
    ('club_analytics_settings', 'updated_by'),
    ('platform_admins', 'user_id'),
    ('club_subscriptions', 'payer_user_id'),
    ('member_scorecard_ocr_usage', 'user_id'),
    ('golf_score_entry_logs', 'target_user_id'),
    ('golf_score_entry_logs', 'entered_by'),
    ('event_item_rsvps', 'user_id'),
    ('event_item_rsvps', 'set_by'),
    ('event_item_settlements', 'payer_user_id'),
    ('event_item_settlements', 'subsidy_sponsor_user_id'),
    ('event_item_settlements', 'confirmed_by'),
    ('event_item_settlement_lines', 'user_id'),
    ('event_item_settlement_lines', 'confirmed_by'),
    ('event_item_settlement_logs', 'user_id'),
    ('event_item_settlement_logs', 'actor_id'),
    ('event_item_receipts', 'uploaded_by'),
    ('event_prepaid', 'updated_by'),
    ('club_ledger_entries', 'created_by'),
    ('event_settlement_remind_log', 'sent_by'),
    ('event_prepaid_payments', 'user_id'),
    ('event_prepaid_payments', 'confirmed_by'),
    ('event_prepaid_payments', 'refunded_by'),
    ('event_prepaid_remind_log', 'sent_by'),
    ('event_late_cancels', 'user_id'),
    ('event_late_cancels', 'substitute_user_id'),
    ('event_late_cancels', 'waived_by')
$$;

revoke execute on function public.merge_member_reference_targets()
  from public, anon, authenticated;


-- ══════════════════════════════════════════════════════════════
-- 2. RPC: set_prepaid_refund_status
-- ══════════════════════════════════════════════════════════════

create or replace function public.set_prepaid_refund_status(
  p_event_id uuid,
  p_user_id uuid,
  p_status text,
  p_amount bigint default null,
  p_method text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_row public.event_prepaid_payments%rowtype;
  v_status text := nullif(trim(coalesce(p_status, '')), '');
  v_method text := nullif(trim(coalesce(p_method, '')), '');
  v_ledger uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_status is null or v_status not in ('refunded', 'pending') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select club_id into v_club from public.events where id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  -- 총무·운영진 (is_event_treasurer에 admin 포함)
  if not public.is_event_treasurer(p_event_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_row from public.event_prepaid_payments
  where event_id = p_event_id and user_id = p_user_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_status = 'refunded' then
    if v_row.refund_status <> 'pending' then
      raise exception 'INVALID_STATE' using errcode = 'P0001';
    end if;
    if p_amount is null or p_amount <= 0 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if v_method is null or v_method not in ('transfer', 'cash') then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;

    update public.event_prepaid_payments
    set refund_status = 'refunded',
        refund_amount = p_amount,
        refund_method = v_method,
        refunded_at = timezone('utc', now()),
        refunded_by = v_uid,
        updated_at = now()
    where id = v_row.id;

    if not exists (
      select 1 from public.club_ledger_entries e
      where e.prepaid_payment_id = v_row.id
        and e.entry_type = 'prepaid_refund'
        and e.reverses_id is null
        and not exists (
          select 1 from public.club_ledger_entries c where c.reverses_id = e.id
        )
    ) then
      insert into public.club_ledger_entries (
        club_id, entry_type, amount, currency, event_id, note, created_by, prepaid_payment_id
      ) values (
        v_club, 'prepaid_refund', p_amount, 'KRW', p_event_id,
        '선입금 환급', v_uid, v_row.id
      );
    end if;

    return jsonb_build_object(
      'ok', true,
      'refund_status', 'refunded',
      'payment_id', v_row.id,
      'refund_amount', p_amount,
      'refund_method', v_method
    );
  end if;

  -- pending: 환급 완료 되돌리기
  if v_row.refund_status <> 'refunded' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  update public.event_prepaid_payments
  set refund_status = 'pending',
      refund_amount = null,
      refund_method = null,
      refunded_at = null,
      refunded_by = null,
      updated_at = now()
  where id = v_row.id;

  select e.id into v_ledger
  from public.club_ledger_entries e
  where e.prepaid_payment_id = v_row.id
    and e.entry_type = 'prepaid_refund'
    and e.reverses_id is null
    and not exists (
      select 1 from public.club_ledger_entries c where c.reverses_id = e.id
    )
  limit 1;
  if v_ledger is not null then
    insert into public.club_ledger_entries (
      club_id, entry_type, amount, currency, event_id, note, reverses_id, created_by, prepaid_payment_id
    )
    select club_id, 'settlement_correction', amount, currency, event_id,
           '선입금 환급 되돌리기', v_ledger, v_uid, prepaid_payment_id
    from public.club_ledger_entries where id = v_ledger;
  end if;

  return jsonb_build_object(
    'ok', true,
    'refund_status', 'pending',
    'payment_id', v_row.id
  );
end;
$$;

revoke all on function public.set_prepaid_refund_status(uuid, uuid, text, bigint, text)
  from public, anon, authenticated;
grant execute on function public.set_prepaid_refund_status(uuid, uuid, text, bigint, text)
  to authenticated;


-- ══════════════════════════════════════════════════════════════
-- 3. get_event_prepaid_detail: 환급 필드 노출
-- ══════════════════════════════════════════════════════════════

create or replace function public.get_event_prepaid_detail(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_admin boolean;
  v_treas boolean;
  v_prepaid public.event_prepaid%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select club_id into v_club from public.events where id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  v_admin := public.is_club_admin(v_club);
  v_treas := public.is_event_treasurer(p_event_id, v_uid);
  select * into v_prepaid from public.event_prepaid where event_id = p_event_id;

  return jsonb_build_object(
    'event_id', p_event_id,
    'prepaid', case when v_prepaid.event_id is null then null else to_jsonb(v_prepaid) end,
    'is_treasurer', v_treas,
    'is_admin', v_admin,
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pp.id,
        'user_id', pp.user_id,
        'name', coalesce(nullif(cm.display_name, ''), p.nickname),
        'amount', pp.amount,
        'method', pp.method,
        'status', case when v_admin or v_treas or pp.user_id = v_uid then pp.status else null end,
        'claimed_at', case when v_admin or v_treas or pp.user_id = v_uid then pp.claimed_at else null end,
        'amount_at_claim', case when v_admin or v_treas or pp.user_id = v_uid then pp.amount_at_claim else null end,
        'confirmed_at', case when v_admin or v_treas or pp.user_id = v_uid then pp.confirmed_at else null end,
        'refund_status', case when v_admin or v_treas or pp.user_id = v_uid then pp.refund_status else null end,
        'refund_amount', case when v_admin or v_treas or pp.user_id = v_uid then pp.refund_amount else null end,
        'refund_method', case when v_admin or v_treas or pp.user_id = v_uid then pp.refund_method else null end,
        'refunded_at', case when v_admin or v_treas or pp.user_id = v_uid then pp.refunded_at else null end,
        'balance_amount', case when v_admin or v_treas or pp.user_id = v_uid then pp.balance_amount else null end,
        'delta', case
          when (v_admin or v_treas or pp.user_id = v_uid) and pp.amount_at_claim is not null
            then pp.amount - pp.amount_at_claim
          else null end
      ) order by coalesce(nullif(cm.display_name, ''), p.nickname))
      from public.event_prepaid_payments pp
      join public.profiles p on p.id = pp.user_id
      left join public.club_members cm on cm.club_id = v_club and cm.user_id = pp.user_id
      where pp.event_id = p_event_id
        and (v_admin or v_treas or pp.user_id = v_uid)
    ), '[]'::jsonb),
    'my_payment', (
      select jsonb_build_object(
        'id', pp.id,
        'amount', pp.amount,
        'method', pp.method,
        'status', pp.status,
        'amount_at_claim', pp.amount_at_claim,
        'delta', case when pp.amount_at_claim is not null then pp.amount - pp.amount_at_claim else null end,
        'refund_status', pp.refund_status,
        'refund_amount', pp.refund_amount,
        'refund_method', pp.refund_method,
        'refunded_at', pp.refunded_at,
        'balance_amount', pp.balance_amount
      )
      from public.event_prepaid_payments pp
      where pp.event_id = p_event_id and pp.user_id = v_uid
    ),
    'sums', (
      select jsonb_build_object(
        'transfer_confirmed', coalesce(sum(pp.amount) filter (
          where pp.status = 'confirmed' and pp.method = 'transfer'), 0),
        'cash_confirmed', coalesce(sum(pp.amount) filter (
          where pp.status = 'confirmed' and pp.method = 'cash'), 0),
        'pending', coalesce(sum(pp.amount) filter (where pp.status <> 'confirmed'), 0)
      )
      from public.event_prepaid_payments pp
      where pp.event_id = p_event_id
        and (v_admin or v_treas)
    )
  );
end;
$$;
