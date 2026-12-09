-- T-025: 회비 장부 (dues_items · dues_payments · 미납 리마인드)
-- 번호 0026: main 0020_table_grants 및 M2 0021–0025 이후 (out-of-order 방지)

create table public.dues_items (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  title text not null,
  amount bigint not null check (amount >= 0),
  currency char(3) not null default 'KRW',
  due_on date,
  created_by uuid not null references public.profiles,
  created_at timestamptz not null default now()
);

create table public.dues_payments (
  item_id uuid not null references public.dues_items on delete cascade,
  user_id uuid not null references public.profiles,
  paid boolean not null default false,
  paid_at timestamptz,
  marked_by uuid references public.profiles,
  memo text,
  primary key (item_id, user_id)
);

create index dues_items_club_idx on public.dues_items (club_id, created_at desc);

alter table public.dues_items enable row level security;
alter table public.dues_payments enable row level security;

-- P1: 항목은 회원 읽기
create policy dues_items_select_member on public.dues_items
  for select using (public.is_club_member(club_id));

-- P7: 납부 기록은 본인 또는 운영진
create policy dues_payments_select_admin_or_self on public.dues_payments
  for select using (
    user_id = auth.uid()
    or exists (
      select 1 from public.dues_items i
      where i.id = item_id and public.is_club_admin(i.club_id)
    )
  );

revoke all on table public.dues_items from public, anon, authenticated;
revoke all on table public.dues_payments from public, anon, authenticated;
grant select on table public.dues_items to authenticated;
grant select on table public.dues_payments to authenticated;

create or replace function public.upsert_dues_item(p_item jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p_item->>'id', '')::uuid;
  v_club uuid := nullif(p_item->>'club_id', '')::uuid;
  v_title text := nullif(trim(coalesce(p_item->>'title', '')), '');
  v_amount bigint := nullif(p_item->>'amount', '')::bigint;
  v_currency char(3) := coalesce(nullif(p_item->>'currency', ''), 'KRW');
  v_due date := nullif(p_item->>'due_on', '')::date;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_club is null or v_title is null or v_amount is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.dues_items (club_id, title, amount, currency, due_on, created_by)
    values (v_club, v_title, v_amount, v_currency, v_due, v_uid)
    returning id into v_id;
  else
    update public.dues_items
    set title = v_title,
        amount = v_amount,
        currency = v_currency,
        due_on = v_due
    where id = v_id and club_id = v_club;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.list_club_dues(p_club_id uuid)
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

  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc)
    from (
      select
        i.id,
        i.club_id,
        i.title,
        i.amount,
        i.currency,
        i.due_on,
        i.created_at,
        exists (
          select 1 from public.dues_payments p
          where p.item_id = i.id and p.user_id = v_uid and p.paid
        ) as paid_by_me,
        case when v_admin then (
          select count(*)::int from public.dues_payments p
          where p.item_id = i.id and p.paid
        ) else null end as paid_count,
        case when v_admin then (
          select count(*)::int from public.club_members m
          where m.club_id = i.club_id and m.status = 'active'
        ) else null end as member_count,
        case when v_admin then coalesce((
          select jsonb_agg(jsonb_build_object(
            'user_id', m.user_id,
            'name', coalesce(nullif(m.display_name, ''), pr.nickname),
            'paid', coalesce(p.paid, false),
            'paid_at', p.paid_at,
            'memo', p.memo
          ) order by coalesce(nullif(m.display_name, ''), pr.nickname))
          from public.club_members m
          join public.profiles pr on pr.id = m.user_id
          left join public.dues_payments p on p.item_id = i.id and p.user_id = m.user_id
          where m.club_id = i.club_id and m.status = 'active'
        ), '[]'::jsonb) else null end as payments
      from public.dues_items i
      where i.club_id = p_club_id
    ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.set_dues_payment(
  p_item_id uuid,
  p_user_id uuid,
  p_paid boolean,
  p_memo text default null
)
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

  select club_id into v_club from public.dues_items where id = p_item_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_user_id is null or p_paid is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.dues_payments (item_id, user_id, paid, paid_at, marked_by, memo)
  values (
    p_item_id,
    p_user_id,
    p_paid,
    case when p_paid then now() else null end,
    v_uid,
    p_memo
  )
  on conflict (item_id, user_id) do update
  set paid = excluded.paid,
      paid_at = excluded.paid_at,
      marked_by = excluded.marked_by,
      memo = excluded.memo;

  return jsonb_build_object('ok', true, 'paid', p_paid);
end;
$$;

create or replace function public.send_dues_reminders(p_item_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_item public.dues_items%rowtype;
  v_member uuid;
  v_count int := 0;
  v_nid uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_item from public.dues_items where id = p_item_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_item.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  for v_member in
    select m.user_id
    from public.club_members m
    where m.club_id = v_item.club_id and m.status = 'active'
      and not exists (
        select 1 from public.dues_payments p
        where p.item_id = p_item_id and p.user_id = m.user_id and p.paid
      )
  loop
    v_nid := public.enqueue_notification(
      v_member,
      v_item.club_id,
      'dues.reminder',
      'push.dues.reminder.title',
      'push.dues.reminder.body',
      jsonb_build_object('item_id', v_item.id, 'title', v_item.title, 'amount', v_item.amount),
      '/dues',
      'dues.reminder:' || v_item.id::text,
      now()
    );
    if v_nid is not null then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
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
    ('dues_payments', 'marked_by')
$$;

revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;

grant execute on function public.upsert_dues_item(jsonb) to authenticated;
grant execute on function public.list_club_dues(uuid) to authenticated;
grant execute on function public.set_dues_payment(uuid, uuid, boolean, text) to authenticated;
grant execute on function public.send_dues_reminders(uuid) to authenticated;
