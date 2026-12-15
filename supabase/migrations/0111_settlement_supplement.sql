-- CLU-186 정산 보완: 선입금 수금·납부방법·프리셋·임박취소 (0111)
-- 개별 선입금 확인 ↔ prepaid_income(payment_id) 링크. 정산 줄 입금 확인은 장부 미기록(0110).

-- ══════════════════════════════════════════════════════════════
-- 1. 스키마
-- ══════════════════════════════════════════════════════════════

alter table public.event_item_settlement_lines
  add column if not exists method text not null default 'transfer'
    check (method in ('transfer', 'cash'));

comment on column public.event_item_settlement_lines.method is 'transfer | cash';

alter table public.club_settings
  add column if not exists settlement_preset text
    check (settlement_preset is null or settlement_preset in (
      'golf_monthly', 'flat_cash', 'split_transfer', 'dues_all', 'self_pay'
    )),
  add column if not exists settlement_preset_config jsonb not null default '{}'::jsonb,
  add column if not exists cancel_deadline_days int
    check (cancel_deadline_days is null or cancel_deadline_days between 0 and 30),
  add column if not exists late_cancel_policy text
    check (late_cancel_policy is null or late_cancel_policy in (
      'full_charge', 'percent_charge', 'substitute_first'
    )),
  add column if not exists late_cancel_percent int
    check (late_cancel_percent is null or late_cancel_percent between 0 and 100);

comment on column public.club_settings.settlement_preset is '클럽 기본 정산 방식 프리셋';
comment on column public.club_settings.cancel_deadline_days is '임박 취소 마감(일). starts_at 기준';

create table public.event_prepaid_payments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  user_id uuid not null references public.profiles,
  amount bigint not null check (amount >= 0),
  method text not null default 'transfer' check (method in ('transfer', 'cash')),
  status text not null default 'none' check (status in ('none', 'claimed', 'confirmed')),
  claimed_at timestamptz,
  amount_at_claim bigint,
  confirmed_at timestamptz,
  confirmed_by uuid references public.profiles,
  refund_status text not null default 'none'
    check (refund_status in ('none', 'pending', 'refunded', 'waived', 'charged')),
  balance_amount bigint,
  updated_at timestamptz not null default now(),
  unique (event_id, user_id)
);
comment on table public.event_prepaid_payments is '일정 참가비 선입금 회원별 수금. CLU-186 0111';
create index event_prepaid_payments_user_idx on public.event_prepaid_payments (user_id);
create index event_prepaid_payments_event_idx on public.event_prepaid_payments (event_id);

create trigger event_prepaid_payments_set_updated_at
before update on public.event_prepaid_payments
for each row execute function public.set_updated_at();

alter table public.event_prepaid_payments enable row level security;

create policy event_prepaid_payments_select on public.event_prepaid_payments
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.events e
      where e.id = event_id and public.is_club_admin(e.club_id)
    )
    or exists (
      select 1 from public.events e
      join public.club_settings s on s.club_id = e.club_id
      where e.id = event_id and s.payer_user_id = auth.uid()
    )
  );

revoke all on table public.event_prepaid_payments from public, anon, authenticated;
grant select on table public.event_prepaid_payments to authenticated;
grant all on table public.event_prepaid_payments to service_role;

create table public.event_prepaid_remind_log (
  event_id uuid not null references public.events on delete cascade,
  day date not null,
  sent_by uuid not null references public.profiles,
  sent_count int not null default 0,
  primary key (event_id, day)
);

alter table public.event_prepaid_remind_log enable row level security;
revoke all on table public.event_prepaid_remind_log from public, anon, authenticated;
grant all on table public.event_prepaid_remind_log to service_role;

create table public.event_late_cancels (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  user_id uuid not null references public.profiles,
  canceled_at timestamptz not null default now(),
  policy_applied text not null
    check (policy_applied in ('full_charge', 'percent_charge', 'substitute_first')),
  fee_amount bigint not null default 0 check (fee_amount >= 0),
  status text not null default 'pending_substitute'
    check (status in (
      'pending_substitute', 'substituted', 'charged', 'waived', 'open', 'withdrawn'
    )),
  substitute_user_id uuid references public.profiles,
  substitute_guest_name text,
  waived_by uuid references public.profiles,
  waive_reason text,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);
comment on table public.event_late_cancels is '임박 취소·위약·대체. CLU-186 0111';
create index event_late_cancels_event_idx on public.event_late_cancels (event_id);

alter table public.event_late_cancels enable row level security;

create policy event_late_cancels_select on public.event_late_cancels
  for select to authenticated
  using (
    user_id = auth.uid()
    or substitute_user_id = auth.uid()
    or exists (
      select 1 from public.events e
      where e.id = event_id and public.is_club_admin(e.club_id)
    )
  );

revoke all on table public.event_late_cancels from public, anon, authenticated;
grant select on table public.event_late_cancels to authenticated;
grant all on table public.event_late_cancels to service_role;

-- 장부: payment 링크 + entry_type 확장
alter table public.club_ledger_entries
  add column if not exists prepaid_payment_id uuid
    references public.event_prepaid_payments on delete set null;

alter table public.club_ledger_entries drop constraint if exists club_ledger_entries_entry_type_check;
alter table public.club_ledger_entries
  add constraint club_ledger_entries_entry_type_check check (entry_type in (
    'dues_expense', 'sponsor_income', 'prepaid_income', 'prepaid_refund',
    'remainder_dues', 'settlement_correction',
    'late_cancel_fee', 'flat_cash_surplus'
  ));

create index club_ledger_entries_prepaid_payment_idx
  on public.club_ledger_entries (prepaid_payment_id)
  where prepaid_payment_id is not null;


-- ══════════════════════════════════════════════════════════════
-- 2. 헬퍼
-- ══════════════════════════════════════════════════════════════

create or replace function public.is_event_treasurer(p_event_id uuid, p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.events e
    join public.club_settings s on s.club_id = e.club_id
    where e.id = p_event_id
      and (
        public.is_club_admin(e.club_id)
        or s.payer_user_id = p_uid
      )
  );
$$;

revoke all on function public.is_event_treasurer(uuid, uuid) from public, anon, authenticated;

create or replace function public._late_cancel_fee(p_base bigint, p_policy text, p_percent int, p_substituted boolean)
returns bigint
language sql
immutable
set search_path = public
as $$
  select case
    when p_policy = 'substitute_first' and coalesce(p_substituted, false) then 0::bigint
    when p_policy = 'substitute_first' then p_base
    when p_policy = 'full_charge' then p_base
    when p_policy = 'percent_charge' then (p_base * least(greatest(coalesce(p_percent, 0), 0), 100) / 100)
    else p_base
  end;
$$;

revoke all on function public._late_cancel_fee(bigint, text, int, boolean) from public, anon, authenticated;

-- ══════════════════════════════════════════════════════════════
-- 3. 선입금 줄 동기화 · CRUD
-- ══════════════════════════════════════════════════════════════

-- RSVP·프리셋·claim 공용. auth 없음(보안 정의자 내부 전용).
create or replace function public._sync_event_prepaid_payments(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_amount bigint;
  v_prepaid public.event_prepaid%rowtype;
begin
  select * into v_prepaid from public.event_prepaid where event_id = p_event_id;
  if not found then
    return jsonb_build_object('ok', true, 'synced', 0);
  end if;
  v_amount := v_prepaid.amount_per_person;

  -- going 회원 줄 확보
  insert into public.event_prepaid_payments (event_id, user_id, amount)
  select p_event_id, r.user_id, v_amount
  from public.event_rsvps r
  join public.profiles p on p.id = r.user_id
  where r.event_id = p_event_id
    and r.status = 'going'
    and coalesce(p.is_placeholder, false) = false
  on conflict (event_id, user_id) do update
    set amount = case
          when event_prepaid_payments.status = 'none' then excluded.amount
          else event_prepaid_payments.amount
        end,
        updated_at = now();

  -- 다시 참석: 대기 환급 해제
  update public.event_prepaid_payments pp
  set refund_status = 'none',
      updated_at = now()
  where pp.event_id = p_event_id
    and pp.refund_status = 'pending'
    and exists (
      select 1 from public.event_rsvps r
      where r.event_id = p_event_id and r.user_id = pp.user_id and r.status = 'going'
    );

  -- 불참·철회: 미확인 줄 삭제, 확인된 줄은 환급 대기로
  update public.event_prepaid_payments pp
  set refund_status = case
        when pp.status = 'confirmed' and pp.refund_status = 'none' then 'pending'
        else pp.refund_status
      end,
      updated_at = now()
  where pp.event_id = p_event_id
    and not exists (
      select 1 from public.event_rsvps r
      where r.event_id = p_event_id and r.user_id = pp.user_id and r.status = 'going'
    );

  delete from public.event_prepaid_payments pp
  where pp.event_id = p_event_id
    and pp.status = 'none'
    and not exists (
      select 1 from public.event_rsvps r
      where r.event_id = p_event_id and r.user_id = pp.user_id and r.status = 'going'
    );

  return jsonb_build_object(
    'ok', true,
    'count', (select count(*)::int from public.event_prepaid_payments where event_id = p_event_id)
  );
end;
$$;

revoke all on function public._sync_event_prepaid_payments(uuid) from public, anon, authenticated;

create or replace function public.sync_event_prepaid_payments(p_event_id uuid)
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
  select club_id into v_club from public.events where id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return public._sync_event_prepaid_payments(p_event_id);
end;
$$;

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

create or replace function public.claim_prepaid_payment(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.event_prepaid_payments%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  perform public._sync_event_prepaid_payments(p_event_id);
  select * into v_row from public.event_prepaid_payments
  where event_id = p_event_id and user_id = v_uid;
  if not found or v_row.amount <= 0 then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if v_row.status = 'confirmed' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if v_row.method = 'cash' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  update public.event_prepaid_payments
  set status = 'claimed',
      claimed_at = now(),
      amount_at_claim = amount,
      updated_at = now()
  where event_id = p_event_id and user_id = v_uid;

  return jsonb_build_object('ok', true, 'status', 'claimed');
end;
$$;

create or replace function public.confirm_prepaid_payment(p_event_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_row public.event_prepaid_payments%rowtype;
  v_event public.events%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_event from public.events where id = p_event_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  v_club := v_event.club_id;
  if not public.is_event_treasurer(p_event_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_row from public.event_prepaid_payments
  where event_id = p_event_id and user_id = p_user_id;
  if not found or v_row.amount <= 0 then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  update public.event_prepaid_payments
  set status = 'confirmed',
      confirmed_at = now(),
      confirmed_by = v_uid,
      amount_at_claim = coalesce(amount_at_claim, amount),
      -- 바로 확인(현금 등)은 claimed_at null 유지(0110과 동일 구분)
      updated_at = now()
  where id = v_row.id;

  -- 개별 선입금 수입 장부
  if not exists (
    select 1 from public.club_ledger_entries e
    where e.prepaid_payment_id = v_row.id
      and e.entry_type = 'prepaid_income'
      and e.reverses_id is null
      and not exists (
        select 1 from public.club_ledger_entries c where c.reverses_id = e.id
      )
  ) then
    insert into public.club_ledger_entries (
      club_id, entry_type, amount, currency, event_id, note, created_by, prepaid_payment_id
    ) values (
      v_club, 'prepaid_income', v_row.amount, 'KRW', p_event_id,
      '선입금 확인', v_uid, v_row.id
    );
  end if;

  return jsonb_build_object('ok', true, 'status', 'confirmed', 'payment_id', v_row.id);
end;
$$;

create or replace function public.unconfirm_prepaid_payment(
  p_event_id uuid,
  p_user_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_admin boolean;
  v_row public.event_prepaid_payments%rowtype;
  v_next text;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_ledger uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_reason is null or char_length(v_reason) > 200 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  select club_id into v_club from public.events where id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  v_admin := public.is_club_admin(v_club);
  if not v_admin and not public.is_event_treasurer(p_event_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_row from public.event_prepaid_payments
  where event_id = p_event_id and user_id = p_user_id;
  if not found or v_row.status <> 'confirmed' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if not v_admin and v_row.confirmed_by is distinct from v_uid then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not v_admin
     and v_row.confirmed_at is not null
     and v_row.confirmed_at < (timezone('utc', now()) - interval '30 days') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if v_row.claimed_at is not null then
    v_next := 'claimed';
  else
    v_next := 'none';
  end if;

  update public.event_prepaid_payments
  set status = v_next,
      confirmed_at = null,
      confirmed_by = null,
      claimed_at = case when v_next = 'claimed' then claimed_at else null end,
      amount_at_claim = case when v_next = 'claimed' then amount_at_claim else null end,
      updated_at = now()
  where id = v_row.id;

  -- 이 payment_id에 연결된 prepaid_income만 정정
  select e.id into v_ledger
  from public.club_ledger_entries e
  where e.prepaid_payment_id = v_row.id
    and e.entry_type = 'prepaid_income'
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
           '선입금 확인 취소: ' || v_reason, v_ledger, v_uid, prepaid_payment_id
    from public.club_ledger_entries where id = v_ledger;
  end if;

  if exists (
    select 1 from public.profiles p
    where p.id = p_user_id and coalesce(p.is_placeholder, false) = false
  ) then
    perform public.enqueue_notification(
      p_user_id, v_club, 'settlement.prepaid_unconfirmed',
      'push.settlement.prepaid_unconfirmed.title',
      'push.settlement.prepaid_unconfirmed.body',
      jsonb_build_object('event_id', p_event_id, 'reason', v_reason),
      '/event/' || p_event_id::text || '/prepaid',
      'prepaid.unconfirm:' || v_row.id::text || ':' || extract(epoch from now())::bigint::text,
      now()
    );
  end if;

  return jsonb_build_object('ok', true, 'status', v_next);
end;
$$;


create or replace function public.send_prepaid_reminders(p_event_id uuid)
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
  v_title text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_event_treasurer(p_event_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  select club_id, title into v_club, v_title from public.events where id = p_event_id;

  if exists (
    select 1 from public.event_prepaid_remind_log
    where event_id = p_event_id and day = v_day
  ) then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  for v_member in
    select pp.user_id
    from public.event_prepaid_payments pp
    join public.profiles p on p.id = pp.user_id
    where pp.event_id = p_event_id
      and pp.amount > 0
      and pp.status = 'none'
      and pp.method = 'transfer'
      and coalesce(p.is_placeholder, false) = false
  loop
    v_nid := public.enqueue_notification(
      v_member, v_club, 'settlement.prepaid_reminder',
      'push.settlement.prepaid_reminder.title',
      'push.settlement.prepaid_reminder.body',
      jsonb_build_object('event_id', p_event_id, 'title', v_title),
      '/event/' || p_event_id::text || '/prepaid',
      'prepaid.reminder:' || p_event_id::text || ':' || v_day::text,
      now()
    );
    if v_nid is not null then
      v_count := v_count + 1;
    end if;
  end loop;

  insert into public.event_prepaid_remind_log (event_id, day, sent_by, sent_count)
  values (p_event_id, v_day, v_uid, v_count);
  return v_count;
end;
$$;

-- 현금 일괄 확인 (정산 줄 또는 선입금)
create or replace function public.confirm_cash_payments(
  p_scope text,
  p_target_id uuid,
  p_user_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_n int := 0;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_scope not in ('settlement', 'prepaid') or p_user_ids is null or cardinality(p_user_ids) = 0 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if p_scope = 'settlement' then
    if not public.is_settlement_collector(p_target_id, v_uid) then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    foreach v_id in array p_user_ids loop
      update public.event_item_settlement_lines
      set method = 'cash',
          transfer_status = 'confirmed',
          confirmed_at = now(),
          confirmed_by = v_uid,
          amount_at_claim = coalesce(amount_at_claim, amount),
          updated_at = now()
      where item_id = p_target_id
        and user_id = v_id
        and included
        and amount > 0
        and transfer_status <> 'confirmed';
      if found then
        v_n := v_n + 1;
      end if;
    end loop;
  else
    if not public.is_event_treasurer(p_target_id, v_uid) then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    foreach v_id in array p_user_ids loop
      perform public._sync_event_prepaid_payments(p_target_id);
      update public.event_prepaid_payments
      set method = 'cash'
      where event_id = p_target_id and user_id = v_id and status <> 'confirmed';
      perform public.confirm_prepaid_payment(p_target_id, v_id);
      v_n := v_n + 1;
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'count', v_n);
end;
$$;

create or replace function public.set_settlement_payment_method(
  p_item_id uuid,
  p_user_id uuid,
  p_method text
)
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
  if p_method not in ('transfer', 'cash') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_settlement_collector(p_item_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  update public.event_item_settlement_lines
  set method = p_method, updated_at = now()
  where item_id = p_item_id and user_id = p_user_id and transfer_status <> 'confirmed';
  if not found then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  return jsonb_build_object('ok', true, 'method', p_method);
end;
$$;

create or replace function public.set_prepaid_payment_method(
  p_event_id uuid,
  p_user_id uuid,
  p_method text
)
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
  if p_method not in ('transfer', 'cash') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_event_treasurer(p_event_id, v_uid)
     and p_user_id is distinct from v_uid then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  update public.event_prepaid_payments
  set method = p_method, updated_at = now()
  where event_id = p_event_id and user_id = p_user_id and status <> 'confirmed';
  if not found then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  return jsonb_build_object('ok', true, 'method', p_method);
end;
$$;

-- 행사 후 선입금 잔액 계산·저장
create or replace function public.compute_prepaid_balances(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_prepaid public.event_prepaid%rowtype;
  v_policy text;
  v_share bigint;
  v_diff bigint;
  v_pp public.event_prepaid_payments%rowtype;
  v_n int := 0;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_event_treasurer(p_event_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  select * into v_prepaid from public.event_prepaid where event_id = p_event_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  v_policy := v_prepaid.balance_policy;

  for v_pp in
    select * from public.event_prepaid_payments
    where event_id = p_event_id and status = 'confirmed'
  loop
    select coalesce(sum(l.amount), 0)::bigint into v_share
    from public.event_item_settlement_lines l
    join public.event_items i on i.id = l.item_id
    join public.event_item_settlements s on s.item_id = l.item_id
    where i.event_id = p_event_id
      and i.kind = any (v_prepaid.included_kinds)
      and s.status = 'confirmed'
      and l.user_id = v_pp.user_id
      and l.included;

    v_diff := v_pp.amount - v_share;
    update public.event_prepaid_payments
    set balance_amount = case
          when v_diff = 0 then 0
          when v_diff > 0 and v_policy = 'refund' then v_diff
          when v_diff > 0 then v_diff -- to_dues: 양수로 표시(회비 적립)
          when v_policy = 'extra_charge' then v_diff -- 음수=추가 청구
          else 0 -- to_dues 부족분은 클럽 부담
        end,
        updated_at = now()
    where id = v_pp.id;
    v_n := v_n + 1;
  end loop;

  return jsonb_build_object('ok', true, 'count', v_n);
end;
$$;


-- ══════════════════════════════════════════════════════════════
-- 4. 임박 취소
-- ══════════════════════════════════════════════════════════════

create or replace function public.record_late_cancel(p_event_id uuid, p_user_id uuid default auth.uid())
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_starts timestamptz;
  v_deadline int;
  v_policy text;
  v_percent int;
  v_base bigint := 0;
  v_fee bigint;
  v_status text;
  v_row_id uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_user_id is distinct from v_uid and not exists (
    select 1 from public.events e where e.id = p_event_id and public.is_club_admin(e.club_id)
  ) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select e.club_id, e.starts_at, s.cancel_deadline_days, s.late_cancel_policy, s.late_cancel_percent
  into v_club, v_starts, v_deadline, v_policy, v_percent
  from public.events e
  join public.club_settings s on s.club_id = e.club_id
  where e.id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_deadline is null or v_policy is null then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if v_starts - make_interval(days => v_deadline) > timezone('utc', now()) then
    -- 마감 전: 임박 취소 아님
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  select coalesce(pp.amount, 0) into v_base
  from public.event_prepaid_payments pp
  where pp.event_id = p_event_id and pp.user_id = p_user_id and pp.status = 'confirmed';
  if v_base = 0 then
    select coalesce(ep.amount_per_person, 0) into v_base
    from public.event_prepaid ep where ep.event_id = p_event_id;
  end if;

  v_fee := public._late_cancel_fee(v_base, v_policy, v_percent, false);
  v_status := case
    when v_policy = 'substitute_first' then 'pending_substitute'
    else 'charged'
  end;

  insert into public.event_late_cancels (
    event_id, user_id, policy_applied, fee_amount, status
  ) values (
    p_event_id, p_user_id, v_policy, v_fee, v_status
  )
  on conflict (event_id, user_id) do update
    set canceled_at = now(),
        policy_applied = excluded.policy_applied,
        fee_amount = excluded.fee_amount,
        status = excluded.status,
        substitute_user_id = null,
        substitute_guest_name = null,
        waived_by = null,
        waive_reason = null
  where public.event_late_cancels.status = 'withdrawn'
  returning id into v_row_id;

  if v_row_id is null then
    select id, status, fee_amount into v_row_id, v_status, v_fee
    from public.event_late_cancels
    where event_id = p_event_id and user_id = p_user_id;
  elsif v_status = 'charged' and v_fee > 0 then
    insert into public.club_ledger_entries (
      club_id, entry_type, amount, currency, event_id, note, created_by
    ) values (
      v_club, 'late_cancel_fee', v_fee, 'KRW', p_event_id,
      '임박 취소 위약', v_uid
    );
  end if;

  return jsonb_build_object('ok', true, 'fee_amount', v_fee, 'status', v_status);
end;
$$;

-- going → 불참 시 자동 임박 취소(마감 후). 마감 전은 no-op(환급은 prepaid sync).
create or replace function public._auto_late_cancel_on_rsvp_leave(
  p_event_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_starts timestamptz;
  v_deadline int;
  v_policy text;
  v_percent int;
  v_club uuid;
  v_base bigint := 0;
  v_fee bigint;
  v_status text;
  v_row_id uuid;
  v_actor uuid := coalesce(auth.uid(), p_user_id);
begin
  select e.club_id, e.starts_at, s.cancel_deadline_days, s.late_cancel_policy, s.late_cancel_percent
  into v_club, v_starts, v_deadline, v_policy, v_percent
  from public.events e
  join public.club_settings s on s.club_id = e.club_id
  where e.id = p_event_id;
  if v_club is null or v_deadline is null or v_policy is null then
    return;
  end if;
  if v_starts <= timezone('utc', now()) then
    return;
  end if;
  if v_starts - make_interval(days => v_deadline) > timezone('utc', now()) then
    return;
  end if;

  select coalesce(pp.amount, 0) into v_base
  from public.event_prepaid_payments pp
  where pp.event_id = p_event_id and pp.user_id = p_user_id and pp.status = 'confirmed';
  if v_base = 0 then
    select coalesce(ep.amount_per_person, 0) into v_base
    from public.event_prepaid ep where ep.event_id = p_event_id;
  end if;

  v_fee := public._late_cancel_fee(v_base, v_policy, v_percent, false);
  v_status := case
    when v_policy = 'substitute_first' then 'pending_substitute'
    else 'charged'
  end;

  insert into public.event_late_cancels (
    event_id, user_id, policy_applied, fee_amount, status
  ) values (
    p_event_id, p_user_id, v_policy, v_fee, v_status
  )
  on conflict (event_id, user_id) do update
    set canceled_at = now(),
        policy_applied = excluded.policy_applied,
        fee_amount = excluded.fee_amount,
        status = excluded.status,
        substitute_user_id = null,
        substitute_guest_name = null,
        waived_by = null,
        waive_reason = null
  where public.event_late_cancels.status = 'withdrawn'
  returning id into v_row_id;

  if v_row_id is not null and v_status = 'charged' and v_fee > 0 then
    insert into public.club_ledger_entries (
      club_id, entry_type, amount, currency, event_id, note, created_by
    ) values (
      v_club, 'late_cancel_fee', v_fee, 'KRW', p_event_id,
      '임박 취소 위약', v_actor
    );
  end if;
end;
$$;

revoke all on function public._auto_late_cancel_on_rsvp_leave(uuid, uuid)
  from public, anon, authenticated;

-- 다시 going: 미처리 임박 취소 철회
create or replace function public._withdraw_late_cancel_on_rsvp_return(
  p_event_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.event_late_cancels
  set status = 'withdrawn',
      fee_amount = 0,
      substitute_user_id = null,
      substitute_guest_name = null
  where event_id = p_event_id
    and user_id = p_user_id
    and status in ('pending_substitute', 'open');
end;
$$;

revoke all on function public._withdraw_late_cancel_on_rsvp_return(uuid, uuid)
  from public, anon, authenticated;

create or replace function public.request_late_cancel_substitute(
  p_event_id uuid,
  p_guest_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_title text;
  v_wait uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select club_id, title into v_club, v_title from public.events where id = p_event_id;

  update public.event_late_cancels
  set substitute_guest_name = nullif(trim(coalesce(p_guest_name, '')), ''),
      status = 'pending_substitute'
  where event_id = p_event_id
    and user_id = v_uid
    and status = 'pending_substitute';
  if not found then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  -- 대기자 알림
  for v_wait in
    select r.user_id from public.event_rsvps r
    where r.event_id = p_event_id and r.status = 'waitlist'
  loop
    perform public.enqueue_notification(
      v_wait, v_club, 'settlement.substitute_needed',
      'push.settlement.substitute_needed.title',
      'push.settlement.substitute_needed.body',
      jsonb_build_object('event_id', p_event_id, 'title', v_title),
      '/event/' || p_event_id::text,
      'late.sub:' || p_event_id::text || ':' || v_wait::text,
      now()
    );
  end loop;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.assign_late_cancel_substitute(
  p_event_id uuid,
  p_cancel_user_id uuid,
  p_substitute_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_row public.event_late_cancels%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select club_id into v_club from public.events where id = p_event_id;
  if not public.is_club_admin(v_club) and not public.is_event_treasurer(p_event_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_row from public.event_late_cancels
  where event_id = p_event_id and user_id = p_cancel_user_id;
  if not found or v_row.status <> 'pending_substitute' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  update public.event_late_cancels
  set status = 'substituted',
      substitute_user_id = p_substitute_user_id,
      fee_amount = 0
  where id = v_row.id;

  -- 불참자 선입금 환급 대기
  update public.event_prepaid_payments
  set refund_status = 'pending', updated_at = now()
  where event_id = p_event_id and user_id = p_cancel_user_id and status = 'confirmed';

  return jsonb_build_object('ok', true, 'status', 'substituted');
end;
$$;

create or replace function public.finalize_late_cancel_unsubstituted(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_row public.event_late_cancels%rowtype;
  v_n int := 0;
  v_starts timestamptz;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select club_id, starts_at into v_club, v_starts from public.events where id = p_event_id;
  if not public.is_club_admin(v_club) and not public.is_event_treasurer(p_event_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_starts > timezone('utc', now()) then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  for v_row in
    select * from public.event_late_cancels
    where event_id = p_event_id and status = 'pending_substitute'
  loop
    update public.event_late_cancels
    set status = 'charged',
        fee_amount = public._late_cancel_fee(fee_amount, 'full_charge', 100, false)
    where id = v_row.id;
    if v_row.fee_amount > 0 or true then
      insert into public.club_ledger_entries (
        club_id, entry_type, amount, currency, event_id, note, created_by
      ) values (
        v_club, 'late_cancel_fee',
        greatest(v_row.fee_amount, (
          select coalesce(amount, 0) from public.event_prepaid_payments
          where event_id = p_event_id and user_id = v_row.user_id
        )),
        'KRW', p_event_id, '미대체 임박 취소 위약', v_uid
      );
    end if;
    v_n := v_n + 1;
  end loop;

  return jsonb_build_object('ok', true, 'charged', v_n);
end;
$$;

create or replace function public.waive_late_cancel(
  p_event_id uuid,
  p_user_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_reason is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  select club_id into v_club from public.events where id = p_event_id;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  update public.event_late_cancels
  set status = 'waived',
      fee_amount = 0,
      waived_by = v_uid,
      waive_reason = v_reason
  where event_id = p_event_id and user_id = p_user_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  return jsonb_build_object('ok', true, 'status', 'waived');
end;
$$;

create or replace function public.get_late_cancel_summary(p_event_id uuid)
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
  if not public.is_club_admin(v_club) and not public.is_event_treasurer(p_event_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'late_cancel', (select count(*)::int from public.event_late_cancels
      where event_id = p_event_id and status <> 'withdrawn'),
    'substituted', (select count(*)::int from public.event_late_cancels
      where event_id = p_event_id and status = 'substituted'),
    'pending_substitute', (select count(*)::int from public.event_late_cancels
      where event_id = p_event_id and status = 'pending_substitute'),
    'charged', (select count(*)::int from public.event_late_cancels
      where event_id = p_event_id and status = 'charged'),
    'waived', (select count(*)::int from public.event_late_cancels
      where event_id = p_event_id and status = 'waived'),
    'withdrawn', (select count(*)::int from public.event_late_cancels
      where event_id = p_event_id and status = 'withdrawn')
  );
end;
$$;


-- ══════════════════════════════════════════════════════════════
-- 5. 프리셋 적용 · 정액 차액 장부
-- ══════════════════════════════════════════════════════════════

create or replace function public.apply_event_settlement_preset(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_preset text;
  v_cfg jsonb;
  v_amount bigint;
  v_policy text;
  v_flat bigint;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select e.club_id, s.settlement_preset, s.settlement_preset_config
  into v_club, v_preset, v_cfg
  from public.events e
  join public.club_settings s on s.club_id = e.club_id
  where e.id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_preset is null then
    return jsonb_build_object('ok', true, 'applied', false);
  end if;
  v_cfg := coalesce(v_cfg, '{}'::jsonb);

  if v_preset = 'golf_monthly' then
    v_amount := coalesce(nullif(v_cfg->>'prepaidAmount', '')::bigint, 0);
    v_policy := coalesce(nullif(v_cfg->>'prepaidBalancePolicy', ''), 'to_dues');
    perform public.upsert_event_prepaid(p_event_id, jsonb_build_object(
      'amount_per_person', v_amount,
      'balance_policy', v_policy,
      'included_kinds', coalesce(v_cfg->'included_kinds', '["round","lunch","dinner"]'::jsonb)
    ));
    perform public._sync_event_prepaid_payments(p_event_id);
  elsif v_preset = 'flat_cash' then
    v_flat := coalesce(nullif(v_cfg->>'flatAmount', '')::bigint, 0);
    -- 항목 정산은 앱/운영진이 만들 때 flat을 쓰도록 메타만 반환
    null;
  elsif v_preset = 'self_pay' then
    null;
  end if;

  return jsonb_build_object(
    'ok', true,
    'applied', true,
    'preset', v_preset,
    'flat_amount', v_flat,
    'prepaid_amount', v_amount
  );
end;
$$;

create or replace function public.record_flat_cash_diff(
  p_item_id uuid,
  p_flat_per_person bigint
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
  v_attendees int;
  v_actual bigint;
  v_collected bigint;
  v_diff bigint;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_flat_per_person is null or p_flat_per_person < 0 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  v_club := public.event_item_club_id(p_item_id);
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) and not public.is_settlement_collector(p_item_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select event_id into v_event from public.event_items where id = p_item_id;
  select count(*)::int, coalesce(sum(amount), 0)::bigint
  into v_attendees, v_actual
  from public.event_item_settlement_lines
  where item_id = p_item_id and included;

  -- 정액 모드: 실비는 settlements.total_amount
  select total_amount into v_actual
  from public.event_item_settlements where item_id = p_item_id;

  v_collected := p_flat_per_person * coalesce(v_attendees, 0);
  v_diff := v_collected - coalesce(v_actual, 0);

  if v_diff > 0 then
    insert into public.club_ledger_entries (
      club_id, entry_type, amount, currency, event_id, item_id, note, created_by
    ) values (
      v_club, 'flat_cash_surplus', v_diff, 'KRW', v_event, p_item_id,
      '정액 현금 잉여', v_uid
    );
  elsif v_diff < 0 then
    insert into public.club_ledger_entries (
      club_id, entry_type, amount, currency, event_id, item_id, note, created_by
    ) values (
      v_club, 'dues_expense', -v_diff, 'KRW', v_event, p_item_id,
      '정액 현금 부족 회비 지출', v_uid
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'collected', v_collected,
    'actual', v_actual,
    'difference', v_diff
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
    'golf_tee_interval_min','golf_split_min_groups','golf_course_labels','golf_gender_mix_default',
    'bm_formats','bm_grades','bm_rules',
    'group_reveal_default','group_makers','match_chair_ids',
    'member_scorecard_ocr_enabled',
    'settlement_preset','settlement_preset_config',
    'cancel_deadline_days','late_cancel_policy','late_cancel_percent'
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
  v_gender_mix text;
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

  if p_patch ? 'golf_gender_mix_default' then
    if jsonb_typeof(p_patch->'golf_gender_mix_default') <> 'string' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_gender_mix := p_patch->>'golf_gender_mix_default';
    if v_gender_mix not in ('any', 'same', 'mixed') then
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

  if p_patch ? 'member_scorecard_ocr_enabled' then
    if jsonb_typeof(p_patch->'member_scorecard_ocr_enabled') <> 'boolean' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'settlement_preset' then
    if coalesce(p_patch->>'settlement_preset','') not in (
      'golf_monthly','flat_cash','split_transfer','dues_all','self_pay'
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'settlement_preset_config' then
    if jsonb_typeof(p_patch->'settlement_preset_config') <> 'object' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'cancel_deadline_days' then
    if p_patch->>'cancel_deadline_days' is not null then
      if jsonb_typeof(p_patch->'cancel_deadline_days') <> 'number'
         or (p_patch->>'cancel_deadline_days')::int < 0
         or (p_patch->>'cancel_deadline_days')::int > 30 then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
      end if;
    end if;
  end if;

  if p_patch ? 'late_cancel_policy' then
    if p_patch->>'late_cancel_policy' is not null
       and coalesce(p_patch->>'late_cancel_policy','') not in (
         'full_charge','percent_charge','substitute_first'
       ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'late_cancel_percent' then
    if p_patch->>'late_cancel_percent' is not null then
      if jsonb_typeof(p_patch->'late_cancel_percent') <> 'number'
         or (p_patch->>'late_cancel_percent')::int < 0
         or (p_patch->>'late_cancel_percent')::int > 100 then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
      end if;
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
    golf_gender_mix_default = coalesce(v_gender_mix, s.golf_gender_mix_default),
    bm_formats = coalesce(v_formats, s.bm_formats),
    bm_grades = coalesce(v_grades, s.bm_grades),
    bm_rules = coalesce(v_rules, s.bm_rules),
    group_reveal_default = coalesce(v_reveal, s.group_reveal_default),
    group_makers = coalesce(v_makers, s.group_makers),
    member_scorecard_ocr_enabled = coalesce(
      (p_patch->>'member_scorecard_ocr_enabled')::boolean,
      s.member_scorecard_ocr_enabled
    ),
    settlement_preset = coalesce(p_patch->>'settlement_preset', s.settlement_preset),
    settlement_preset_config = case
      when p_patch ? 'settlement_preset_config' then p_patch->'settlement_preset_config'
      else s.settlement_preset_config
    end,
    cancel_deadline_days = case
      when p_patch ? 'cancel_deadline_days' then (p_patch->>'cancel_deadline_days')::int
      else s.cancel_deadline_days
    end,
    late_cancel_policy = case
      when p_patch ? 'late_cancel_policy' then nullif(p_patch->>'late_cancel_policy','')
      else s.late_cancel_policy
    end,
    late_cancel_percent = case
      when p_patch ? 'late_cancel_percent' then (p_patch->>'late_cancel_percent')::int
      else s.late_cancel_percent
    end,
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

revoke all on function public.update_club_settings(uuid, jsonb) from public, anon;
grant execute on function public.update_club_settings(uuid, jsonb) to authenticated;

-- merge targets + merge_member_references (0111)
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
    ('event_prepaid_remind_log', 'sent_by'),
    ('event_late_cancels', 'user_id'),
    ('event_late_cancels', 'substitute_user_id'),
    ('event_late_cancels', 'waived_by')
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
    ('event_item_settlement_lines', 'user_id'),
    ('event_prepaid_payments', 'user_id'),
    ('event_late_cancels', 'user_id')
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

    elsif r.table_name = 'event_prepaid_payments' and r.column_name = 'user_id' then
      update public.event_prepaid_payments t
      set amount = greatest(t.amount, f.amount),
          status = case
            when t.status = 'confirmed' or f.status = 'confirmed' then 'confirmed'
            when t.status = 'claimed' or f.status = 'claimed' then 'claimed'
            else 'none'
          end,
          method = case when t.status = 'confirmed' then t.method
                        when f.status = 'confirmed' then f.method
                        else t.method end,
          claimed_at = coalesce(t.claimed_at, f.claimed_at),
          amount_at_claim = coalesce(t.amount_at_claim, f.amount_at_claim),
          confirmed_at = coalesce(t.confirmed_at, f.confirmed_at),
          confirmed_by = coalesce(t.confirmed_by, f.confirmed_by),
          refund_status = case
            when t.refund_status = 'refunded' or f.refund_status = 'refunded' then 'refunded'
            when t.refund_status = 'pending' or f.refund_status = 'pending' then 'pending'
            else t.refund_status
          end
      from public.event_prepaid_payments f
      where f.user_id = p_from and t.user_id = p_to and t.event_id = f.event_id;
      delete from public.event_prepaid_payments f using public.event_prepaid_payments t
      where f.user_id = p_from and t.user_id = p_to and t.event_id = f.event_id;
      update public.event_prepaid_payments set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'event_late_cancels' and r.column_name = 'user_id' then
      update public.event_late_cancels t
      set fee_amount = greatest(t.fee_amount, f.fee_amount),
          status = case
            when t.status = 'waived' or f.status = 'waived' then 'waived'
            when t.status = 'substituted' or f.status = 'substituted' then 'substituted'
            when t.status = 'charged' or f.status = 'charged' then 'charged'
            else t.status
          end,
          substitute_user_id = coalesce(t.substitute_user_id, f.substitute_user_id)
      from public.event_late_cancels f
      where f.user_id = p_from and t.user_id = p_to and t.event_id = f.event_id;
      delete from public.event_late_cancels f using public.event_late_cancels t
      where f.user_id = p_from and t.user_id = p_to and t.event_id = f.event_id;
      update public.event_late_cancels set user_id = p_to where user_id = p_from;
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
revoke execute on function public.merge_member_reference_targets()
  from public, anon, authenticated;
revoke execute on function public.merge_member_composite_key_targets()
  from public, anon, authenticated;
revoke execute on function public.merge_member_references(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.merge_member_references(uuid, uuid) to service_role;

-- ══════════════════════════════════════════════════════════════
-- 6. RSVP 변경 시 임박 취소·선입금 동기화 (0109 apply_rsvp_change 재정의)
-- ══════════════════════════════════════════════════════════════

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
  v_left_going boolean := false;
  v_became_going boolean := false;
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
      perform public._sync_event_prepaid_payments(p_event_id);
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

  v_left_going := v_had_prev and v_prev.status = 'going' and v_status is distinct from 'going';
  v_became_going := v_status = 'going'
    and (not v_had_prev or v_prev.status is distinct from 'going');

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

  if v_left_going then
    perform public._auto_late_cancel_on_rsvp_leave(p_event_id, p_user_id);
  end if;
  if v_became_going then
    perform public._withdraw_late_cancel_on_rsvp_return(p_event_id, p_user_id);
  end if;

  if v_left_going then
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
      perform public._withdraw_late_cancel_on_rsvp_return(p_event_id, v_promoted);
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

  perform public._sync_event_prepaid_payments(p_event_id);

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
-- 7. Grants
-- ══════════════════════════════════════════════════════════════

revoke all on function public.sync_event_prepaid_payments(uuid) from public, anon, authenticated;
grant execute on function public.sync_event_prepaid_payments(uuid) to authenticated;

revoke all on function public.get_event_prepaid_detail(uuid) from public, anon, authenticated;
grant execute on function public.get_event_prepaid_detail(uuid) to authenticated;

revoke all on function public.claim_prepaid_payment(uuid) from public, anon, authenticated;
grant execute on function public.claim_prepaid_payment(uuid) to authenticated;

revoke all on function public.confirm_prepaid_payment(uuid, uuid) from public, anon, authenticated;
grant execute on function public.confirm_prepaid_payment(uuid, uuid) to authenticated;

revoke all on function public.unconfirm_prepaid_payment(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.unconfirm_prepaid_payment(uuid, uuid, text) to authenticated;

revoke all on function public.send_prepaid_reminders(uuid) from public, anon, authenticated;
grant execute on function public.send_prepaid_reminders(uuid) to authenticated;

revoke all on function public.confirm_cash_payments(text, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.confirm_cash_payments(text, uuid, uuid[]) to authenticated;

revoke all on function public.set_settlement_payment_method(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.set_settlement_payment_method(uuid, uuid, text) to authenticated;

revoke all on function public.set_prepaid_payment_method(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.set_prepaid_payment_method(uuid, uuid, text) to authenticated;

revoke all on function public.compute_prepaid_balances(uuid) from public, anon, authenticated;
grant execute on function public.compute_prepaid_balances(uuid) to authenticated;

revoke all on function public.record_late_cancel(uuid, uuid) from public, anon, authenticated;
grant execute on function public.record_late_cancel(uuid, uuid) to authenticated;

revoke all on function public.request_late_cancel_substitute(uuid, text) from public, anon, authenticated;
grant execute on function public.request_late_cancel_substitute(uuid, text) to authenticated;

revoke all on function public.assign_late_cancel_substitute(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.assign_late_cancel_substitute(uuid, uuid, uuid) to authenticated;

revoke all on function public.finalize_late_cancel_unsubstituted(uuid) from public, anon, authenticated;
grant execute on function public.finalize_late_cancel_unsubstituted(uuid) to authenticated;

revoke all on function public.waive_late_cancel(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.waive_late_cancel(uuid, uuid, text) to authenticated;

revoke all on function public.get_late_cancel_summary(uuid) from public, anon, authenticated;
grant execute on function public.get_late_cancel_summary(uuid) to authenticated;

revoke all on function public.apply_event_settlement_preset(uuid) from public, anon, authenticated;
grant execute on function public.apply_event_settlement_preset(uuid) to authenticated;

revoke all on function public.record_flat_cash_diff(uuid, bigint) from public, anon, authenticated;
grant execute on function public.record_flat_cash_diff(uuid, bigint) to authenticated;
