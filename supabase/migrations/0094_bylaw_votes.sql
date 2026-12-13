-- T-065: 회칙 개정 투표·동의 (FR-F04~F06, FLOW-09, 04_DATA_MODEL §8, 05_API §2.6)
-- 테이블·RPC는 이 마이그레이션. 쓰기는 RPC만. 가결 마감은 close_due_bylaw_votes + pg_cron.

create table public.bylaw_votes (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  proposal_version_id uuid not null references public.bylaw_versions,
  opens_at timestamptz not null default now(),
  closes_at timestamptz not null,
  pass_ratio numeric not null default 0.5
    check (pass_ratio >= 0 and pass_ratio <= 1),
  quorum_ratio numeric not null default 0.0
    check (quorum_ratio >= 0 and quorum_ratio <= 1),
  status public.vote_status not null default 'open',
  result jsonb,
  constraint bylaw_votes_closes_after_opens check (closes_at > opens_at)
);
comment on table public.bylaw_votes is '회칙 개정 투표 (FR-F05). 쓰기는 open_bylaw_vote·cast_bylaw_ballot·close_due_bylaw_votes RPC만';

create unique index one_open_bylaw_vote on public.bylaw_votes (club_id) where status = 'open';
create index bylaw_votes_club_idx on public.bylaw_votes (club_id, opens_at desc);
create index bylaw_votes_due_idx on public.bylaw_votes (closes_at) where status = 'open';

create table public.bylaw_ballots (
  vote_id uuid not null references public.bylaw_votes on delete cascade,
  user_id uuid not null references public.profiles,
  choice text not null check (choice in ('yes', 'no')),
  cast_at timestamptz not null default now(),
  primary key (vote_id, user_id)
);
comment on table public.bylaw_ballots is '회칙 투표 표 (FR-F05). 읽기는 본인 표만. 집계는 get_bylaw_vote_result. 쓰기는 cast_bylaw_ballot RPC만';

create table public.bylaw_consents (
  club_id uuid not null references public.clubs on delete cascade,
  user_id uuid not null references public.profiles,
  version_id uuid not null references public.bylaw_versions,
  consented_at timestamptz not null default now(),
  primary key (club_id, user_id, version_id)
);
comment on table public.bylaw_consents is '회칙 동의 (FR-F04, F06). 쓰기는 consent_bylaw·accept_invite RPC만';

create index bylaw_consents_version_idx on public.bylaw_consents (version_id);

alter table public.bylaw_votes enable row level security;
alter table public.bylaw_ballots enable row level security;
alter table public.bylaw_consents enable row level security;

create policy bylaw_votes_select on public.bylaw_votes
  for select using (public.is_club_member(club_id));

create policy bylaw_ballots_select on public.bylaw_ballots
  for select using (user_id = auth.uid());

create policy bylaw_consents_select on public.bylaw_consents
  for select using (public.is_club_member(club_id));

revoke all on table public.bylaw_votes from public, anon, authenticated;
revoke all on table public.bylaw_ballots from public, anon, authenticated;
revoke all on table public.bylaw_consents from public, anon, authenticated;
grant select on table public.bylaw_votes to authenticated;
grant select on table public.bylaw_ballots to authenticated;
grant select on table public.bylaw_consents to authenticated;

-- ── 집계 (packages/core tallyBylawVote 와 같음) ──────────
create or replace function public._tally_bylaw_vote(
  p_members int,
  p_yes int,
  p_no int,
  p_pass numeric,
  p_quorum numeric
)
returns jsonb
language sql
immutable
parallel safe
set search_path = public
as $$
  select jsonb_build_object(
    'yes', p_yes,
    'no', p_no,
    'voted', p_yes + p_no,
    'members', p_members,
    'yes_ratio', case when (p_yes + p_no) <= 0 then 0::numeric
                      else p_yes::numeric / (p_yes + p_no) end,
    'turnout', case when p_members <= 0 then 0::numeric
                    else (p_yes + p_no)::numeric / p_members end,
    'pass_ratio', p_pass,
    'quorum_ratio', p_quorum,
    'passed', (p_yes + p_no) > 0
      and (case when p_members <= 0 then 0::numeric
                else (p_yes + p_no)::numeric / p_members end) >= p_quorum
      and (case when (p_yes + p_no) <= 0 then 0::numeric
                else p_yes::numeric / (p_yes + p_no) end) >= p_pass
  );
$$;

revoke all on function public._tally_bylaw_vote(integer, integer, integer, numeric, numeric)
  from public, anon, authenticated;

create or replace function public._activate_bylaw(p_version_id uuid, p_actor uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.bylaw_versions%rowtype;
  v_count int;
begin
  select * into v_row from public.bylaw_versions where id = p_version_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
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
    v_row.club_id, p_actor, 'bylaw.amend', p_version_id::text,
    jsonb_build_object('version_no', v_row.version_no, 'reason', v_row.reason)
  );

  if p_actor is not null then
    insert into public.bylaw_consents (club_id, user_id, version_id)
    values (v_row.club_id, p_actor, p_version_id)
    on conflict (club_id, user_id, version_id) do nothing;
  end if;

  perform public.enqueue_club_notification(
    v_row.club_id,
    'bylaws.amended',
    'notif.bylaws.amended.title',
    'notif.bylaws.amended.body',
    jsonb_build_object('version_no', v_row.version_no),
    '/bylaws/consent',
    'bylaws.amended:' || p_version_id::text
  );
end;
$$;

revoke all on function public._activate_bylaw(uuid, uuid) from public, anon, authenticated;

create or replace function public.activate_bylaw(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.bylaw_versions%rowtype;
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
  if exists (
    select 1 from public.bylaw_votes v
    where v.proposal_version_id = p_version_id and v.status = 'open'
  ) then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  perform public._activate_bylaw(p_version_id, v_uid);
end;
$$;

create or replace function public.open_bylaw_vote(
  p_version_id uuid,
  p_closes_at timestamptz,
  p_pass_ratio numeric default 0.5,
  p_quorum_ratio numeric default 0.0
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.bylaw_versions%rowtype;
  v_now timestamptz := public.app_now();
  v_id uuid;
  v_pass numeric := coalesce(p_pass_ratio, 0.5);
  v_quorum numeric := coalesce(p_quorum_ratio, 0.0);
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_version_id is null or p_closes_at is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_pass < 0 or v_pass > 1 or v_quorum < 0 or v_quorum > 1 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_closes_at <= v_now then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_row from public.bylaw_versions where id = p_version_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_row.club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_row.status not in ('draft', 'proposed') then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.bylaw_articles where version_id = p_version_id) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.bylaw_votes v
    where v.club_id = v_row.club_id and v.status = 'open'
  ) then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  update public.bylaw_versions set status = 'proposed' where id = p_version_id;

  insert into public.bylaw_votes (
    club_id, proposal_version_id, opens_at, closes_at, pass_ratio, quorum_ratio, status
  ) values (
    v_row.club_id, p_version_id, v_now, p_closes_at, v_pass, v_quorum, 'open'
  ) returning id into v_id;

  perform public.enqueue_club_notification(
    v_row.club_id,
    'bylaws.vote_opened',
    'notif.bylaws.voteOpened.title',
    'notif.bylaws.voteOpened.body',
    jsonb_build_object('version_no', v_row.version_no),
    '/bylaws/vote/' || v_id::text,
    'bylaws.vote_opened:' || v_id::text
  );

  return v_id;
end;
$$;

create or replace function public.close_due_bylaw_votes()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vote public.bylaw_votes%rowtype;
  v_members int;
  v_yes int;
  v_no int;
  v_result jsonb;
  v_count int := 0;
  v_now timestamptz := public.app_now();
begin
  for v_vote in
    select * from public.bylaw_votes
    where status = 'open' and closes_at <= v_now
    for update skip locked
  loop
    select count(*)::int into v_members
    from public.club_members
    where club_id = v_vote.club_id and status = 'active';

    select
      count(*) filter (where choice = 'yes')::int,
      count(*) filter (where choice = 'no')::int
    into v_yes, v_no
    from public.bylaw_ballots
    where vote_id = v_vote.id;

    v_result := public._tally_bylaw_vote(
      v_members, coalesce(v_yes, 0), coalesce(v_no, 0),
      v_vote.pass_ratio, v_vote.quorum_ratio
    );

    if (v_result->>'passed')::boolean then
      update public.bylaw_votes
      set status = 'passed', result = v_result
      where id = v_vote.id;
      perform public._activate_bylaw(v_vote.proposal_version_id, null);
    else
      update public.bylaw_votes
      set status = 'rejected', result = v_result
      where id = v_vote.id;
      update public.bylaw_versions
      set status = 'rejected'
      where id = v_vote.proposal_version_id and status = 'proposed';
      perform public.enqueue_club_notification(
        v_vote.club_id,
        'bylaws.vote_rejected',
        'notif.bylaws.voteRejected.title',
        'notif.bylaws.voteRejected.body',
        jsonb_build_object('yes', v_result->'yes', 'no', v_result->'no'),
        '/bylaws/vote/' || v_vote.id::text,
        'bylaws.vote_rejected:' || v_vote.id::text
      );
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.close_due_bylaw_votes() from public, anon, authenticated;
grant execute on function public.close_due_bylaw_votes() to service_role;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule(j.jobid)
      from cron.job j
      where j.jobname = 'close-due-bylaw-votes-every-15m';
    exception
      when others then
        null;
    end;
    perform cron.schedule(
      'close-due-bylaw-votes-every-15m',
      '*/15 * * * *',
      $job$select public.close_due_bylaw_votes()$job$
    );
  end if;
exception
  when others then
    null;
end;
$cron$;

create or replace function public.cast_bylaw_ballot(p_vote_id uuid, p_choice text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_vote public.bylaw_votes%rowtype;
  v_now timestamptz := public.app_now();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_vote_id is null or p_choice not in ('yes', 'no') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_vote from public.bylaw_votes where id = p_vote_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_vote.club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.club_members
    where club_id = v_vote.club_id and user_id = v_uid and status = 'active'
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if v_vote.status <> 'open' or v_vote.closes_at <= v_now then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  insert into public.bylaw_ballots (vote_id, user_id, choice, cast_at)
  values (p_vote_id, v_uid, p_choice, v_now)
  on conflict (vote_id, user_id) do update
    set choice = excluded.choice,
        cast_at = excluded.cast_at;
end;
$$;

create or replace function public.consent_bylaw(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.bylaw_versions%rowtype;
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
  if not public.is_club_member(v_row.club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_row.status <> 'active' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.club_members
    where club_id = v_row.club_id and user_id = v_uid and status = 'active'
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  insert into public.bylaw_consents (club_id, user_id, version_id)
  values (v_row.club_id, v_uid, p_version_id)
  on conflict (club_id, user_id, version_id) do nothing;
end;
$$;

create or replace function public.get_bylaw_vote_result(p_vote_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_vote public.bylaw_votes%rowtype;
  v_members int;
  v_yes int;
  v_no int;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_vote_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_vote from public.bylaw_votes where id = p_vote_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_vote.club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select count(*)::int into v_members
  from public.club_members
  where club_id = v_vote.club_id and status = 'active';

  select
    count(*) filter (where choice = 'yes')::int,
    count(*) filter (where choice = 'no')::int
  into v_yes, v_no
  from public.bylaw_ballots
  where vote_id = v_vote.id;

  return public._tally_bylaw_vote(
    v_members, coalesce(v_yes, 0), coalesce(v_no, 0),
    v_vote.pass_ratio, v_vote.quorum_ratio
  );
end;
$$;

revoke all on function public.get_bylaw_vote_result(uuid) from public, anon, authenticated;
grant execute on function public.get_bylaw_vote_result(uuid) to authenticated;

revoke all on function public.open_bylaw_vote(uuid, timestamptz, numeric, numeric)
  from public, anon, authenticated;
revoke all on function public.cast_bylaw_ballot(uuid, text)
  from public, anon, authenticated;
revoke all on function public.consent_bylaw(uuid)
  from public, anon, authenticated;
revoke all on function public.activate_bylaw(uuid)
  from public, anon, authenticated;

grant execute on function public.open_bylaw_vote(uuid, timestamptz, numeric, numeric) to authenticated;
grant execute on function public.cast_bylaw_ballot(uuid, text) to authenticated;
grant execute on function public.consent_bylaw(uuid) to authenticated;
grant execute on function public.activate_bylaw(uuid) to authenticated;


-- ── preview_invite: 회칙 요약 (05_API preview_invite bylaw_summary) ──
create or replace function public.preview_invite(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.invites%rowtype;
  v_club public.clubs%rowtype;
  v_settings public.club_settings%rowtype;
  v_count int;
  v_now timestamptz := public._share_now();
  v_next jsonb;
  v_ver public.bylaw_versions%rowtype;
  v_articles jsonb;
begin
  select * into v_invite from public.invites where code = upper(p_code);
  if not found then
    raise exception 'INVITE_INVALID' using errcode = 'P0001';
  end if;
  if v_invite.revoked_at is not null
     or (v_invite.expires_at is not null and v_invite.expires_at < v_now)
     or (v_invite.max_uses is not null and v_invite.used_count >= v_invite.max_uses)
  then
    raise exception 'INVITE_INVALID' using errcode = 'P0001';
  end if;

  select * into v_club from public.clubs where id = v_invite.club_id;
  select * into v_settings from public.club_settings where club_id = v_invite.club_id;
  if v_settings.operation_mode = 'roster' then
    raise exception 'INVITE_INVALID' using errcode = 'P0001';
  end if;

  select count(*)::int into v_count
  from public.club_members
  where club_id = v_invite.club_id and status = 'active';

  select jsonb_build_object(
    'title', e.title,
    'starts_at', e.starts_at,
    'place_name', e.place_name,
    'kind', e.kind,
    'round_kind', e.round_kind
  )
  into v_next
  from public.events e
  where e.club_id = v_invite.club_id
    and e.cancelled_at is null
    and e.starts_at >= v_now
  order by e.starts_at
  limit 1;

  select * into v_ver
  from public.bylaw_versions
  where club_id = v_invite.club_id and status = 'active';

  if found then
    select coalesce(jsonb_agg(jsonb_build_object(
      'number', a.number,
      'title', a.title,
      'body', a.body
    ) order by a.ord), '[]'::jsonb)
    into v_articles
    from public.bylaw_articles a
    where a.version_id = v_ver.id;
  end if;

  return jsonb_build_object(
    'code', v_invite.code,
    'club', jsonb_build_object(
      'id', v_club.id,
      'name', v_club.name,
      'sport', v_club.sport,
      'region', v_club.region,
      'emblem_path', v_club.emblem_path,
      'intro', v_club.intro
    ),
    'member_count', v_count,
    'requires_bylaw_consent', v_settings.require_bylaw_consent,
    'require_real_name', v_settings.require_real_name,
    'join_mode', v_settings.join_mode,
    'expires_at', v_invite.expires_at,
    'next_event', v_next,
    'bylaw_summary', case when v_ver.id is null then null else jsonb_build_object(
      'version_id', v_ver.id,
      'version_no', v_ver.version_no,
      'articles', coalesce(v_articles, '[]'::jsonb)
    ) end
  );
end;
$$;

create or replace function public.accept_invite(
  p_code text,
  p_display_name text default null,
  p_bylaw_version_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_invite public.invites%rowtype;
  v_settings public.club_settings%rowtype;
  v_member public.club_members%rowtype;
  v_status public.member_status;
  v_restored boolean := false;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_invite from public.invites where code = upper(p_code) for update;
  if not found
     or v_invite.revoked_at is not null
     or (v_invite.expires_at is not null and v_invite.expires_at < now())
     or (v_invite.max_uses is not null and v_invite.used_count >= v_invite.max_uses)
  then
    raise exception 'INVITE_INVALID' using errcode = 'P0001';
  end if;

  select * into v_settings from public.club_settings where club_id = v_invite.club_id;
  if v_settings.operation_mode = 'roster' then
    raise exception 'INVITE_INVALID' using errcode = 'P0001';
  end if;
  if v_settings.require_real_name and (p_display_name is null or char_length(trim(p_display_name)) < 1) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_settings.require_bylaw_consent then
    if p_bylaw_version_id is null then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from public.bylaw_versions v
      where v.id = p_bylaw_version_id
        and v.club_id = v_invite.club_id
        and v.status = 'active'
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  select * into v_member
  from public.club_members
  where club_id = v_invite.club_id and user_id = v_uid;

  if found and v_member.status = 'active' then
    return jsonb_build_object('club_id', v_invite.club_id, 'status', 'active', 'restored', false);
  end if;
  if found and v_member.status = 'banned' and v_member.rejoin_blocked then
    raise exception 'REJOIN_BLOCKED' using errcode = 'P0001';
  end if;

  v_status := case when v_settings.join_mode = 'approval' then 'pending'::public.member_status
                   else 'active'::public.member_status end;

  if found then
    update public.club_members
    set status = v_status,
        role = case when role = 'owner' then role else 'member' end,
        display_name = coalesce(nullif(trim(p_display_name), ''), display_name),
        invited_via = v_invite.id,
        left_at = null,
        removed_by = null,
        removed_reason = null,
        joined_at = now()
    where club_id = v_invite.club_id and user_id = v_uid;
    v_restored := true;
  else
    insert into public.club_members (
      club_id, user_id, role, status, display_name, invited_via
    ) values (
      v_invite.club_id, v_uid, 'member', v_status,
      nullif(trim(p_display_name), ''), v_invite.id
    );
  end if;

  update public.invites set used_count = used_count + 1 where id = v_invite.id;

  if v_settings.require_bylaw_consent then
    insert into public.bylaw_consents (club_id, user_id, version_id)
    values (v_invite.club_id, v_uid, p_bylaw_version_id)
    on conflict (club_id, user_id, version_id) do nothing;
  end if;

  return jsonb_build_object(
    'club_id', v_invite.club_id,
    'status', v_status,
    'restored', v_restored
  );
end;
$$;


create or replace function public.update_club_settings(p_club_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.club_settings%rowtype;
  v_key text;
  v_allowed text[] := array[
    'join_mode','invite_policy','require_real_name','require_bylaw_consent','visibility','public_slug',
    'auto_confirm_hours','team_making_policy','jokgu_players','jokgu_sets_to_win',
    'jokgu_points_per_set','jokgu_deuce_cap','operation_mode','readonly_share',
    'golf_tee_interval_min','golf_split_min_groups','golf_course_labels',
    'bm_formats','bm_grades','bm_rules',
    'group_reveal_default','group_makers','match_chair_ids'
  ];
  v_interval int;
  v_split int;
  v_labels text[];
  v_formats jsonb;
  v_grades text[];
  v_rules jsonb;
  v_makers uuid[];
  v_chairs uuid[];
  v_reveal public.group_reveal_mode;
begin
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  for v_key in select jsonb_object_keys(p_patch) loop
    if not (v_key = any (v_allowed)) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end loop;

  if p_patch ? 'golf_tee_interval_min' then
    if jsonb_typeof(p_patch->'golf_tee_interval_min') <> 'number' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_interval := (p_patch->>'golf_tee_interval_min')::numeric;
    if v_interval::numeric <> (p_patch->>'golf_tee_interval_min')::numeric
       or v_interval not between 5 and 15 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'golf_split_min_groups' then
    if jsonb_typeof(p_patch->'golf_split_min_groups') <> 'number' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_split := (p_patch->>'golf_split_min_groups')::numeric;
    if v_split::numeric <> (p_patch->>'golf_split_min_groups')::numeric
       or v_split not between 2 and 30 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'golf_course_labels' then
    if jsonb_typeof(p_patch->'golf_course_labels') <> 'array'
       or jsonb_array_length(p_patch->'golf_course_labels') <> 2
       or exists (
         select 1 from jsonb_array_elements(p_patch->'golf_course_labels') e
         where jsonb_typeof(e) <> 'string'
       ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_labels := array(
      select btrim(x) from jsonb_array_elements_text(p_patch->'golf_course_labels') with ordinality as t(x, n)
      order by n
    );
    if char_length(v_labels[1]) not between 1 and 20 or char_length(v_labels[2]) not between 1 and 20 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'bm_formats' then
    v_formats := p_patch->'bm_formats';
    if not public._bm_validate_formats(v_formats) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_formats := (
      select jsonb_agg(
        jsonb_build_object(
          'id', btrim(e->>'id'),
          'label', btrim(e->>'label'),
          'points', (e->>'points')::int,
          'games_to_win', (e->>'games_to_win')::int,
          'deuce_cap', case
            when e ? 'deuce_cap' and e->'deuce_cap' is not null and jsonb_typeof(e->'deuce_cap') = 'number'
              then (e->>'deuce_cap')::int
            else null
          end
        )
        order by ord
      )
      from jsonb_array_elements(v_formats) with ordinality as t(e, ord)
    );
  end if;

  if p_patch ? 'bm_grades' then
    if jsonb_typeof(p_patch->'bm_grades') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_grades := array(
      select btrim(x) from jsonb_array_elements_text(p_patch->'bm_grades') with ordinality as t(x, n)
      order by n
    );
    if not public._bm_validate_grades(v_grades) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.member_grades mg
      where mg.club_id = p_club_id
        and not (mg.grade = any (v_grades))
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'bm_rules' then
    v_rules := p_patch->'bm_rules';
    if not public._bm_validate_rules(v_rules) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'group_reveal_default' then
    begin
      v_reveal := (p_patch->>'group_reveal_default')::public.group_reveal_mode;
    exception
      when invalid_text_representation then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end;
  end if;

  if p_patch ? 'group_makers' then
    if jsonb_typeof(p_patch->'group_makers') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    begin
      v_makers := array(
        select distinct x::uuid
        from jsonb_array_elements_text(p_patch->'group_makers') as t(x)
      );
    exception
      when invalid_text_representation then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end;
    if cardinality(v_makers) > 200 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from unnest(v_makers) as u
      where not exists (
        select 1 from public.club_members m
        where m.club_id = p_club_id and m.user_id = u and m.status = 'active'
      )
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'match_chair_ids' then
    if jsonb_typeof(p_patch->'match_chair_ids') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    begin
      v_chairs := array(
        select distinct x::uuid
        from jsonb_array_elements_text(p_patch->'match_chair_ids') as t(x)
      );
    exception
      when invalid_text_representation then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end;
    if cardinality(v_chairs) > 20 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from unnest(v_chairs) as u
      where not exists (
        select 1 from public.club_members m
        where m.club_id = p_club_id and m.user_id = u and m.status = 'active'
      )
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  update public.club_settings s
  set
    join_mode = coalesce(p_patch->>'join_mode', s.join_mode),
    invite_policy = coalesce(p_patch->>'invite_policy', s.invite_policy),
    require_real_name = coalesce((p_patch->>'require_real_name')::boolean, s.require_real_name),
    require_bylaw_consent = coalesce((p_patch->>'require_bylaw_consent')::boolean, s.require_bylaw_consent),
    visibility = coalesce(p_patch->>'visibility', s.visibility),
    public_slug = case when p_patch ? 'public_slug' then nullif(p_patch->>'public_slug','') else s.public_slug end,
    auto_confirm_hours = coalesce((p_patch->>'auto_confirm_hours')::int, s.auto_confirm_hours),
    team_making_policy = coalesce((p_patch->>'team_making_policy')::public.team_policy, s.team_making_policy),
    jokgu_players = coalesce((p_patch->>'jokgu_players')::int, s.jokgu_players),
    jokgu_sets_to_win = coalesce((p_patch->>'jokgu_sets_to_win')::int, s.jokgu_sets_to_win),
    jokgu_points_per_set = coalesce((p_patch->>'jokgu_points_per_set')::int, s.jokgu_points_per_set),
    jokgu_deuce_cap = case when p_patch ? 'jokgu_deuce_cap' then (p_patch->>'jokgu_deuce_cap')::int else s.jokgu_deuce_cap end,
    operation_mode = coalesce(p_patch->>'operation_mode', s.operation_mode),
    readonly_share = coalesce(p_patch->>'readonly_share', s.readonly_share),
    golf_tee_interval_min = coalesce(v_interval::smallint, s.golf_tee_interval_min),
    golf_split_min_groups = coalesce(v_split::smallint, s.golf_split_min_groups),
    golf_course_labels = coalesce(v_labels, s.golf_course_labels),
    bm_formats = coalesce(v_formats, s.bm_formats),
    bm_grades = coalesce(v_grades, s.bm_grades),
    bm_rules = coalesce(v_rules, s.bm_rules),
    group_reveal_default = coalesce(v_reveal, s.group_reveal_default),
    group_makers = coalesce(v_makers, s.group_makers),
    updated_at = now()
  where s.club_id = p_club_id
  returning * into v_row;

  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if p_patch ? 'match_chair_ids' then
    update public.club_members m
    set match_chair = (m.user_id = any (v_chairs))
    where m.club_id = p_club_id;
  end if;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (p_club_id, auth.uid(), 'settings.update', p_club_id::text, p_patch);

  return to_jsonb(v_row);
end;
$$;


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
    ('bylaw_consents', 'user_id')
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
    ('bylaw_consents', 'user_id')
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
    else
      execute format(
        'update public.%I set %I = $1 where %I = $2',
        r.table_name, r.column_name, r.column_name
      ) using p_to, p_from;
    end if;
  end loop;


  -- 배열 열: user_ids / team1 / team2 원소 치환 (TC-DB-BM-09)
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

revoke all on function public.update_club_settings(uuid, jsonb) from public, anon;
grant execute on function public.update_club_settings(uuid, jsonb) to authenticated;

revoke all on function public.accept_invite(text, text, uuid) from public, anon;
grant execute on function public.accept_invite(text, text, uuid) to authenticated;

revoke all on function public.preview_invite(text) from public;
grant execute on function public.preview_invite(text) to anon, authenticated;
