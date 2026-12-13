-- T-135: 배드민턴 호출·재알림·초과·수정 알림 (FR-I07·I08·I09)
-- bm.called(0080) 유지 · bm.recall 2단계 · bm.overtime 중복 방지 · bm.edited

-- ══════════════════════════════════════════════════════════════
-- 1. 열: 재알림·초과 1회 표식
-- ══════════════════════════════════════════════════════════════

alter table public.session_games
  add column if not exists recall_notified_at timestamptz,
  add column if not exists overtime_notified_at timestamptz;

comment on column public.session_games.recall_notified_at is
  'FR-I07: call_timeout 후 재알림(bm.recall) 시각. 한 번 더 초과하면 void';
comment on column public.session_games.overtime_notified_at is
  'FR-I08: game_overtime 후 bm.overtime 1회 발송 시각';

-- ══════════════════════════════════════════════════════════════
-- 2. 헬퍼: 참가자 enqueue · 수정 알림(쓰로틀)
-- ══════════════════════════════════════════════════════════════

create or replace function public._bm_enqueue_players(
  p_club_id uuid,
  p_user_ids uuid[],
  p_key text,
  p_title_key text,
  p_body_key text,
  p_params jsonb,
  p_deeplink text,
  p_group_key text,
  p_exclude uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
begin
  if p_user_ids is null then
    return;
  end if;
  begin
    foreach v_uid in array p_user_ids loop
      if p_exclude is not null and v_uid = p_exclude then
        continue;
      end if;
      perform public.enqueue_notification(
        v_uid, p_club_id, p_key,
        p_title_key, p_body_key,
        coalesce(p_params, '{}'::jsonb),
        p_deeplink, p_group_key, now()
      );
    end loop;
  exception when others then
    null;
  end;
end;
$$;

revoke all on function public._bm_enqueue_players(
  uuid, uuid[], text, text, text, jsonb, text, text, uuid
) from public, anon, authenticated;

create or replace function public._bm_notify_edited(
  p_club_id uuid,
  p_session_id uuid,
  p_game_id uuid,
  p_team1 uuid[],
  p_team2 uuid[],
  p_editor uuid,
  p_court_no int
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- 짧은 간격 점수 연타 푸시 스팸 방지 (Realtime 보드가 실시간 반영)
  if exists (
    select 1 from public.notifications n
    where n.group_key = 'bm.edited:' || p_game_id::text
      and n.created_at > now() - interval '3 minutes'
    limit 1
  ) then
    return;
  end if;

  perform public._bm_enqueue_players(
    p_club_id,
    public._bm_game_participants(p_team1, p_team2),
    'bm.edited',
    'notif.bm.edited.title',
    'notif.bm.edited.body',
    jsonb_build_object(
      'court_no', p_court_no,
      'session_id', p_session_id,
      'game_id', p_game_id
    ),
    '/session/' || p_session_id::text || '/game/' || p_game_id::text,
    'bm.edited:' || p_game_id::text,
    p_editor
  );
end;
$$;

revoke all on function public._bm_notify_edited(
  uuid, uuid, uuid, uuid[], uuid[], uuid, int
) from public, anon, authenticated;

-- ══════════════════════════════════════════════════════════════
-- 3. process_session_timeouts — 재알림 → void · overtime 1회
-- ══════════════════════════════════════════════════════════════

create or replace function public.process_session_timeouts(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess public.play_sessions%rowtype;
  v_call_timeout int;
  v_game_overtime int;
  v_recalled int := 0;
  v_reminded int := 0;
  r record;
  v_bump boolean := false;
begin
  select * into v_sess from public.play_sessions where id = p_session_id for update;
  if not found or v_sess.status <> 'open' then
    return jsonb_build_object('recalled', 0, 'reminded', 0);
  end if;
  v_call_timeout := coalesce((v_sess.rules->>'call_timeout_min')::int, 3);
  v_game_overtime := coalesce((v_sess.rules->>'game_overtime_min')::int, 25);

  -- 2단계 void: 재알림 후 한 번 더 call_timeout 지나면 뒤로(void)
  for r in
    select id, team1, team2, court_no
    from public.session_games
    where session_id = p_session_id and status = 'called'
      and recall_notified_at is not null
      and recall_notified_at < now() - make_interval(mins => v_call_timeout)
  loop
    update public.session_games
    set status = 'void', court_no = null, finished_at = now(), updated_at = now()
    where id = r.id;
    v_recalled := v_recalled + 1;
    v_bump := true;
  end loop;

  -- 1단계 재알림: 호출 후 call_timeout, 아직 재알림 없음
  for r in
    select id, team1, team2, court_no
    from public.session_games
    where session_id = p_session_id and status = 'called'
      and called_at is not null
      and recall_notified_at is null
      and called_at < now() - make_interval(mins => v_call_timeout)
  loop
    update public.session_games
    set recall_notified_at = now(), updated_at = now()
    where id = r.id;
    perform public._bm_enqueue_players(
      v_sess.club_id,
      public._bm_game_participants(r.team1, r.team2),
      'bm.recall',
      'notif.bm.recall.title',
      'notif.bm.recall.body',
      jsonb_build_object(
        'court_no', r.court_no,
        'session_id', p_session_id,
        'game_id', r.id
      ),
      '/session/' || p_session_id::text,
      'bm.recall:' || r.id::text,
      null
    );
    v_reminded := v_reminded + 1;
    v_bump := true;
  end loop;

  -- 게임 시간 초과 "끝났나요?" — 게임당 1회
  for r in
    select g.id, g.started_at, g.team1, g.team2, g.court_no
    from public.session_games g
    where g.session_id = p_session_id
      and g.status = 'playing'
      and g.started_at is not null
      and g.overtime_notified_at is null
      and g.started_at < now() - make_interval(mins => v_game_overtime)
  loop
    update public.session_games
    set overtime_notified_at = now(), updated_at = now()
    where id = r.id;
    perform public._bm_enqueue_players(
      v_sess.club_id,
      public._bm_game_participants(r.team1, r.team2),
      'bm.overtime',
      'notif.bm.overtime.title',
      'notif.bm.overtime.body',
      jsonb_build_object(
        'court_no', r.court_no,
        'session_id', p_session_id,
        'game_id', r.id
      ),
      '/session/' || p_session_id::text || '/game/' || r.id::text,
      'bm.overtime:' || r.id::text,
      null
    );
  end loop;

  if v_bump then
    perform public._bm_bump_state(p_session_id);
  end if;
  return jsonb_build_object('recalled', v_recalled, 'reminded', v_reminded);
end;
$$;

revoke all on function public.process_session_timeouts(uuid)
  from public, anon, authenticated;
grant execute on function public.process_session_timeouts(uuid) to service_role;

-- ══════════════════════════════════════════════════════════════
-- 4. apply_session_dispatch — 호출 시 표식 초기 + 헬퍼 enqueue
--    (0080 본문 유지, 알림·열만 변경)
-- ══════════════════════════════════════════════════════════════

create or replace function public.apply_session_dispatch(
  p_session_id uuid,
  p_games jsonb,
  p_state_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess public.play_sessions%rowtype;
  v_lock_key int;
  v_created int := 0;
  v_assigned int := 0;
  v_discarded int := 0;
  v_g jsonb;
  v_team1 uuid[];
  v_team2 uuid[];
  v_source text;
  v_qids uuid[];
  v_parts uuid[];
  v_busy boolean;
  v_gid uuid;
  v_seq int;
  v_qid uuid;
  v_free_courts int[];
  v_court int;
  i int;
  r record;
begin
  if p_session_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_games is null or jsonb_typeof(p_games) <> 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  v_lock_key := hashtext('bm_session:' || p_session_id::text);
  perform pg_advisory_xact_lock(v_lock_key);

  select * into v_sess from public.play_sessions where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_sess.status <> 'open' then
    return jsonb_build_object('created', 0, 'assigned', 0, 'discarded', true, 'reason', 'closed');
  end if;
  if v_sess.state_version is distinct from p_state_version then
    return jsonb_build_object('created', 0, 'assigned', 0, 'discarded', true, 'reason', 'version');
  end if;

  for v_g in select value from jsonb_array_elements(p_games) loop
    begin
      v_team1 := array(select jsonb_array_elements_text(v_g->'team1')::uuid);
      v_team2 := array(select jsonb_array_elements_text(v_g->'team2')::uuid);
      v_source := coalesce(v_g->>'source', 'auto');
      if v_g ? 'queue_entry_ids' then
        v_qids := array(select jsonb_array_elements_text(v_g->'queue_entry_ids')::uuid);
      else
        v_qids := '{}'::uuid[];
      end if;
    exception when others then
      v_discarded := v_discarded + 1;
      continue;
    end;

    if cardinality(v_team1) <> 2 or cardinality(v_team2) <> 2
       or v_source not in ('auto','pair','four','manual') then
      v_discarded := v_discarded + 1;
      continue;
    end if;

    v_parts := v_team1 || v_team2;
    if (select count(distinct x) from unnest(v_parts) x) <> 4 then
      v_discarded := v_discarded + 1;
      continue;
    end if;

    select exists (
      select 1 from unnest(v_parts) u
      where not exists (
        select 1 from public.session_players sp
        where sp.session_id = p_session_id and sp.user_id = u and sp.state = 'in'
      )
      or exists (
        select 1 from public.session_games g
        where g.session_id = p_session_id
          and g.status in ('queued','called','playing')
          and (u = any (g.team1) or u = any (g.team2))
      )
    ) into v_busy;
    if v_busy then
      v_discarded := v_discarded + 1;
      continue;
    end if;

    if cardinality(v_qids) > 0 then
      if exists (
        select 1 from unnest(v_qids) qid
        where not exists (
          select 1 from public.session_queue q
          where q.id = qid and q.session_id = p_session_id and q.matched_game_id is null
        )
      ) then
        v_discarded := v_discarded + 1;
        continue;
      end if;
    end if;

    v_seq := public._bm_next_seq(p_session_id);
    insert into public.session_games (
      session_id, seq, status, team1, team2, format, source
    ) values (
      p_session_id, v_seq, 'queued', v_team1, v_team2, v_sess.default_format, v_source
    ) returning id into v_gid;

    foreach v_qid in array v_qids loop
      update public.session_queue
      set matched_game_id = v_gid
      where id = v_qid and matched_game_id is null;
    end loop;
    v_created := v_created + 1;
  end loop;

  select array_agg((c->>'no')::int order by (c->>'no')::int)
  into v_free_courts
  from jsonb_array_elements(v_sess.courts) c
  where coalesce((c->>'blocked')::boolean, false) = false
    and not exists (
      select 1 from public.session_games g
      where g.session_id = p_session_id
        and g.court_no = (c->>'no')::int
        and g.status in ('called','playing')
    );

  if v_free_courts is not null then
    i := 1;
    for r in
      select * from public.session_games
      where session_id = p_session_id and status = 'queued'
      order by seq, id
    loop
      exit when i > cardinality(v_free_courts);
      v_court := v_free_courts[i];
      begin
        update public.session_games
        set status = 'called', court_no = v_court, called_at = now(),
            recall_notified_at = null, overtime_notified_at = null, updated_at = now()
        where id = r.id and status = 'queued';
        if found then
          v_assigned := v_assigned + 1;
          i := i + 1;
          perform public._bm_enqueue_players(
            v_sess.club_id,
            public._bm_game_participants(r.team1, r.team2),
            'bm.called',
            'notif.bm.called.title',
            'notif.bm.called.body',
            jsonb_build_object(
              'court_no', v_court,
              'session_id', p_session_id,
              'game_id', r.id
            ),
            '/session/' || p_session_id::text,
            'bm.called:' || r.id::text,
            null
          );
        end if;
      exception when unique_violation then
        null;
      end;
    end loop;
  end if;

  update public.play_sessions
  set state_version = state_version + 1
  where id = p_session_id;

  return jsonb_build_object(
    'created', v_created,
    'assigned', v_assigned,
    'discarded_count', v_discarded,
    'discarded', false
  );
end;
$$;

revoke all on function public.apply_session_dispatch(uuid, jsonb, bigint)
  from public, anon, authenticated;
grant execute on function public.apply_session_dispatch(uuid, jsonb, bigint) to service_role;

-- ══════════════════════════════════════════════════════════════
-- 5. update_score / confirm_format_change / edit_locked_game → bm.edited
-- ══════════════════════════════════════════════════════════════

create or replace function public.confirm_format_change(p_game_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.session_games%rowtype;
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
  v_parts uuid[];
  v_opp uuid[];
begin
  select * into v_game from public.session_games where id = p_game_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v_sess from public.play_sessions where id = v_game.session_id;
  v_uid := public._bm_require_member(v_sess.club_id);
  if v_game.pending_format is null then raise exception 'INVALID_STATE' using errcode = 'P0001'; end if;
  if v_game.pending_format_by = v_uid then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  v_parts := public._bm_game_participants(v_game.team1, v_game.team2);
  if not (v_uid = any (v_parts)) and not public.is_club_admin(v_sess.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_game.pending_format_by = any (v_game.team1) then v_opp := v_game.team2; else v_opp := v_game.team1; end if;
  if not public.is_club_admin(v_sess.club_id) and not (v_uid = any (v_opp)) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  insert into public.session_game_edits (game_id, edited_by, before, after, reason)
  values (p_game_id, v_uid, jsonb_build_object('format', v_game.format),
          jsonb_build_object('format', v_game.pending_format), 'format_confirm');
  update public.session_games
  set format = pending_format, pending_format = null, pending_format_by = null,
      updated_by = v_uid, updated_at = now()
  where id = p_game_id;
  perform public._bm_notify_edited(
    v_sess.club_id, v_game.session_id, p_game_id,
    v_game.team1, v_game.team2, v_uid, v_game.court_no
  );
end;
$$;

create or replace function public.update_score(p_game_id uuid, p_scores jsonb, p_format jsonb default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.session_games%rowtype;
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
  v_before jsonb;
  v_has_score boolean;
  v_score_changed boolean;
begin
  select * into v_game from public.session_games where id = p_game_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v_sess from public.play_sessions where id = v_game.session_id for update;
  v_uid := public._bm_require_member(v_sess.club_id);
  if not public._bm_can_edit_game(v_sess, v_game, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_game.status not in ('playing', 'finished') then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if p_scores is null or jsonb_typeof(p_scores) <> 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  v_before := jsonb_build_object('scores', v_game.scores, 'format', v_game.format);
  v_has_score := jsonb_array_length(coalesce(v_game.scores, '[]'::jsonb)) > 0;
  if p_format is not null and p_format <> 'null'::jsonb and p_format is distinct from v_game.format then
    if not public._bm_validate_formats(jsonb_build_array(p_format)) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if not v_has_score then
      v_game.format := p_format;
      v_game.pending_format := null;
      v_game.pending_format_by := null;
    else
      update public.session_games
      set pending_format = p_format, pending_format_by = v_uid,
          updated_by = v_uid, updated_at = now()
      where id = p_game_id;
      return;
    end if;
  end if;
  v_score_changed := p_scores is distinct from v_game.scores
    or v_game.format is distinct from (v_before->'format');
  insert into public.session_game_edits (game_id, edited_by, before, after, reason)
  values (p_game_id, v_uid, v_before, jsonb_build_object('scores', p_scores, 'format', v_game.format), null);
  update public.session_games
  set scores = p_scores, format = v_game.format, updated_by = v_uid, updated_at = now()
  where id = p_game_id;
  if v_score_changed then
    perform public._bm_notify_edited(
      v_sess.club_id, v_game.session_id, p_game_id,
      v_game.team1, v_game.team2, v_uid, v_game.court_no
    );
  end if;
end;
$$;

create or replace function public.edit_locked_game(p_game_id uuid, p_scores jsonb, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.session_games%rowtype;
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
begin
  select * into v_game from public.session_games where id = p_game_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v_sess from public.play_sessions where id = v_game.session_id;
  v_uid := public._bm_require_admin(v_sess.club_id);
  if v_sess.locked_at is null and v_sess.status = 'open' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_scores is null or jsonb_typeof(p_scores) <> 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  insert into public.session_game_edits (game_id, edited_by, before, after, reason)
  values (p_game_id, v_uid, jsonb_build_object('scores', v_game.scores),
          jsonb_build_object('scores', p_scores), p_reason);
  update public.session_games
  set scores = p_scores, updated_by = v_uid, updated_at = now()
  where id = p_game_id;
  perform public._bm_notify_edited(
    v_sess.club_id, v_game.session_id, p_game_id,
    v_game.team1, v_game.team2, v_uid, v_game.court_no
  );
end;
$$;
