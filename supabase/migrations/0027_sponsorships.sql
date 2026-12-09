-- T-028: 찬조 내역 (sponsorships · 합계 · 재정 요약)
-- 번호 0027: M2 0021+ / 0020_table_grants 이후
-- award_type_id는 T-047 이후 FK 연결 (지금은 nullable uuid만)

create table public.sponsorships (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  sponsor_user_id uuid references public.profiles,
  sponsor_name text,
  kind text not null check (kind in ('cash', 'goods')),
  amount bigint,
  currency char(3) not null default 'KRW',
  item text,
  received_on date not null,
  event_id uuid references public.events on delete set null,
  award_type_id uuid,
  visibility text not null default 'admins' check (visibility in ('admins', 'members')),
  note text,
  recorded_by uuid not null references public.profiles,
  created_at timestamptz not null default now(),
  constraint sponsor_identity check (sponsor_user_id is not null or sponsor_name is not null),
  constraint goods_or_cash check (
    (kind = 'cash' and amount is not null)
    or (kind = 'goods' and item is not null)
  )
);

create index sponsorships_club_received_idx on public.sponsorships (club_id, received_on desc);
create index sponsorships_club_sponsor_idx on public.sponsorships (club_id, sponsor_user_id);

alter table public.sponsorships enable row level security;

-- P13: 회원은 공개 행 + 본인 찬조, 운영진은 전체
create policy sponsorships_select on public.sponsorships
  for select using (
    public.is_club_admin(club_id)
    or (
      public.is_club_member(club_id)
      and (visibility = 'members' or sponsor_user_id = auth.uid())
    )
  );

revoke all on table public.sponsorships from public, anon, authenticated;
grant select on table public.sponsorships to authenticated;

create or replace function public.add_sponsorship(p_item jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid := nullif(p_item->>'club_id', '')::uuid;
  v_sponsor_user uuid := nullif(p_item->>'sponsor_user_id', '')::uuid;
  v_sponsor_name text := nullif(trim(coalesce(p_item->>'sponsor_name', '')), '');
  v_kind text := nullif(p_item->>'kind', '');
  v_amount bigint := nullif(p_item->>'amount', '')::bigint;
  v_currency char(3) := coalesce(nullif(p_item->>'currency', ''), 'KRW');
  v_item text := nullif(trim(coalesce(p_item->>'item', '')), '');
  v_received date := nullif(p_item->>'received_on', '')::date;
  v_event uuid := nullif(p_item->>'event_id', '')::uuid;
  v_vis text := coalesce(nullif(p_item->>'visibility', ''), 'admins');
  v_note text := nullif(p_item->>'note', '');
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_club is null or v_kind is null or v_received is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_sponsor_user is null and v_sponsor_name is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_kind = 'cash' and v_amount is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_kind = 'goods' and v_item is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_vis not in ('admins', 'members') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.sponsorships (
    club_id, sponsor_user_id, sponsor_name, kind, amount, currency, item,
    received_on, event_id, visibility, note, recorded_by
  ) values (
    v_club, v_sponsor_user, v_sponsor_name, v_kind, v_amount, v_currency, v_item,
    v_received, v_event, v_vis, v_note, v_uid
  ) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.update_sponsorship(p_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.sponsorships%rowtype;
  v_kind text;
  v_amount bigint;
  v_item text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_row from public.sponsorships where id = p_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_row.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  v_kind := coalesce(nullif(p_patch->>'kind', ''), v_row.kind);
  v_amount := case
    when p_patch ? 'amount' then nullif(p_patch->>'amount', '')::bigint
    else v_row.amount
  end;
  v_item := case
    when p_patch ? 'item' then nullif(trim(coalesce(p_patch->>'item', '')), '')
    else v_row.item
  end;
  if v_kind = 'cash' and v_amount is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_kind = 'goods' and v_item is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  update public.sponsorships set
    sponsor_user_id = case when p_patch ? 'sponsor_user_id'
      then nullif(p_patch->>'sponsor_user_id', '')::uuid else sponsor_user_id end,
    sponsor_name = case when p_patch ? 'sponsor_name'
      then nullif(trim(coalesce(p_patch->>'sponsor_name', '')), '') else sponsor_name end,
    kind = v_kind,
    amount = v_amount,
    currency = coalesce(nullif(p_patch->>'currency', ''), currency),
    item = v_item,
    received_on = coalesce(nullif(p_patch->>'received_on', '')::date, received_on),
    event_id = case when p_patch ? 'event_id'
      then nullif(p_patch->>'event_id', '')::uuid else event_id end,
    visibility = coalesce(nullif(p_patch->>'visibility', ''), visibility),
    note = case when p_patch ? 'note' then nullif(p_patch->>'note', '') else note end
  where id = p_id;

  if (select sponsor_user_id is null and sponsor_name is null from public.sponsorships where id = p_id) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  return jsonb_build_object('ok', true, 'id', p_id);
end;
$$;

create or replace function public.delete_sponsorship(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select club_id into v_club from public.sponsorships where id = p_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  delete from public.sponsorships where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.list_club_sponsorships(p_club_id uuid, p_year int default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.received_on desc, x.created_at desc)
    from (
      select
        s.id,
        s.club_id,
        s.sponsor_user_id,
        s.sponsor_name,
        coalesce(nullif(m.display_name, ''), pr.nickname, s.sponsor_name) as sponsor_label,
        s.kind,
        s.amount,
        s.currency,
        s.item,
        s.received_on,
        s.event_id,
        s.award_type_id,
        s.visibility,
        s.note,
        s.created_at
      from public.sponsorships s
      left join public.profiles pr on pr.id = s.sponsor_user_id
      left join public.club_members m on m.club_id = s.club_id and m.user_id = s.sponsor_user_id
      where s.club_id = p_club_id
        and (p_year is null or extract(year from s.received_on)::int = p_year)
        and (
          public.is_club_admin(p_club_id)
          or s.visibility = 'members'
          or s.sponsor_user_id = v_uid
        )
    ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.sponsorship_summary(p_club_id uuid, p_year int)
returns jsonb
language plpgsql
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

  return jsonb_build_object(
    'year', p_year,
    'total_cash', coalesce((
      select sum(s.amount)::bigint
      from public.sponsorships s
      where s.club_id = p_club_id
        and s.kind = 'cash'
        and extract(year from s.received_on)::int = p_year
        and (v_admin or s.visibility = 'members' or s.sponsor_user_id = v_uid)
    ), 0),
    'goods_count', coalesce((
      select count(*)::int
      from public.sponsorships s
      where s.club_id = p_club_id
        and s.kind = 'goods'
        and extract(year from s.received_on)::int = p_year
        and (v_admin or s.visibility = 'members' or s.sponsor_user_id = v_uid)
    ), 0),
    'by_member', coalesce((
      select jsonb_agg(to_jsonb(b) order by b.cash_total desc, b.label)
      from (
        select
          s.sponsor_user_id as user_id,
          coalesce(nullif(m.display_name, ''), pr.nickname, s.sponsor_name, '?') as label,
          coalesce(sum(s.amount) filter (where s.kind = 'cash'), 0)::bigint as cash_total,
          count(*) filter (where s.kind = 'goods')::int as goods_count
        from public.sponsorships s
        left join public.profiles pr on pr.id = s.sponsor_user_id
        left join public.club_members m on m.club_id = s.club_id and m.user_id = s.sponsor_user_id
        where s.club_id = p_club_id
          and extract(year from s.received_on)::int = p_year
          and (v_admin or s.visibility = 'members' or s.sponsor_user_id = v_uid)
        group by s.sponsor_user_id, coalesce(nullif(m.display_name, ''), pr.nickname, s.sponsor_name, '?')
      ) b
    ), '[]'::jsonb)
  );
end;
$$;

-- 회비 + 찬조 재정 요약 (운영진 전체, 회원은 공개 찬조·본인 회비만)
create or replace function public.club_finance_summary(p_club_id uuid, p_year int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean;
  v_dues bigint := 0;
  v_spons jsonb;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  v_admin := public.is_club_admin(p_club_id);

  if v_admin then
    select coalesce(sum(i.amount), 0)::bigint into v_dues
    from public.dues_items i
    join public.dues_payments p on p.item_id = i.id and p.paid
    where i.club_id = p_club_id
      and (
        (i.due_on is not null and extract(year from i.due_on)::int = p_year)
        or (i.due_on is null and extract(year from i.created_at)::int = p_year)
      );
  else
    select coalesce(sum(i.amount), 0)::bigint into v_dues
    from public.dues_items i
    join public.dues_payments p on p.item_id = i.id and p.paid and p.user_id = v_uid
    where i.club_id = p_club_id
      and (
        (i.due_on is not null and extract(year from i.due_on)::int = p_year)
        or (i.due_on is null and extract(year from i.created_at)::int = p_year)
      );
  end if;

  v_spons := public.sponsorship_summary(p_club_id, p_year);

  return jsonb_build_object(
    'year', p_year,
    'dues_collected', v_dues,
    'sponsorship_cash', (v_spons->>'total_cash')::bigint,
    'sponsorship_goods_count', (v_spons->>'goods_count')::int,
    'sponsorship_by_member', v_spons->'by_member',
    'admin_view', v_admin
  );
end;
$$;

create or replace function public.merge_member_reference_targets()
returns table(table_name text, column_name text)
language sql
immutable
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
    ('sponsorships', 'recorded_by')
$$;

revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;

grant execute on function public.add_sponsorship(jsonb) to authenticated;
grant execute on function public.update_sponsorship(uuid, jsonb) to authenticated;
grant execute on function public.delete_sponsorship(uuid) to authenticated;
grant execute on function public.list_club_sponsorships(uuid, int) to authenticated;
grant execute on function public.sponsorship_summary(uuid, int) to authenticated;
grant execute on function public.club_finance_summary(uuid, int) to authenticated;
