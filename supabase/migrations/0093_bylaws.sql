-- T-064: 회칙 작성·이력 (FR-F01~F03, F07, 04_DATA_MODEL §8, 05_API §2.6)
-- 번호 0093: main 마지막은 0092_team_sheet_reveal. 투표·동의는 T-065.
-- 붙여넣기 파서는 packages/core/src/bylaws/parse.ts 와 같은 규칙.
-- 투표·동의 테이블은 T-065.

-- ── 테이블 ────────────────────────────────────────────────

create table public.bylaw_versions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  version_no int not null check (version_no >= 1),
  status text not null check (status in ('draft','proposed','active','superseded','rejected')),
  reason text,
  effective_at timestamptz,
  created_by uuid not null references public.profiles,
  created_at timestamptz not null default now(),
  unique (club_id, version_no)
);
comment on table public.bylaw_versions is '회칙 버전 (FR-F01, FR-F03)';

create unique index one_active_bylaw on public.bylaw_versions (club_id) where status = 'active';
create index bylaw_versions_club_idx on public.bylaw_versions (club_id, created_at desc);

create table public.bylaw_articles (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.bylaw_versions on delete cascade,
  chapter text,
  ord int not null check (ord >= 1),
  number text not null check (char_length(number) between 1 and 20),
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 8000),
  linked_setting text,
  search_tsv tsvector generated always as (to_tsvector('simple', title || ' ' || body)) stored
);
comment on table public.bylaw_articles is '회칙 조항 (FR-F01). 검색은 search_tsv (FR-F07)';

create index bylaw_articles_version_ord_idx on public.bylaw_articles (version_id, ord);
create index bylaw_articles_tsv_idx on public.bylaw_articles using gin (search_tsv);

-- ── RLS · grant (04 §12 P1·P2) ────────────────────────────
-- 쓰기는 RPC만. 회원은 draft가 아닌 버전 읽기, 운영진은 draft도 읽기.

alter table public.bylaw_versions enable row level security;
alter table public.bylaw_articles enable row level security;

create policy bylaw_versions_select on public.bylaw_versions
  for select to authenticated
  using (
    public.is_club_member(club_id)
    and (status <> 'draft' or public.is_club_admin(club_id))
  );

create policy bylaw_articles_select on public.bylaw_articles
  for select to authenticated
  using (
    exists (
      select 1 from public.bylaw_versions v
      where v.id = version_id
        and public.is_club_member(v.club_id)
        and (v.status <> 'draft' or public.is_club_admin(v.club_id))
    )
  );

revoke all on table public.bylaw_versions from public, anon, authenticated;
revoke all on table public.bylaw_articles from public, anon, authenticated;
grant select on table public.bylaw_versions to authenticated;
grant select on table public.bylaw_articles to authenticated;

-- ── 파서 (core parse.ts 와 같은 패턴) ─────────────────────

create or replace function public.parse_bylaw_text(p_text text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_src text := replace(replace(coalesce(p_text, ''), E'\r\n', E'\n'), E'\r', E'\n');
  v_lines text[];
  v_line text;
  v_chapter text;
  v_articles jsonb := '[]'::jsonb;
  v_warnings jsonb := '[]'::jsonb;
  v_cur_n int;
  v_cur_title text;
  v_cur_body text;
  v_cur_chapter text;
  v_ch text[];
  v_art text[];
  v_n int;
  v_seen int[] := array[]::int[];
  v_max int := 0;
  v_i int;
  v_cnt int;
begin
  if v_src = '' then
    return jsonb_build_object('articles', '[]'::jsonb, 'warnings', '[]'::jsonb);
  end if;
  v_lines := string_to_array(v_src, E'\n');

  foreach v_line in array v_lines loop
    v_line := btrim(v_line);
    if v_line = '' then
      if v_cur_n is not null and coalesce(v_cur_body, '') <> '' then
        v_cur_body := v_cur_body || E'\n';
      end if;
      continue;
    end if;

    v_ch := regexp_match(v_line, '^제\s*([0-9]+)\s*장(?:\s+(.*))?$');
    if v_ch is not null then
      if v_cur_n is not null then
        v_articles := v_articles || jsonb_build_array(jsonb_build_object(
          'chapter', v_cur_chapter,
          'ord', jsonb_array_length(v_articles) + 1,
          'number', '제' || v_cur_n::text || '조',
          'title', coalesce(v_cur_title, ''),
          'body', btrim(coalesce(v_cur_body, ''))
        ));
        v_cur_n := null;
      end if;
      v_chapter := '제' || v_ch[1] || '장'
        || case when nullif(btrim(coalesce(v_ch[2], '')), '') is null then ''
                else ' ' || btrim(v_ch[2]) end;
      continue;
    end if;

    v_art := regexp_match(v_line, '^제\s*([0-9]+)\s*조(?:\s*\(([^)]*)\))?(?:\s*(.*))?$');
    if v_art is not null then
      if v_cur_n is not null then
        v_articles := v_articles || jsonb_build_array(jsonb_build_object(
          'chapter', v_cur_chapter,
          'ord', jsonb_array_length(v_articles) + 1,
          'number', '제' || v_cur_n::text || '조',
          'title', coalesce(v_cur_title, ''),
          'body', btrim(coalesce(v_cur_body, ''))
        ));
      end if;
      v_cur_n := v_art[1]::int;
      v_cur_title := btrim(coalesce(v_art[2], ''));
      v_cur_body := btrim(coalesce(v_art[3], ''));
      v_cur_chapter := v_chapter;
      continue;
    end if;

    if v_cur_n is not null then
      if coalesce(v_cur_body, '') = '' then
        v_cur_body := v_line;
      else
        v_cur_body := v_cur_body || E'\n' || v_line;
      end if;
    end if;
  end loop;

  if v_cur_n is not null then
    v_articles := v_articles || jsonb_build_array(jsonb_build_object(
      'chapter', v_cur_chapter,
      'ord', jsonb_array_length(v_articles) + 1,
      'number', '제' || v_cur_n::text || '조',
      'title', coalesce(v_cur_title, ''),
      'body', btrim(coalesce(v_cur_body, ''))
    ));
  end if;

  for v_i in 0 .. jsonb_array_length(v_articles) - 1 loop
    v_n := regexp_replace(v_articles->v_i->>'number', '[^0-9]', '', 'g')::int;
    if v_n > v_max then v_max := v_n; end if;
    v_seen := array_append(v_seen, v_n);
    if coalesce(v_articles->v_i->>'title', '') = '' then
      v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
        'code', 'missing_title', 'articleNumber', v_articles->v_i->>'number'
      ));
    end if;
    if coalesce(v_articles->v_i->>'body', '') = '' then
      v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
        'code', 'empty_body', 'articleNumber', v_articles->v_i->>'number'
      ));
    end if;
  end loop;

  for v_n in 1 .. v_max loop
    select count(*)::int into v_cnt from unnest(v_seen) s(n) where n = v_n;
    if v_cnt = 0 then
      v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
        'code', 'missing_number', 'articleNumber', '제' || v_n::text || '조'
      ));
    elsif v_cnt > 1 then
      v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
        'code', 'duplicate_number', 'articleNumber', '제' || v_n::text || '조'
      ));
    end if;
  end loop;

  return jsonb_build_object('articles', v_articles, 'warnings', v_warnings);
end;
$$;

-- ── RPC ───────────────────────────────────────────────────

create or replace function public.save_bylaw_draft(
  p_club_id uuid,
  p_articles jsonb,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_no int;
  v_item jsonb;
  v_ord int := 0;
  v_number text;
  v_title text;
  v_body text;
  v_chapter text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_articles is null or jsonb_typeof(p_articles) <> 'array' or jsonb_array_length(p_articles) < 1
     or jsonb_array_length(p_articles) > 200 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select id, version_no into v_id, v_no
  from public.bylaw_versions
  where club_id = p_club_id and status = 'draft'
  order by version_no desc
  limit 1;

  if v_id is null then
    select coalesce(max(version_no), 0) + 1 into v_no
    from public.bylaw_versions
    where club_id = p_club_id;
    insert into public.bylaw_versions (club_id, version_no, status, reason, created_by)
    values (p_club_id, v_no, 'draft', nullif(btrim(coalesce(p_reason, '')), ''), v_uid)
    returning id into v_id;
  else
    update public.bylaw_versions
    set reason = nullif(btrim(coalesce(p_reason, '')), ''),
        created_by = v_uid
    where id = v_id;
    delete from public.bylaw_articles where version_id = v_id;
  end if;

  for v_item in select value from jsonb_array_elements(p_articles)
  loop
    v_ord := v_ord + 1;
    v_number := nullif(btrim(coalesce(v_item->>'number', '')), '');
    v_title := nullif(btrim(coalesce(v_item->>'title', '')), '');
    v_body := nullif(btrim(coalesce(v_item->>'body', '')), '');
    v_chapter := nullif(btrim(coalesce(v_item->>'chapter', '')), '');
    if v_number is null or v_title is null or v_body is null then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if char_length(v_number) > 20 or char_length(v_title) > 80 or char_length(v_body) > 8000 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    insert into public.bylaw_articles (
      version_id, chapter, ord, number, title, body, linked_setting
    ) values (
      v_id,
      v_chapter,
      coalesce(nullif(v_item->>'ord', '')::int, v_ord),
      v_number,
      v_title,
      v_body,
      nullif(btrim(coalesce(v_item->>'linked_setting', '')), '')
    );
  end loop;

  return v_id;
end;
$$;

create or replace function public.activate_bylaw(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.bylaw_versions%rowtype;
  v_count int;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_version_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_row from public.bylaw_versions where id = p_version_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_row.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_row.status not in ('draft', 'proposed') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select count(*)::int into v_count from public.bylaw_articles where version_id = p_version_id;
  if v_count < 1 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  update public.bylaw_versions
  set status = 'superseded'
  where club_id = v_row.club_id and status = 'active' and id <> p_version_id;

  update public.bylaw_versions
  set status = 'active',
      effective_at = public.app_now()
  where id = p_version_id;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (
    v_row.club_id, v_uid, 'bylaw.amend', p_version_id::text,
    jsonb_build_object('version_no', v_row.version_no, 'reason', v_row.reason)
  );

  perform public.enqueue_club_notification(
    v_row.club_id,
    'bylaws.amended',
    'notif.bylaws.amended.title',
    'notif.bylaws.amended.body',
    jsonb_build_object('version_no', v_row.version_no),
    '/bylaws/history',
    'bylaws.amended:' || p_version_id::text
  );
end;
$$;

create or replace function public.get_club_bylaw(p_club_id uuid, p_version_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean;
  v_ver public.bylaw_versions%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  v_admin := public.is_club_admin(p_club_id);

  if p_version_id is not null then
    select * into v_ver from public.bylaw_versions
    where id = p_version_id and club_id = p_club_id;
  else
    select * into v_ver from public.bylaw_versions
    where club_id = p_club_id and status = 'active';
  end if;

  if not found then
    return jsonb_build_object('version', null, 'articles', '[]'::jsonb);
  end if;
  if v_ver.status = 'draft' and not v_admin then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'version', jsonb_build_object(
      'id', v_ver.id,
      'club_id', v_ver.club_id,
      'version_no', v_ver.version_no,
      'status', v_ver.status,
      'reason', v_ver.reason,
      'effective_at', v_ver.effective_at,
      'created_at', v_ver.created_at
    ),
    'articles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'chapter', a.chapter,
        'ord', a.ord,
        'number', a.number,
        'title', a.title,
        'body', a.body
      ) order by a.ord)
      from public.bylaw_articles a
      where a.version_id = v_ver.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.list_bylaw_versions(p_club_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  v_admin := public.is_club_admin(p_club_id);

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', v.id,
      'version_no', v.version_no,
      'status', v.status,
      'reason', v.reason,
      'effective_at', v.effective_at,
      'created_at', v.created_at
    ) order by v.version_no desc)
    from public.bylaw_versions v
    where v.club_id = p_club_id
      and (v_admin or v.status <> 'draft')
  ), '[]'::jsonb);
end;
$$;

create or replace function public.search_bylaws(p_club_id uuid, p_query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_q text := btrim(coalesce(p_query, ''));
  v_active uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if char_length(v_q) > 80 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_q = '' then
    return '[]'::jsonb;
  end if;

  select id into v_active
  from public.bylaw_versions
  where club_id = p_club_id and status = 'active';
  if v_active is null then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(x.obj order by x.ord)
    from (
      select
        a.ord,
        jsonb_build_object(
          'id', a.id,
          'number', a.number,
          'title', a.title,
          'chapter', a.chapter,
          'snippet', left(a.body, 140)
        ) as obj
      from public.bylaw_articles a
      where a.version_id = v_active
        and (
          a.search_tsv @@ plainto_tsquery('simple', v_q)
          or a.title ilike '%' || v_q || '%'
          or a.number ilike '%' || v_q || '%'
          or a.body ilike '%' || v_q || '%'
        )
    ) x
  ), '[]'::jsonb);
end;
$$;

-- 회칙 조항 공유: 시행 중인 조의 제목·본문 (WEB-03 / FR-F07)
create or replace function public.preview_bylaw(p_club_id uuid, p_article text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_club public.clubs%rowtype;
  v_count int;
  v_article text := nullif(trim(coalesce(p_article, '')), '');
  v_digits text;
  v_number text;
  v_row public.bylaw_articles%rowtype;
begin
  if p_club_id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  select * into v_club from public.clubs where id = p_club_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if not public._share_allowed(p_club_id) then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'SHARE_DISABLED',
      'club', jsonb_build_object(
        'id', v_club.id,
        'name', v_club.name,
        'sport', v_club.sport
      )
    );
  end if;

  select count(*)::int into v_count
  from public.club_members
  where club_id = p_club_id and status = 'active';

  if v_article is not null then
    v_digits := regexp_replace(v_article, '[^0-9]', '', 'g');
    if v_digits <> '' then
      v_number := '제' || v_digits || '조';
      select a.* into v_row
      from public.bylaw_articles a
      join public.bylaw_versions v on v.id = a.version_id
      where v.club_id = p_club_id and v.status = 'active' and a.number = v_number
      order by a.ord
      limit 1;
    end if;
  end if;

  if v_row.id is not null then
    return jsonb_build_object(
      'allowed', true,
      'club', public._share_club_json(v_club, v_count),
      'article', jsonb_build_object(
        'ref', v_row.number,
        'title', v_row.title,
        'body', v_row.body
      ),
      'content_available', true
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'club', public._share_club_json(v_club, v_count),
    'article', case
      when v_article is null then null
      else jsonb_build_object('ref', v_article, 'title', null, 'body', null)
    end,
    'content_available', false
  );
end;
$$;

revoke all on function public.parse_bylaw_text(text) from public, anon, authenticated;
revoke all on function public.save_bylaw_draft(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.activate_bylaw(uuid) from public, anon, authenticated;
revoke all on function public.get_club_bylaw(uuid, uuid) from public, anon, authenticated;
revoke all on function public.list_bylaw_versions(uuid) from public, anon, authenticated;
revoke all on function public.search_bylaws(uuid, text) from public, anon, authenticated;
revoke all on function public.preview_bylaw(uuid, text) from public, anon, authenticated;

grant execute on function public.parse_bylaw_text(text) to authenticated;
grant execute on function public.save_bylaw_draft(uuid, jsonb, text) to authenticated;
grant execute on function public.activate_bylaw(uuid) to authenticated;
grant execute on function public.get_club_bylaw(uuid, uuid) to authenticated;
grant execute on function public.list_bylaw_versions(uuid) to authenticated;
grant execute on function public.search_bylaws(uuid, text) to authenticated;
grant execute on function public.preview_bylaw(uuid, text) to anon, authenticated;

-- ── 계정 병합: bylaw_versions.created_by ──────────────────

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
    ('bylaw_versions', 'created_by')
$$;

revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;
