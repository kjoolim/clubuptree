-- CLU-186: 월례회 식사·정산 (event_items · 항목 RSVP · 정산 · 장부 · 영수증 · OCR 쿼터)
-- migration 0109 (main 0108+1). 머지된 마이그레이션 수정 금지.

-- ══════════════════════════════════════════════════════════════
-- 1. 일정 구성 항목
-- ══════════════════════════════════════════════════════════════

create table public.event_items (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  kind text not null check (kind in ('round', 'lunch', 'dinner', 'other')),
  title text not null check (char_length(title) between 1 and 40),
  starts_at timestamptz,
  place_name text check (place_name is null or char_length(place_name) <= 80),
  rsvp_deadline timestamptz,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.event_items is '일정 구성 항목(라운드/점심/저녁/기타). CLU-186';
create index event_items_event_idx on public.event_items (event_id, sort_order, created_at);
create unique index event_items_one_round_per_event
  on public.event_items (event_id) where kind = 'round';

create trigger event_items_set_updated_at
before update on public.event_items
for each row execute function public.set_updated_at();

alter table public.event_items enable row level security;

create policy event_items_select_member on public.event_items
  for select to authenticated
  using (
    exists (
      select 1 from public.events e
      where e.id = event_id and public.is_club_member(e.club_id)
    )
  );

revoke all on table public.event_items from public, anon, authenticated;
grant select on table public.event_items to authenticated;
grant all on table public.event_items to service_role;

create or replace function public.tg_events_ensure_round_item()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.kind = 'tournament'
     and not exists (
       select 1 from public.event_items i where i.event_id = new.id and i.kind = 'round'
     ) then
    insert into public.event_items (event_id, kind, title, starts_at, place_name, rsvp_deadline, sort_order)
    values (new.id, 'round', '라운드', new.starts_at, new.place_name, new.rsvp_deadline, 0);
  end if;
  return new;
end;
$$;

drop trigger if exists events_ensure_round_item on public.events;
create trigger events_ensure_round_item
after insert on public.events
for each row execute function public.tg_events_ensure_round_item();

revoke all on function public.tg_events_ensure_round_item() from public, anon, authenticated;

insert into public.event_items (event_id, kind, title, starts_at, place_name, rsvp_deadline, sort_order)
select e.id, 'round', '라운드', e.starts_at, e.place_name, e.rsvp_deadline, 0
from public.events e
where e.kind = 'tournament'
  and not exists (
    select 1 from public.event_items i where i.event_id = e.id and i.kind = 'round'
  );

-- ══════════════════════════════════════════════════════════════
-- 2. 항목별 참석 응답
-- ══════════════════════════════════════════════════════════════

create table public.event_item_rsvps (
  item_id uuid not null references public.event_items on delete cascade,
  user_id uuid not null references public.profiles,
  attending boolean not null default true,
  guest_count int not null default 0 check (guest_count >= 0 and guest_count <= 20),
  guest_names text[] not null default '{}',
  set_by uuid references public.profiles,
  responded_at timestamptz not null default now(),
  primary key (item_id, user_id)
);
comment on table public.event_item_rsvps is '항목 옵트아웃/게스트. 행 없음+일정 going=참석. 조편성은 round 참석자. CLU-186';
create index event_item_rsvps_user_idx on public.event_item_rsvps (user_id);

alter table public.event_item_rsvps enable row level security;

create policy event_item_rsvps_select_member on public.event_item_rsvps
  for select to authenticated
  using (
    exists (
      select 1 from public.event_items i
      join public.events e on e.id = i.event_id
      where i.id = item_id and public.is_club_member(e.club_id)
    )
  );

revoke all on table public.event_item_rsvps from public, anon, authenticated;
grant select on table public.event_item_rsvps to authenticated;
grant all on table public.event_item_rsvps to service_role;

-- ══════════════════════════════════════════════════════════════
-- 3. 정산 설정 · 1인당 금액 · 수금
-- ══════════════════════════════════════════════════════════════

create table public.event_item_settlements (
  item_id uuid primary key references public.event_items on delete cascade,
  payer_type text not null default 'treasurer'
    check (payer_type in ('club_dues', 'treasurer', 'member', 'self_pay', 'sponsor')),
  payer_user_id uuid references public.profiles,
  subsidy_type text not null default 'none'
    check (subsidy_type in ('none', 'dues_full', 'dues_per_capita', 'sponsor')),
  subsidy_amount bigint check (subsidy_amount is null or subsidy_amount >= 0),
  subsidy_sponsor_user_id uuid references public.profiles,
  subsidy_sponsor_name text,
  split_type text not null default 'equal'
    check (split_type in ('equal', 'tiered', 'manual')),
  tier_member_fee bigint check (tier_member_fee is null or tier_member_fee >= 0),
  tier_guest_fee bigint check (tier_guest_fee is null or tier_guest_fee >= 0),
  tier_exempt_fee bigint check (tier_exempt_fee is null or tier_exempt_fee >= 0),
  total_amount bigint not null default 0 check (total_amount >= 0),
  currency char(3) not null default 'KRW',
  status text not null default 'draft' check (status in ('draft', 'confirmed')),
  remainder_round text not null default 'none' check (remainder_round in ('none', '100', '1000')),
  remainder_bearer text not null default 'treasurer'
    check (remainder_bearer in ('treasurer', 'club_dues')),
  remainder_amount bigint not null default 0,
  confirmed_at timestamptz,
  confirmed_by uuid references public.profiles,
  updated_at timestamptz not null default now(),
  constraint settlement_payer_member check (
    payer_type not in ('treasurer', 'member') or payer_user_id is not null
  )
);
comment on table public.event_item_settlements is '항목 정산 설정(payer·subsidy·split). CLU-186';

create trigger event_item_settlements_set_updated_at
before update on public.event_item_settlements
for each row execute function public.set_updated_at();

alter table public.event_item_settlements enable row level security;

create policy event_item_settlements_select_member on public.event_item_settlements
  for select to authenticated
  using (
    exists (
      select 1 from public.event_items i
      join public.events e on e.id = i.event_id
      where i.id = item_id and public.is_club_member(e.club_id)
    )
  );

revoke all on table public.event_item_settlements from public, anon, authenticated;
grant select on table public.event_item_settlements to authenticated;
grant all on table public.event_item_settlements to service_role;

create table public.event_item_settlement_lines (
  item_id uuid not null references public.event_items on delete cascade,
  user_id uuid not null references public.profiles,
  included boolean not null default true,
  amount bigint not null default 0 check (amount >= 0),
  amount_fixed boolean not null default false,
  tier text not null default 'member' check (tier in ('member', 'guest', 'exempt')),
  guest_count int not null default 0 check (guest_count >= 0),
  transfer_status text not null default 'none'
    check (transfer_status in ('none', 'claimed', 'confirmed')),
  claimed_at timestamptz,
  amount_at_claim bigint,
  confirmed_at timestamptz,
  confirmed_by uuid references public.profiles,
  updated_at timestamptz not null default now(),
  primary key (item_id, user_id)
);
comment on table public.event_item_settlement_lines is '1인당 정산 금액·수금 상태. CLU-186';
create index event_item_settlement_lines_user_idx
  on public.event_item_settlement_lines (user_id);

create trigger event_item_settlement_lines_set_updated_at
before update on public.event_item_settlement_lines
for each row execute function public.set_updated_at();

alter table public.event_item_settlement_lines enable row level security;

create policy event_item_settlement_lines_select on public.event_item_settlement_lines
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.event_items i
      join public.events e on e.id = i.event_id
      where i.id = item_id and public.is_club_admin(e.club_id)
    )
    or exists (
      select 1 from public.event_item_settlements s
      where s.item_id = event_item_settlement_lines.item_id
        and s.payer_user_id = auth.uid()
    )
  );

revoke all on table public.event_item_settlement_lines from public, anon, authenticated;
grant select on table public.event_item_settlement_lines to authenticated;
grant all on table public.event_item_settlement_lines to service_role;

create table public.event_item_settlement_logs (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.event_items on delete cascade,
  user_id uuid not null references public.profiles,
  actor_id uuid not null references public.profiles,
  old_amount bigint not null,
  new_amount bigint not null,
  created_at timestamptz not null default now()
);
comment on table public.event_item_settlement_logs is '정산 금액 변경 로그. CLU-186';
create index event_item_settlement_logs_item_idx
  on public.event_item_settlement_logs (item_id, created_at desc);

alter table public.event_item_settlement_logs enable row level security;

create policy event_item_settlement_logs_select on public.event_item_settlement_logs
  for select to authenticated
  using (
    user_id = auth.uid()
    or actor_id = auth.uid()
    or exists (
      select 1 from public.event_items i
      join public.events e on e.id = i.event_id
      where i.id = item_id and public.is_club_admin(e.club_id)
    )
  );

revoke all on table public.event_item_settlement_logs from public, anon, authenticated;
grant select on table public.event_item_settlement_logs to authenticated;
grant all on table public.event_item_settlement_logs to service_role;

-- ══════════════════════════════════════════════════════════════
-- 4. 참가비 선입금 · 영수증 · 장부 · OCR 쿼터 · 리마인드
-- ══════════════════════════════════════════════════════════════

create table public.event_prepaid (
  event_id uuid primary key references public.events on delete cascade,
  amount_per_person bigint not null check (amount_per_person >= 0),
  currency char(3) not null default 'KRW',
  included_kinds text[] not null default '{round,lunch,dinner}',
  balance_policy text not null default 'to_dues'
    check (balance_policy in ('to_dues', 'refund', 'extra_charge')),
  updated_by uuid references public.profiles,
  updated_at timestamptz not null default now()
);
comment on table public.event_prepaid is '일정 참가비 선입금 모드. CLU-186';

create trigger event_prepaid_set_updated_at
before update on public.event_prepaid
for each row execute function public.set_updated_at();

alter table public.event_prepaid enable row level security;

create policy event_prepaid_select_member on public.event_prepaid
  for select to authenticated
  using (
    exists (
      select 1 from public.events e
      where e.id = event_id and public.is_club_member(e.club_id)
    )
  );

revoke all on table public.event_prepaid from public, anon, authenticated;
grant select on table public.event_prepaid to authenticated;
grant all on table public.event_prepaid to service_role;

create table public.event_item_receipts (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.event_items on delete cascade,
  media_id uuid not null references public.media on delete cascade,
  uploaded_by uuid not null references public.profiles,
  ocr_json jsonb,
  created_at timestamptz not null default now(),
  unique (item_id, media_id)
);
comment on table public.event_item_receipts is '항목 영수증 증빙(media 링크). 항목당 최대 3장. CLU-186';
create index event_item_receipts_item_idx on public.event_item_receipts (item_id, created_at);

alter table public.event_item_receipts enable row level security;

create policy event_item_receipts_select on public.event_item_receipts
  for select to authenticated
  using (
    exists (
      select 1 from public.event_items i
      join public.events e on e.id = i.event_id
      where i.id = item_id
        and (
          public.is_club_admin(e.club_id)
          or (
            exists (
              select 1 from public.event_rsvps er
              where er.event_id = i.event_id
                and er.user_id = auth.uid()
                and er.status = 'going'
            )
            and not exists (
              select 1 from public.event_item_rsvps r
              where r.item_id = i.id
                and r.user_id = auth.uid()
                and r.attending = false
            )
          )
        )
    )
  );

revoke all on table public.event_item_receipts from public, anon, authenticated;
grant select on table public.event_item_receipts to authenticated;
grant all on table public.event_item_receipts to service_role;

create table public.club_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  entry_type text not null check (entry_type in (
    'dues_expense', 'sponsor_income', 'prepaid_income', 'prepaid_refund',
    'remainder_dues', 'settlement_correction'
  )),
  amount bigint not null check (amount >= 0),
  currency char(3) not null default 'KRW',
  event_id uuid references public.events on delete set null,
  item_id uuid references public.event_items on delete set null,
  note text,
  reverses_id uuid references public.club_ledger_entries on delete set null,
  created_by uuid references public.profiles,
  created_at timestamptz not null default now()
);
comment on table public.club_ledger_entries is '회비 장부 자동 기록(정산 출처 링크). CLU-186';
create index club_ledger_entries_club_idx
  on public.club_ledger_entries (club_id, created_at desc);
create index club_ledger_entries_item_idx
  on public.club_ledger_entries (item_id) where item_id is not null;

alter table public.club_ledger_entries enable row level security;

create policy club_ledger_entries_select_admin on public.club_ledger_entries
  for select to authenticated
  using (public.is_club_admin(club_id));

revoke all on table public.club_ledger_entries from public, anon, authenticated;
grant select on table public.club_ledger_entries to authenticated;
grant all on table public.club_ledger_entries to service_role;

create table public.club_receipt_ocr_usage (
  club_id uuid not null references public.clubs on delete cascade,
  day date not null,
  count int not null default 0 check (count >= 0),
  updated_at timestamptz not null default now(),
  primary key (club_id, day)
);
comment on table public.club_receipt_ocr_usage is '영수증 OCR 클럽 일일 한도. Edge receipt-ocr만 갱신.';

create trigger club_receipt_ocr_usage_set_updated_at
before update on public.club_receipt_ocr_usage
for each row execute function public.set_updated_at();

alter table public.club_receipt_ocr_usage enable row level security;
revoke all on table public.club_receipt_ocr_usage from public, anon, authenticated;
grant select, insert, update on table public.club_receipt_ocr_usage to service_role;

create table public.event_settlement_remind_log (
  item_id uuid not null references public.event_items on delete cascade,
  day date not null,
  sent_by uuid not null references public.profiles,
  sent_count int not null default 0,
  primary key (item_id, day)
);
comment on table public.event_settlement_remind_log is '미입금 리마인드 하루 1회. CLU-186';

alter table public.event_settlement_remind_log enable row level security;
revoke all on table public.event_settlement_remind_log from public, anon, authenticated;
grant all on table public.event_settlement_remind_log to service_role;

-- ══════════════════════════════════════════════════════════════
-- 5. 헬퍼
-- ══════════════════════════════════════════════════════════════

create or replace function public.event_item_club_id(p_item_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select e.club_id
  from public.event_items i
  join public.events e on e.id = i.event_id
  where i.id = p_item_id;
$$;

revoke all on function public.event_item_club_id(uuid) from public, anon, authenticated;

create or replace function public.is_settlement_collector(p_item_id uuid, p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.event_item_settlements s
    join public.event_items i on i.id = s.item_id
    join public.events e on e.id = i.event_id
    where s.item_id = p_item_id
      and (
        public.is_club_admin(e.club_id)
        or (s.payer_user_id is not null and s.payer_user_id = p_uid)
      )
  );
$$;

revoke all on function public.is_settlement_collector(uuid, uuid) from public, anon, authenticated;


create or replace function public.event_item_attendees(p_item_id uuid)
returns table (
  user_id uuid,
  guest_count int,
  guest_names text[]
)
language sql
stable
security definer
set search_path = public
as $$
  -- 옵트아웃: 일정 going + (항목 행 없음 또는 attending=true)
  select
    er.user_id,
    coalesce(ir.guest_count, 0)::int,
    coalesce(ir.guest_names, '{}'::text[])
  from public.event_items i
  join public.event_rsvps er
    on er.event_id = i.event_id and er.status = 'going'
  left join public.event_item_rsvps ir
    on ir.item_id = i.id and ir.user_id = er.user_id
  where i.id = p_item_id
    and coalesce(ir.attending, true)
$$;

comment on function public.event_item_attendees(uuid) is
  '항목 참석자(옵트아웃). going이면서 attending=false 행이 없는 사람. CLU-186';

revoke all on function public.event_item_attendees(uuid) from public, anon, authenticated;

create or replace function public.event_item_user_attending(p_item_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.event_item_attendees(p_item_id) a where a.user_id = p_user_id
  );
$$;

revoke all on function public.event_item_user_attending(uuid, uuid) from public, anon, authenticated;


-- 일정 not_going 등으로 시 항목 응답 행 정리 (계산도 going만 보지만 잔여 행 제거)
create or replace function public.apply_rsvp_change(
  p_event_id uuid,
  p_user_id uuid,
  p_status public.rsvp_status,
  p_set_by uuid,
  p_set_by_admin boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events%rowtype;
  v_prev public.event_rsvps%rowtype;
  v_had_prev boolean := false;
  v_going int;
  v_status public.rsvp_status := p_status;
  v_pos int := null;
  v_promoted uuid;
  v_xp jsonb;
begin
  if p_event_id is null or p_user_id is null or p_set_by is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_status is null or p_status = 'waitlist' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_event from public.events where id = p_event_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_event.cancelled_at is not null then
    raise exception 'EVENT_CANCELLED' using errcode = 'P0001';
  end if;

  select * into v_prev
  from public.event_rsvps
  where event_id = p_event_id and user_id = p_user_id;
  v_had_prev := found;

  select count(*)::int into v_going
  from public.event_rsvps
  where event_id = p_event_id and status = 'going'
    and user_id <> p_user_id;

  if v_status = 'going' then
    if v_had_prev and v_prev.status = 'going' then
      update public.event_rsvps
      set set_by = p_set_by,
          set_by_admin = coalesce(p_set_by_admin, false),
          responded_at = now()
      where event_id = p_event_id and user_id = p_user_id;
      return jsonb_build_object('status', 'going', 'waitlist_pos', null, 'xp_awarded', 0);
    end if;
    if v_event.capacity is not null and v_going >= v_event.capacity then
      v_status := 'waitlist';
      select coalesce(max(waitlist_pos), 0) + 1 into v_pos
      from public.event_rsvps
      where event_id = p_event_id and status = 'waitlist'
        and user_id <> p_user_id;
    end if;
  end if;

  insert into public.event_rsvps (
    event_id, user_id, status, waitlist_pos, responded_at, set_by, set_by_admin
  )
  values (
    p_event_id, p_user_id, v_status, v_pos, now(),
    p_set_by, coalesce(p_set_by_admin, false)
  )
  on conflict (event_id, user_id) do update
  set status = excluded.status,
      waitlist_pos = excluded.waitlist_pos,
      responded_at = now(),
      set_by = excluded.set_by,
      set_by_admin = excluded.set_by_admin;

  v_xp := public.award_xp(v_event.club_id, p_user_id, 'rsvp', p_event_id);

  -- going 이탈 → 항목 응답 행 정리 (불참 취급)
  if v_status is distinct from 'going' then
    delete from public.event_item_rsvps ir
    using public.event_items i
    where ir.item_id = i.id
      and i.event_id = p_event_id
      and ir.user_id = p_user_id;
  end if;

  if v_had_prev and v_prev.status = 'going' and v_status <> 'going' then
    select user_id into v_promoted
    from public.event_rsvps
    where event_id = p_event_id and status = 'waitlist'
    order by waitlist_pos nulls last, responded_at
    limit 1
    for update;
    if v_promoted is not null then
      update public.event_rsvps
      set status = 'going', waitlist_pos = null, responded_at = now()
      where event_id = p_event_id and user_id = v_promoted;
      update public.event_rsvps e
      set waitlist_pos = s.ord
      from (
        select user_id, row_number() over (order by waitlist_pos nulls last, responded_at) as ord
        from public.event_rsvps
        where event_id = p_event_id and status = 'waitlist'
      ) s
      where e.event_id = p_event_id and e.user_id = s.user_id;
      perform public.enqueue_notification(
        v_promoted,
        v_event.club_id,
        'event.waitlist_promoted',
        'push.event.waitlist_promoted.title',
        'push.event.waitlist_promoted.body',
        jsonb_build_object('event_id', p_event_id, 'title', v_event.title),
        '/event/' || p_event_id::text,
        'event.waitlist_promoted:' || p_event_id::text || ':' || v_promoted::text,
        now()
      );
    end if;
  end if;

  return jsonb_build_object(
    'status', v_status,
    'waitlist_pos', v_pos,
    'xp_awarded', coalesce((v_xp->>'awarded')::int, 0)
  );
end;
$$;

revoke all on function public.apply_rsvp_change(uuid, uuid, public.rsvp_status, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.apply_rsvp_change(uuid, uuid, public.rsvp_status, uuid, boolean)
  to service_role;



-- ══════════════════════════════════════════════════════════════
-- 6. 항목 CRUD · RSVP
-- ══════════════════════════════════════════════════════════════


create or replace function public.list_event_items(p_event_id uuid)
returns jsonb
language plpgsql
stable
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
  select club_id into v_club from public.events where id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', i.id,
      'event_id', i.event_id,
      'kind', i.kind,
      'title', i.title,
      'starts_at', i.starts_at,
      'place_name', i.place_name,
      'rsvp_deadline', i.rsvp_deadline,
      'sort_order', i.sort_order,
      'attending_count', (
        select count(*)::int from public.event_item_attendees(i.id)
      ),
      'guest_count', (
        select coalesce(sum(a.guest_count), 0)::int from public.event_item_attendees(i.id) a
      ),
      'my_attending', public.event_item_user_attending(i.id, v_uid),
      'settlement_status', s.status,
      'settlement_total', s.total_amount,
      'payer_type', s.payer_type
    ) order by i.sort_order, i.created_at)
    from public.event_items i
    left join public.event_item_settlements s on s.item_id = i.id
    where i.event_id = p_event_id
  ), '[]'::jsonb);
end;
$$;


create or replace function public.upsert_event_item(p_item jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p_item->>'id', '')::uuid;
  v_event uuid := nullif(p_item->>'event_id', '')::uuid;
  v_kind text := nullif(p_item->>'kind', '');
  v_title text := nullif(trim(coalesce(p_item->>'title', '')), '');
  v_starts timestamptz := nullif(p_item->>'starts_at', '')::timestamptz;
  v_place text := nullif(trim(coalesce(p_item->>'place_name', '')), '');
  v_deadline timestamptz := nullif(p_item->>'rsvp_deadline', '')::timestamptz;
  v_sort int := coalesce(nullif(p_item->>'sort_order', '')::int, 0);
  v_club uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_event is null or v_kind is null or v_title is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_kind not in ('round', 'lunch', 'dinner', 'other') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select club_id into v_club from public.events where id = v_event;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if v_id is null then
    if v_kind = 'round' and exists (
      select 1 from public.event_items i where i.event_id = v_event and i.kind = 'round'
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    insert into public.event_items (event_id, kind, title, starts_at, place_name, rsvp_deadline, sort_order)
    values (v_event, v_kind, v_title, v_starts, v_place, v_deadline, v_sort)
    returning id into v_id;
  else
    update public.event_items
    set title = v_title,
        starts_at = v_starts,
        place_name = v_place,
        rsvp_deadline = v_deadline,
        sort_order = v_sort,
        kind = case when kind = 'round' then kind else v_kind end
    where id = v_id and event_id = v_event;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.delete_event_item(p_item_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_item public.event_items%rowtype;
  v_club uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_item from public.event_items where id = p_item_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_item.kind = 'round' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  v_club := public.event_item_club_id(p_item_id);
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.event_item_settlements s
    where s.item_id = p_item_id and s.status = 'confirmed'
  ) then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  delete from public.event_items where id = p_item_id;
  return jsonb_build_object('ok', true);
end;
$$;


create or replace function public.set_event_item_rsvp(
  p_item_id uuid,
  p_attending boolean,
  p_guest_count int default 0,
  p_guest_names text[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_event uuid;
  v_deadline timestamptz;
  v_guests int := coalesce(p_guest_count, 0);
  v_names text[] := coalesce(p_guest_names, '{}');
  v_attending boolean := coalesce(p_attending, false);
  v_rsvp jsonb;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select i.event_id, i.rsvp_deadline, e.club_id
    into v_event, v_deadline, v_club
  from public.event_items i
  join public.events e on e.id = i.event_id
  where i.id = p_item_id;
  if v_event is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_deadline is not null and v_deadline < now() and not public.is_club_admin(v_club) then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if v_guests < 0 or v_guests > 20 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if v_attending then
    -- 일정 going 동기화 (정원·대기는 apply_rsvp_change)
    if not exists (
      select 1 from public.event_rsvps
      where event_id = v_event and user_id = v_uid and status = 'going'
    ) then
      v_rsvp := public.apply_rsvp_change(v_event, v_uid, 'going', v_uid, false);
      if (v_rsvp->>'status') is distinct from 'going' then
        return jsonb_build_object(
          'ok', false,
          'attending', false,
          'event_status', v_rsvp->>'status',
          'waitlist_pos', v_rsvp->'waitlist_pos'
        );
      end if;
    end if;

    if v_guests = 0 then
      -- 옵트아웃 기본: 행 없음 = 참석
      delete from public.event_item_rsvps
      where item_id = p_item_id and user_id = v_uid;
    else
      insert into public.event_item_rsvps (
        item_id, user_id, attending, guest_count, guest_names, set_by, responded_at
      ) values (
        p_item_id, v_uid, true, v_guests, v_names, v_uid, now()
      )
      on conflict (item_id, user_id) do update
      set attending = true,
          guest_count = excluded.guest_count,
          guest_names = excluded.guest_names,
          set_by = excluded.set_by,
          responded_at = now();
    end if;
  else
    insert into public.event_item_rsvps (
      item_id, user_id, attending, guest_count, guest_names, set_by, responded_at
    ) values (
      p_item_id, v_uid, false, 0, '{}', v_uid, now()
    )
    on conflict (item_id, user_id) do update
    set attending = false,
        guest_count = 0,
        guest_names = '{}',
        set_by = excluded.set_by,
        responded_at = now();
  end if;

  return jsonb_build_object('ok', true, 'attending', v_attending);
end;
$$;



create or replace function public.set_member_item_rsvp(
  p_item_id uuid,
  p_member_id uuid,
  p_attending boolean,
  p_guest_count int default 0,
  p_guest_names text[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_event uuid;
  v_guests int := coalesce(p_guest_count, 0);
  v_names text[] := coalesce(p_guest_names, '{}');
  v_attending boolean := coalesce(p_attending, false);
  v_rsvp jsonb;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select i.event_id, e.club_id into v_event, v_club
  from public.event_items i
  join public.events e on e.id = i.event_id
  where i.id = p_item_id;
  if v_event is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_member_id is null or p_attending is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.club_members m
    where m.club_id = v_club and m.user_id = p_member_id and m.status = 'active'
  ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_guests < 0 or v_guests > 20 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if v_attending then
    if not exists (
      select 1 from public.event_rsvps
      where event_id = v_event and user_id = p_member_id and status = 'going'
    ) then
      v_rsvp := public.apply_rsvp_change(v_event, p_member_id, 'going', v_uid, true);
      if (v_rsvp->>'status') is distinct from 'going' then
        return jsonb_build_object(
          'ok', false,
          'attending', false,
          'event_status', v_rsvp->>'status',
          'waitlist_pos', v_rsvp->'waitlist_pos'
        );
      end if;
    end if;

    if v_guests = 0 then
      delete from public.event_item_rsvps
      where item_id = p_item_id and user_id = p_member_id;
    else
      insert into public.event_item_rsvps (
        item_id, user_id, attending, guest_count, guest_names, set_by, responded_at
      ) values (
        p_item_id, p_member_id, true, v_guests, v_names, v_uid, now()
      )
      on conflict (item_id, user_id) do update
      set attending = true,
          guest_count = excluded.guest_count,
          guest_names = excluded.guest_names,
          set_by = excluded.set_by,
          responded_at = now();
    end if;
  else
    insert into public.event_item_rsvps (
      item_id, user_id, attending, guest_count, guest_names, set_by, responded_at
    ) values (
      p_item_id, p_member_id, false, 0, '{}', v_uid, now()
    )
    on conflict (item_id, user_id) do update
    set attending = false,
        guest_count = 0,
        guest_names = '{}',
        set_by = excluded.set_by,
        responded_at = now();
  end if;

  return jsonb_build_object('ok', true);
end;
$$;



create or replace function public.list_event_item_rsvps(p_item_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_event uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  v_club := public.event_item_club_id(p_item_id);
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select event_id into v_event from public.event_items where id = p_item_id;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'user_id', er.user_id,
      'name', coalesce(nullif(cm.display_name, ''), p.nickname),
      'is_placeholder', p.is_placeholder,
      'attending', coalesce(ir.attending, true),
      'guest_count', coalesce(ir.guest_count, 0),
      'guest_names', to_jsonb(coalesce(ir.guest_names, '{}'::text[])),
      'responded_at', ir.responded_at
    ) order by coalesce(ir.attending, true) desc, coalesce(nullif(cm.display_name, ''), p.nickname))
    from public.event_rsvps er
    join public.profiles p on p.id = er.user_id
    left join public.club_members cm on cm.club_id = v_club and cm.user_id = er.user_id
    left join public.event_item_rsvps ir
      on ir.item_id = p_item_id and ir.user_id = er.user_id
    where er.event_id = v_event and er.status = 'going'
  ), '[]'::jsonb);
end;
$$;


-- ══════════════════════════════════════════════════════════════
-- 7. 정산 설정 · 금액 줄 · 확정 · 수금
-- ══════════════════════════════════════════════════════════════


create or replace function public.upsert_event_item_settlement(p_item_id uuid, p_config jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_payer_type text := coalesce(nullif(p_config->>'payer_type', ''), 'treasurer');
  v_payer uuid := nullif(p_config->>'payer_user_id', '')::uuid;
  v_subsidy text := coalesce(nullif(p_config->>'subsidy_type', ''), 'none');
  v_subsidy_amt bigint := nullif(p_config->>'subsidy_amount', '')::bigint;
  v_sponsor uuid := nullif(p_config->>'subsidy_sponsor_user_id', '')::uuid;
  v_sponsor_name text := nullif(trim(coalesce(p_config->>'subsidy_sponsor_name', '')), '');
  v_split text := coalesce(nullif(p_config->>'split_type', ''), 'equal');
  v_total bigint := coalesce(nullif(p_config->>'total_amount', '')::bigint, 0);
  v_currency char(3) := coalesce(nullif(p_config->>'currency', ''), 'KRW');
  v_rem_round text := coalesce(nullif(p_config->>'remainder_round', ''), 'none');
  v_rem_bearer text := coalesce(nullif(p_config->>'remainder_bearer', ''), 'treasurer');
  v_status text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  v_club := public.event_item_club_id(p_item_id);
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select status into v_status from public.event_item_settlements where item_id = p_item_id;
  if v_status = 'confirmed' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  if v_payer_type not in ('club_dues', 'treasurer', 'member', 'self_pay', 'sponsor')
     or v_subsidy not in ('none', 'dues_full', 'dues_per_capita', 'sponsor')
     or v_split not in ('equal', 'tiered', 'manual')
     or v_rem_round not in ('none', '100', '1000')
     or v_rem_bearer not in ('treasurer', 'club_dues')
     or v_total < 0 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_payer_type in ('treasurer', 'member') and v_payer is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_subsidy = 'sponsor'
     and v_sponsor is null
     and v_sponsor_name is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_payer_type = 'self_pay' then
    v_total := 0;
  end if;

  insert into public.event_item_settlements as s (
    item_id, payer_type, payer_user_id, subsidy_type, subsidy_amount,
    subsidy_sponsor_user_id, subsidy_sponsor_name, split_type,
    tier_member_fee, tier_guest_fee, tier_exempt_fee,
    total_amount, currency, remainder_round, remainder_bearer, status
  ) values (
    p_item_id, v_payer_type, v_payer, v_subsidy, v_subsidy_amt,
    v_sponsor, v_sponsor_name, v_split,
    nullif(p_config->>'tier_member_fee', '')::bigint,
    nullif(p_config->>'tier_guest_fee', '')::bigint,
    nullif(p_config->>'tier_exempt_fee', '')::bigint,
    v_total, v_currency, v_rem_round, v_rem_bearer, 'draft'
  )
  on conflict (item_id) do update set
    payer_type = excluded.payer_type,
    payer_user_id = excluded.payer_user_id,
    subsidy_type = excluded.subsidy_type,
    subsidy_amount = excluded.subsidy_amount,
    subsidy_sponsor_user_id = excluded.subsidy_sponsor_user_id,
    subsidy_sponsor_name = excluded.subsidy_sponsor_name,
    split_type = excluded.split_type,
    tier_member_fee = excluded.tier_member_fee,
    tier_guest_fee = excluded.tier_guest_fee,
    tier_exempt_fee = excluded.tier_exempt_fee,
    total_amount = excluded.total_amount,
    currency = excluded.currency,
    remainder_round = excluded.remainder_round,
    remainder_bearer = excluded.remainder_bearer,
    updated_at = now();

  -- 정산 줄: 항목 참석자(옵트아웃 헬퍼) 시드
  insert into public.event_item_settlement_lines as l (
    item_id, user_id, included, amount, amount_fixed, tier, guest_count
  )
  select
    p_item_id,
    a.user_id,
    true,
    0,
    false,
    'member',
    a.guest_count
  from public.event_item_attendees(p_item_id) a
  on conflict (item_id, user_id) do update
  set guest_count = excluded.guest_count,
      updated_at = now()
  where l.amount_fixed is not true
    and l.transfer_status = 'unpaid';

  return jsonb_build_object('ok', true, 'item_id', p_item_id);
end;
$$;


create or replace function public.save_settlement_lines(
  p_item_id uuid,
  p_lines jsonb,
  p_remainder_amount bigint default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_settlement public.event_item_settlements%rowtype;
  v_el jsonb;
  v_user uuid;
  v_amount bigint;
  v_old bigint;
  v_included boolean;
  v_fixed boolean;
  v_sum bigint := 0;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  v_club := public.event_item_club_id(p_item_id);
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_settlement from public.event_item_settlements where item_id = p_item_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_settlement.payer_type = 'self_pay' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_lines) <> 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  for v_el in select * from jsonb_array_elements(p_lines)
  loop
    v_user := nullif(v_el->>'user_id', '')::uuid;
    v_amount := coalesce(nullif(v_el->>'amount', '')::bigint, 0);
    v_included := coalesce((v_el->>'included')::boolean, true);
    v_fixed := coalesce((v_el->>'amount_fixed')::boolean, false);
    if v_user is null or v_amount < 0 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if not v_included then
      v_amount := 0;
    end if;

    select amount into v_old
    from public.event_item_settlement_lines
    where item_id = p_item_id and user_id = v_user;

    insert into public.event_item_settlement_lines as l (
      item_id, user_id, included, amount, amount_fixed, tier, guest_count
    ) values (
      p_item_id, v_user, v_included, v_amount, v_fixed,
      coalesce(nullif(v_el->>'tier', ''), 'member'),
      coalesce(nullif(v_el->>'guest_count', '')::int, 0)
    )
    on conflict (item_id, user_id) do update set
      included = excluded.included,
      amount = excluded.amount,
      amount_fixed = excluded.amount_fixed,
      tier = excluded.tier,
      guest_count = excluded.guest_count,
      updated_at = now();

    if v_old is not null and v_old is distinct from v_amount then
      insert into public.event_item_settlement_logs (item_id, user_id, actor_id, old_amount, new_amount)
      values (p_item_id, v_user, v_uid, v_old, v_amount);
      if v_settlement.status = 'confirmed' and v_amount > 0 then
        perform public.enqueue_notification(
          v_user, v_club, 'settlement.amount_changed',
          'push.settlement.amount_changed.title',
          'push.settlement.amount_changed.body',
          jsonb_build_object('item_id', p_item_id, 'old_amount', v_old, 'new_amount', v_amount),
          '/event/' || (select event_id::text from public.event_items where id = p_item_id) || '/settlement/' || p_item_id::text,
          'settlement.amount:' || p_item_id::text || ':' || v_user::text,
          now()
        );
      end if;
    end if;

    if v_included then
      v_sum := v_sum + v_amount;
    end if;
  end loop;

  update public.event_item_settlements
  set remainder_amount = coalesce(p_remainder_amount, 0),
      updated_at = now()
  where item_id = p_item_id;

  return jsonb_build_object(
    'ok', true,
    'allocated_sum', v_sum,
    'difference', v_settlement.total_amount - v_sum
  );
end;
$$;

create or replace function public._settlement_write_ledger(p_item_id uuid, p_actor uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s public.event_item_settlements%rowtype;
  v_item public.event_items%rowtype;
  v_club uuid;
  v_event uuid;
  v_expense bigint := 0;
  v_attendees int;
  v_existing uuid;
begin
  select * into v_s from public.event_item_settlements where item_id = p_item_id;
  select * into v_item from public.event_items where id = p_item_id;
  v_club := public.event_item_club_id(p_item_id);
  v_event := v_item.event_id;

  -- 기존 활성 장부(정정 아닌) 역분개
  for v_existing in
    select id from public.club_ledger_entries
    where item_id = p_item_id and reverses_id is null
      and entry_type <> 'settlement_correction'
      and not exists (
        select 1 from public.club_ledger_entries c where c.reverses_id = club_ledger_entries.id
      )
  loop
    insert into public.club_ledger_entries (
      club_id, entry_type, amount, currency, event_id, item_id, note, reverses_id, created_by
    )
    select club_id, 'settlement_correction', amount, currency, event_id, item_id,
           '정산 수정 정정', v_existing, p_actor
    from public.club_ledger_entries where id = v_existing;
  end loop;

  if v_s.payer_type = 'self_pay' then
    return;
  end if;

  if v_s.payer_type = 'club_dues' then
    v_expense := v_s.total_amount;
  elsif v_s.subsidy_type = 'dues_full' then
    v_expense := v_s.total_amount;
  elsif v_s.subsidy_type = 'dues_per_capita' then
    select count(*)::int into v_attendees
    from public.event_item_settlement_lines l
    where l.item_id = p_item_id and l.included;
    v_expense := coalesce(v_s.subsidy_amount, 0) * coalesce(v_attendees, 0);
  end if;

  if v_expense > 0 then
    insert into public.club_ledger_entries (
      club_id, entry_type, amount, currency, event_id, item_id, note, created_by
    ) values (
      v_club, 'dues_expense', v_expense, v_s.currency, v_event, p_item_id,
      '정산 회비 지출: ' || v_item.title, p_actor
    );
  end if;

  if v_s.subsidy_type = 'sponsor' and coalesce(v_s.subsidy_amount, 0) > 0 then
    insert into public.club_ledger_entries (
      club_id, entry_type, amount, currency, event_id, item_id, note, created_by
    ) values (
      v_club, 'sponsor_income', v_s.subsidy_amount, v_s.currency, v_event, p_item_id,
      '정산 찬조: ' || coalesce(v_s.subsidy_sponsor_name, ''), p_actor
    );
    insert into public.sponsorships (
      club_id, sponsor_user_id, sponsor_name, kind, amount, currency,
      received_on, event_id, visibility, note, recorded_by
    ) values (
      v_club, v_s.subsidy_sponsor_user_id, v_s.subsidy_sponsor_name, 'cash',
      v_s.subsidy_amount, v_s.currency, (timezone('utc', now()))::date,
      v_event, 'members', '정산 자동: ' || v_item.title, p_actor
    );
  end if;

  if v_s.remainder_bearer = 'club_dues' and v_s.remainder_amount <> 0 then
    insert into public.club_ledger_entries (
      club_id, entry_type, amount, currency, event_id, item_id, note, created_by
    ) values (
      v_club, 'remainder_dues', abs(v_s.remainder_amount), v_s.currency, v_event, p_item_id,
      '정산 끝전 회비', p_actor
    );
  end if;
end;
$$;

revoke all on function public._settlement_write_ledger(uuid, uuid) from public, anon, authenticated;

create or replace function public.confirm_event_item_settlement(p_item_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_s public.event_item_settlements%rowtype;
  v_sum bigint;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  v_club := public.event_item_club_id(p_item_id);
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_s from public.event_item_settlements where item_id = p_item_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_s.payer_type = 'self_pay' then
    update public.event_item_settlements
    set status = 'confirmed', confirmed_at = now(), confirmed_by = v_uid
    where item_id = p_item_id;
    return jsonb_build_object('ok', true, 'self_pay', true);
  end if;

  select coalesce(sum(amount), 0) into v_sum
  from public.event_item_settlement_lines
  where item_id = p_item_id and included;

  -- 합계 일치, 또는 끝전을 회비가 부담하는 경우만 확정
  if v_s.total_amount is distinct from v_sum
     and not (
       v_s.remainder_bearer = 'club_dues'
       and v_s.total_amount - v_sum = coalesce(v_s.remainder_amount, 0)
     ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  update public.event_item_settlements
  set status = 'confirmed', confirmed_at = now(), confirmed_by = v_uid
  where item_id = p_item_id;

  perform public._settlement_write_ledger(p_item_id, v_uid);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.get_event_item_settlement(p_item_id uuid)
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
  v_collector boolean;
  v_s public.event_item_settlements%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  v_club := public.event_item_club_id(p_item_id);
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  v_admin := public.is_club_admin(v_club);
  v_collector := public.is_settlement_collector(p_item_id, v_uid);

  select * into v_s from public.event_item_settlements where item_id = p_item_id;

  return jsonb_build_object(
    'item_id', p_item_id,
    'settlement', case when v_s.item_id is null then null else to_jsonb(v_s) end,
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', l.user_id,
        'name', coalesce(nullif(cm.display_name, ''), p.nickname),
        'is_placeholder', p.is_placeholder,
        'included', l.included,
        'amount', l.amount,
        'amount_fixed', l.amount_fixed,
        'tier', l.tier,
        'guest_count', l.guest_count,
        'transfer_status', case
          when v_admin or v_collector or l.user_id = v_uid then l.transfer_status
          else null end,
        'claimed_at', case when v_admin or v_collector or l.user_id = v_uid then l.claimed_at else null end,
        'amount_at_claim', case when v_admin or v_collector or l.user_id = v_uid then l.amount_at_claim else null end,
        'delta', case
          when (v_admin or v_collector or l.user_id = v_uid)
               and l.amount_at_claim is not null
            then l.amount - l.amount_at_claim
          else null end
      ) order by coalesce(nullif(cm.display_name, ''), p.nickname))
      from public.event_item_settlement_lines l
      join public.profiles p on p.id = l.user_id
      left join public.club_members cm on cm.club_id = v_club and cm.user_id = l.user_id
      where l.item_id = p_item_id
        and (v_admin or v_collector or l.user_id = v_uid)
    ), '[]'::jsonb),
    'my_line', (
      select jsonb_build_object(
        'amount', l.amount,
        'transfer_status', l.transfer_status,
        'amount_at_claim', l.amount_at_claim,
        'delta', case when l.amount_at_claim is not null then l.amount - l.amount_at_claim else null end,
        'collector_name', coalesce(
          (select coalesce(nullif(cm2.display_name, ''), pr2.nickname)
           from public.profiles pr2
           left join public.club_members cm2 on cm2.club_id = v_club and cm2.user_id = pr2.id
           where pr2.id = v_s.payer_user_id),
          null
        )
      )
      from public.event_item_settlement_lines l
      where l.item_id = p_item_id and l.user_id = v_uid and l.included and l.amount > 0
    ),
    'is_collector', v_collector,
    'is_admin', v_admin
  );
end;
$$;

create or replace function public.claim_settlement_payment(p_item_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_s public.event_item_settlements%rowtype;
  v_line public.event_item_settlement_lines%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  v_club := public.event_item_club_id(p_item_id);
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  select * into v_s from public.event_item_settlements where item_id = p_item_id;
  if not found or v_s.status <> 'confirmed' or v_s.payer_type = 'self_pay' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  select * into v_line from public.event_item_settlement_lines
  where item_id = p_item_id and user_id = v_uid;
  if not found or not v_line.included or v_line.amount <= 0 then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if v_line.transfer_status = 'confirmed' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  update public.event_item_settlement_lines
  set transfer_status = 'claimed',
      claimed_at = now(),
      amount_at_claim = amount,
      updated_at = now()
  where item_id = p_item_id and user_id = v_uid;

  return jsonb_build_object('ok', true, 'transfer_status', 'claimed');
end;
$$;

create or replace function public.confirm_settlement_payment(
  p_item_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_s public.event_item_settlements%rowtype;
  v_placeholder boolean;
  v_updated int;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  v_club := public.event_item_club_id(p_item_id);
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_settlement_collector(p_item_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  -- 대납 회원은 자기 수금만
  if not public.is_club_admin(v_club) then
    select * into v_s from public.event_item_settlements where item_id = p_item_id;
    if v_s.payer_user_id is distinct from v_uid then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
  end if;

  select is_placeholder into v_placeholder from public.profiles where id = p_user_id;

  update public.event_item_settlement_lines
  set transfer_status = 'confirmed',
      confirmed_at = now(),
      confirmed_by = v_uid,
      claimed_at = coalesce(claimed_at, now()),
      amount_at_claim = coalesce(amount_at_claim, amount),
      updated_at = now()
  where item_id = p_item_id and user_id = p_user_id and included and amount > 0;
  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  return jsonb_build_object('ok', true, 'placeholder_direct', coalesce(v_placeholder, false));
end;
$$;

create or replace function public.send_settlement_reminders(p_item_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_day date := (timezone('utc', now()))::date;
  v_member uuid;
  v_count int := 0;
  v_nid uuid;
  v_event uuid;
  v_title text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_settlement_collector(p_item_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  v_club := public.event_item_club_id(p_item_id);
  select event_id, title into v_event, v_title from public.event_items where id = p_item_id;

  if exists (
    select 1 from public.event_settlement_remind_log
    where item_id = p_item_id and day = v_day
  ) then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  for v_member in
    select l.user_id
    from public.event_item_settlement_lines l
    join public.profiles p on p.id = l.user_id
    where l.item_id = p_item_id
      and l.included and l.amount > 0
      and l.transfer_status = 'none'
      and coalesce(p.is_placeholder, false) = false
  loop
    v_nid := public.enqueue_notification(
      v_member, v_club, 'settlement.reminder',
      'push.settlement.reminder.title',
      'push.settlement.reminder.body',
      jsonb_build_object('item_id', p_item_id, 'title', v_title),
      '/event/' || v_event::text || '/settlement/' || p_item_id::text,
      'settlement.reminder:' || p_item_id::text || ':' || v_day::text,
      now()
    );
    if v_nid is not null then
      v_count := v_count + 1;
    end if;
  end loop;

  insert into public.event_settlement_remind_log (item_id, day, sent_by, sent_count)
  values (p_item_id, v_day, v_uid, v_count);

  return v_count;
end;
$$;

-- ══════════════════════════════════════════════════════════════
-- 8. 선입금 · 영수증 · OCR 쿼터 · 장부 조회
-- ══════════════════════════════════════════════════════════════

create or replace function public.upsert_event_prepaid(p_event_id uuid, p_config jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_amount bigint := nullif(p_config->>'amount_per_person', '')::bigint;
  v_policy text := coalesce(nullif(p_config->>'balance_policy', ''), 'to_dues');
  v_kinds text[];
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select club_id into v_club from public.events where id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_amount is null or v_amount < 0 or v_policy not in ('to_dues', 'refund', 'extra_charge') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if p_config ? 'included_kinds' and jsonb_typeof(p_config->'included_kinds') = 'array' then
    select coalesce(array_agg(x), '{round,lunch,dinner}')
    into v_kinds
    from jsonb_array_elements_text(p_config->'included_kinds') as x;
  else
    v_kinds := '{round,lunch,dinner}';
  end if;

  insert into public.event_prepaid (
    event_id, amount_per_person, currency, included_kinds, balance_policy, updated_by
  ) values (
    p_event_id, v_amount, coalesce(nullif(p_config->>'currency', ''), 'KRW'),
    v_kinds, v_policy, v_uid
  )
  on conflict (event_id) do update set
    amount_per_person = excluded.amount_per_person,
    currency = excluded.currency,
    included_kinds = excluded.included_kinds,
    balance_policy = excluded.balance_policy,
    updated_by = v_uid,
    updated_at = now();

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.attach_event_item_receipt(
  p_item_id uuid,
  p_media_id uuid,
  p_ocr_json jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_media_club uuid;
  v_id uuid;
  v_cnt int;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  v_club := public.event_item_club_id(p_item_id);
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_settlement_collector(p_item_id, v_uid)
     and not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select club_id into v_media_club from public.media where id = p_media_id and status = 'ready';
  if v_media_club is null or v_media_club is distinct from v_club then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select count(*)::int into v_cnt from public.event_item_receipts where item_id = p_item_id;
  if v_cnt >= 3 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.event_item_receipts (item_id, media_id, uploaded_by, ocr_json)
  values (p_item_id, p_media_id, v_uid, p_ocr_json)
  on conflict (item_id, media_id) do update set ocr_json = coalesce(excluded.ocr_json, event_item_receipts.ocr_json)
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.list_event_item_receipts(p_item_id uuid)
returns jsonb
language plpgsql
stable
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
  v_club := public.event_item_club_id(p_item_id);
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  -- RLS-equivalent: admin or attending (옵트아웃)
  if not public.is_club_admin(v_club)
     and not public.event_item_user_attending(p_item_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id,
      'media_id', r.media_id,
      'uploaded_by', r.uploaded_by,
      'ocr_json', r.ocr_json,
      'created_at', r.created_at
    ) order by r.created_at)
    from public.event_item_receipts r
    where r.item_id = p_item_id
  ), '[]'::jsonb);
end;
$$;

create or replace function public.consume_receipt_ocr_quota(
  p_club_id uuid,
  p_item_id uuid,
  p_limit int default 20
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (timezone('utc', now()))::date;
  v_count int;
  v_item_club uuid;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_club_id is null or p_item_id is null or p_limit is null or p_limit < 1 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  v_item_club := public.event_item_club_id(p_item_id);
  if v_item_club is distinct from p_club_id then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id)
     and not public.is_settlement_collector(p_item_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  insert into public.club_receipt_ocr_usage (club_id, day, count)
  values (p_club_id, v_day, 1)
  on conflict (club_id, day) do update
    set count = public.club_receipt_ocr_usage.count + 1,
        updated_at = now()
  where public.club_receipt_ocr_usage.count < p_limit
  returning count into v_count;

  if v_count is null then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;
  return greatest(p_limit - v_count, 0);
end;
$$;

create or replace function public.list_club_ledger(p_club_id uuid, p_year int default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_year int := coalesce(p_year, extract(year from timezone('utc', now()))::int);
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', e.id,
      'entry_type', e.entry_type,
      'amount', e.amount,
      'currency', e.currency,
      'event_id', e.event_id,
      'item_id', e.item_id,
      'note', e.note,
      'reverses_id', e.reverses_id,
      'created_at', e.created_at
    ) order by e.created_at desc)
    from public.club_ledger_entries e
    where e.club_id = p_club_id
      and extract(year from e.created_at)::int = v_year
  ), '[]'::jsonb);
end;
$$;


create or replace function public.get_item_attendance_summary(p_item_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_members int;
  v_guests int;
  v_title text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  v_club := public.event_item_club_id(p_item_id);
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select title into v_title from public.event_items where id = p_item_id;
  select count(*)::int, coalesce(sum(guest_count), 0)::int
    into v_members, v_guests
  from public.event_item_attendees(p_item_id);

  return jsonb_build_object(
    'item_id', p_item_id,
    'title', v_title,
    'member_count', coalesce(v_members, 0),
    'guest_count', coalesce(v_guests, 0),
    'total_heads', coalesce(v_members, 0) + coalesce(v_guests, 0)
  );
end;
$$;


-- 영수증 미디어: 항목 참석자·운영진만

create or replace function public.can_view_ready_media(p_media_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v public.media%rowtype;
begin
  if auth.uid() is null then
    return false;
  end if;
  select * into v from public.media where id = p_media_id;
  if not found then
    return false;
  end if;
  if v.status <> 'ready' then
    return false;
  end if;
  if not public.is_club_member(v.club_id) then
    return false;
  end if;

  if exists (select 1 from public.event_item_receipts r where r.media_id = p_media_id) then
    return exists (
      select 1
      from public.event_item_receipts r
      join public.event_items i on i.id = r.item_id
      join public.events e on e.id = i.event_id
      where r.media_id = p_media_id
        and (
          public.is_club_admin(e.club_id)
          or public.event_item_user_attending(i.id, auth.uid())
        )
    );
  end if;

  if v.album_id is null then
    return true;
  end if;
  return exists (
    select 1 from public.albums a
    where a.id = v.album_id
      and (a.visibility = 'members' or public.is_club_admin(v.club_id))
  );
end;
$$;


revoke all on function public.can_view_ready_media(uuid) from public, anon, authenticated;
grant execute on function public.can_view_ready_media(uuid) to authenticated, service_role;

-- ══════════════════════════════════════════════════════════════
-- 9. list_event_players: 라운드 항목 참석자만 (있을 때)
-- ══════════════════════════════════════════════════════════════



create or replace function public.list_event_players(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_club uuid;
  v_sport public.sport_code;
  v_has_attendance boolean;
  v_round uuid;
  v_has_round_rsvp boolean;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select e.club_id, c.sport
    into v_club, v_sport
  from public.events e
  join public.clubs c on c.id = e.club_id
  where e.id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select i.id into v_round
  from public.event_items i
  where i.event_id = p_event_id and i.kind = 'round'
  limit 1;

  -- 라운드에 항목 응답 행이 있으면 옵트아웃 헬퍼 (행 없음=참석).
  -- 행이 없으면 기존 출석·going 규칙 유지 (월례회 자동 라운드와 출석 확정 공존).
  if v_round is not null then
    select exists (
      select 1 from public.event_item_rsvps r where r.item_id = v_round
    ) into v_has_round_rsvp;

    if v_has_round_rsvp then
      return coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'user_id', x.user_id,
              'name', x.name,
              'is_placeholder', x.is_placeholder
            )
            order by x.name
          )
          from (
            select
              a.user_id,
              coalesce(nullif(cm.display_name, ''), p.nickname) as name,
              p.is_placeholder
            from public.event_item_attendees(v_round) a
            join public.profiles p on p.id = a.user_id
            left join public.club_members cm
              on cm.club_id = v_club and cm.user_id = a.user_id
          ) x
        ),
        '[]'::jsonb
      );
    end if;
  end if;

  if v_sport = 'golf' then
    return coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'user_id', x.user_id,
            'name', x.name,
            'is_placeholder', x.is_placeholder
          )
          order by x.name
        )
        from (
          select
            ids.user_id,
            coalesce(nullif(cm.display_name, ''), p.nickname) as name,
            p.is_placeholder
          from (
            select a.user_id from public.attendance a where a.event_id = p_event_id
            union
            select r.user_id from public.event_rsvps r
            where r.event_id = p_event_id and r.status = 'going'
          ) ids
          join public.profiles p on p.id = ids.user_id
          left join public.club_members cm
            on cm.club_id = v_club and cm.user_id = ids.user_id
        ) x
      ),
      '[]'::jsonb
    );
  end if;

  select exists (
    select 1 from public.attendance a where a.event_id = p_event_id
  ) into v_has_attendance;

  if v_has_attendance then
    return coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'user_id', x.user_id,
            'name', x.name,
            'is_placeholder', x.is_placeholder
          )
          order by x.name
        )
        from (
          select
            a.user_id,
            coalesce(nullif(cm.display_name, ''), p.nickname) as name,
            p.is_placeholder
          from public.attendance a
          join public.profiles p on p.id = a.user_id
          left join public.club_members cm
            on cm.club_id = v_club and cm.user_id = a.user_id
          where a.event_id = p_event_id
        ) x
      ),
      '[]'::jsonb
    );
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'user_id', x.user_id,
          'name', x.name,
          'is_placeholder', x.is_placeholder
        )
        order by x.responded_at, x.name
      )
      from (
        select
          r.user_id,
          coalesce(nullif(cm.display_name, ''), p.nickname) as name,
          p.is_placeholder,
          r.responded_at
        from public.event_rsvps r
        join public.profiles p on p.id = r.user_id
        left join public.club_members cm
          on cm.club_id = v_club and cm.user_id = r.user_id
        where r.event_id = p_event_id
          and r.status = 'going'
      ) x
    ),
    '[]'::jsonb
  );
end;
$$;



revoke all on function public.list_event_players(uuid) from public, anon, authenticated;
grant execute on function public.list_event_players(uuid) to authenticated;

-- get_event_detail: items 요약 추가

create or replace function public.get_event_detail(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_club uuid;
  v_uid uuid := auth.uid();
begin
  select club_id into v_club from public.events where id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return (
    select jsonb_build_object(
      'event', jsonb_build_object(
        'id', e.id,
        'club_id', e.club_id,
        'title', e.title,
        'starts_at', e.starts_at,
        'ends_at', e.ends_at,
        'place_name', e.place_name,
        'place_url', e.place_url,
        'capacity', e.capacity,
        'rsvp_deadline', e.rsvp_deadline,
        'kind', e.kind,
        'handicap_policy_id', e.handicap_policy_id,
        'series_id', e.series_id,
        'cancelled_at', e.cancelled_at,
        'cancel_reason', e.cancel_reason
      ),
      'my_rsvp', (
        select jsonb_build_object('status', r.status, 'waitlist_pos', r.waitlist_pos)
        from event_rsvps r where r.event_id = e.id and r.user_id = v_uid
      ),
      'going', coalesce((
        select jsonb_agg(jsonb_build_object(
          'user_id', r.user_id,
          'name', coalesce(nullif(cm.display_name, ''), p.nickname)
        ) order by r.responded_at)
        from event_rsvps r
        join profiles p on p.id = r.user_id
        left join club_members cm on cm.club_id = e.club_id and cm.user_id = r.user_id
        where r.event_id = e.id and r.status = 'going'
      ), '[]'::jsonb),
      'going_count', (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'going'),
      'waitlist_count', (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'waitlist'),
      'maybe_count', (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'maybe'),
      'not_going_count', (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'not_going'),
      'facilitators', coalesce((
        select jsonb_agg(jsonb_build_object(
          'user_id', f.user_id,
          'name', coalesce(nullif(cm.display_name, ''), p.nickname)
        ) order by coalesce(nullif(cm.display_name, ''), p.nickname))
        from event_facilitators f
        join profiles p on p.id = f.user_id
        left join club_members cm on cm.club_id = e.club_id and cm.user_id = f.user_id
        where f.event_id = e.id
      ), '[]'::jsonb),
      'team_sheet_status', (
        select case
          when public.can_make_teams(e.id) then s.status
          when s.status = 'final'
            and public.team_sheet_is_revealed(s.reveal_mode, s.reveal_at, s.revealed_at)
            then s.status
          else null
        end
        from team_sheets s
        where s.event_id = e.id
        order by s.updated_at desc
        limit 1
      ),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', i.id,
          'kind', i.kind,
          'title', i.title,
          'my_attending', public.event_item_user_attending(i.id, v_uid),
          'attending_count', (
            select count(*)::int from public.event_item_attendees(i.id)
          )
        ) order by i.sort_order, i.created_at)
        from public.event_items i
        where i.event_id = e.id
      ), '[]'::jsonb),
      'my_item_summary', (
        select string_agg(i.title, '·' order by i.sort_order, i.created_at)
        from public.event_items i
        where i.event_id = e.id
          and public.event_item_user_attending(i.id, v_uid)
      )
    )
    from events e where e.id = p_event_id
  );
end;
$$;


revoke all on function public.get_event_detail(uuid) from public, anon, authenticated;
grant execute on function public.get_event_detail(uuid) to authenticated;

-- ══════════════════════════════════════════════════════════════
-- 10. 회원 병합 대상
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
    ('event_settlement_remind_log', 'sent_by')
$$;

revoke execute on function public.merge_member_reference_targets()
  from public, anon, authenticated;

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
    ('user_upload_daily', 'user_id'),
    ('media_edge_idempotency', 'user_id'),
    -- T-074: PK (user_id)
    ('platform_admins', 'user_id'),
    ('member_scorecard_ocr_usage', 'user_id'),
    ('event_item_rsvps', 'user_id'),
    ('event_item_settlement_lines', 'user_id')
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
    elsif r.table_name = 'media_edge_idempotency' and r.column_name = 'user_id' then
      delete from public.media_edge_idempotency f
      using public.media_edge_idempotency t
      where f.user_id = p_from and t.user_id = p_to
        and t.scope = f.scope and t.key = f.key;
      update public.media_edge_idempotency set user_id = p_to where user_id = p_from;

    elsif r.table_name = 'member_scorecard_ocr_usage' and r.column_name = 'user_id' then
      update public.member_scorecard_ocr_usage t
      set count = t.count + f.count,
          updated_at = greatest(t.updated_at, f.updated_at)
      from public.member_scorecard_ocr_usage f
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.usage_date = f.usage_date;
      delete from public.member_scorecard_ocr_usage f
      using public.member_scorecard_ocr_usage t
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.usage_date = f.usage_date;
      update public.member_scorecard_ocr_usage set user_id = p_to where user_id = p_from;

    elsif r.table_name = 'event_item_rsvps' and r.column_name = 'user_id' then
      update public.event_item_rsvps t
      set attending = (t.attending or f.attending),
          guest_count = greatest(t.guest_count, f.guest_count),
          guest_names = case when cardinality(f.guest_names) > cardinality(t.guest_names) then f.guest_names else t.guest_names end,
          responded_at = greatest(t.responded_at, f.responded_at),
          set_by = coalesce(t.set_by, f.set_by)
      from public.event_item_rsvps f
      where f.user_id = p_from and t.user_id = p_to and t.item_id = f.item_id;
      delete from public.event_item_rsvps f using public.event_item_rsvps t
      where f.user_id = p_from and t.user_id = p_to and t.item_id = f.item_id;
      update public.event_item_rsvps set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'event_item_settlement_lines' and r.column_name = 'user_id' then
      update public.event_item_settlement_lines t
      set included = (t.included or f.included),
          amount = case
            when t.transfer_status = 'confirmed' then t.amount
            when f.transfer_status = 'confirmed' then f.amount
            when t.amount_fixed and not f.amount_fixed then t.amount
            when f.amount_fixed and not t.amount_fixed then f.amount
            else greatest(t.amount, f.amount)
          end,
          amount_fixed = (t.amount_fixed or f.amount_fixed),
          transfer_status = case
            when t.transfer_status = 'confirmed' or f.transfer_status = 'confirmed' then 'confirmed'
            when t.transfer_status = 'claimed' or f.transfer_status = 'claimed' then 'claimed'
            else 'none'
          end,
          claimed_at = coalesce(t.claimed_at, f.claimed_at),
          amount_at_claim = coalesce(t.amount_at_claim, f.amount_at_claim),
          confirmed_at = coalesce(t.confirmed_at, f.confirmed_at),
          confirmed_by = coalesce(t.confirmed_by, f.confirmed_by),
          guest_count = greatest(t.guest_count, f.guest_count)
      from public.event_item_settlement_lines f
      where f.user_id = p_from and t.user_id = p_to and t.item_id = f.item_id;
      delete from public.event_item_settlement_lines f using public.event_item_settlement_lines t
      where f.user_id = p_from and t.user_id = p_to and t.item_id = f.item_id;
      update public.event_item_settlement_lines set user_id = p_to where user_id = p_from;

    elsif r.table_name = 'platform_admins' and r.column_name = 'user_id' then
      delete from public.platform_admins where user_id = p_from
        and exists (select 1 from public.platform_admins t where t.user_id = p_to);
      update public.platform_admins set user_id = p_to where user_id = p_from;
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

revoke execute on function public.merge_member_reference_targets()
  from public, anon, authenticated;
revoke execute on function public.merge_member_composite_key_targets()
  from public, anon, authenticated;
revoke execute on function public.merge_member_references(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.merge_member_references(uuid, uuid) to service_role;

-- ══════════════════════════════════════════════════════════════
-- 11. RPC grants
-- ══════════════════════════════════════════════════════════════

revoke all on function public.list_event_items(uuid) from public, anon, authenticated;
grant execute on function public.list_event_items(uuid) to authenticated;

revoke all on function public.upsert_event_item(jsonb) from public, anon, authenticated;
grant execute on function public.upsert_event_item(jsonb) to authenticated;

revoke all on function public.delete_event_item(uuid) from public, anon, authenticated;
grant execute on function public.delete_event_item(uuid) to authenticated;

revoke all on function public.set_event_item_rsvp(uuid, boolean, int, text[]) from public, anon, authenticated;
grant execute on function public.set_event_item_rsvp(uuid, boolean, int, text[]) to authenticated;

revoke all on function public.set_member_item_rsvp(uuid, uuid, boolean, int, text[]) from public, anon, authenticated;
grant execute on function public.set_member_item_rsvp(uuid, uuid, boolean, int, text[]) to authenticated;

revoke all on function public.list_event_item_rsvps(uuid) from public, anon, authenticated;
grant execute on function public.list_event_item_rsvps(uuid) to authenticated;

revoke all on function public.upsert_event_item_settlement(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.upsert_event_item_settlement(uuid, jsonb) to authenticated;

revoke all on function public.save_settlement_lines(uuid, jsonb, bigint) from public, anon, authenticated;
grant execute on function public.save_settlement_lines(uuid, jsonb, bigint) to authenticated;

revoke all on function public.confirm_event_item_settlement(uuid) from public, anon, authenticated;
grant execute on function public.confirm_event_item_settlement(uuid) to authenticated;

revoke all on function public.get_event_item_settlement(uuid) from public, anon, authenticated;
grant execute on function public.get_event_item_settlement(uuid) to authenticated;

revoke all on function public.claim_settlement_payment(uuid) from public, anon, authenticated;
grant execute on function public.claim_settlement_payment(uuid) to authenticated;

revoke all on function public.confirm_settlement_payment(uuid, uuid) from public, anon, authenticated;
grant execute on function public.confirm_settlement_payment(uuid, uuid) to authenticated;

revoke all on function public.send_settlement_reminders(uuid) from public, anon, authenticated;
grant execute on function public.send_settlement_reminders(uuid) to authenticated;

revoke all on function public.upsert_event_prepaid(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.upsert_event_prepaid(uuid, jsonb) to authenticated;

revoke all on function public.attach_event_item_receipt(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.attach_event_item_receipt(uuid, uuid, jsonb) to authenticated;

revoke all on function public.list_event_item_receipts(uuid) from public, anon, authenticated;
grant execute on function public.list_event_item_receipts(uuid) to authenticated;

revoke all on function public.consume_receipt_ocr_quota(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.consume_receipt_ocr_quota(uuid, uuid, int) to authenticated;

revoke all on function public.list_club_ledger(uuid, int) from public, anon, authenticated;
grant execute on function public.list_club_ledger(uuid, int) to authenticated;

revoke all on function public.get_item_attendance_summary(uuid) from public, anon, authenticated;
grant execute on function public.get_item_attendance_summary(uuid) to authenticated;
