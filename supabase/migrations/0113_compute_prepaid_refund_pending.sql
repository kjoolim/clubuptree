-- CLU-186 0113: 행사 후 잔액(환급 정책) 계산 시 refund_status=pending
-- compute는 balance만 넣었고 UI는 pending만 봄. 또한 sync가 going+pending을 none으로 지워
-- 잔액 환급(참석 유지)이 사라짐 → sync는 balance>0 pending을 유지.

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

  -- 다시 참석: 불참 환급 대기만 해제. 잔액 환급(pending·balance>0)은 유지 (0113)
  update public.event_prepaid_payments pp
  set refund_status = 'none',
      updated_at = now()
  where pp.event_id = p_event_id
    and pp.refund_status = 'pending'
    and coalesce(pp.balance_amount, 0) <= 0
    and exists (
      select 1 from public.event_rsvps r
      where r.event_id = p_event_id and r.user_id = pp.user_id and r.status = 'going'
    );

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
        -- 환급 정책·잔액 양수: 환급 대기로 (이미 refunded/waived/charged는 유지)
        refund_status = case
          when v_diff > 0
            and v_policy = 'refund'
            and v_pp.refund_status = 'none'
            then 'pending'
          else v_pp.refund_status
        end,
        updated_at = now()
    where id = v_pp.id;
    v_n := v_n + 1;
  end loop;

  return jsonb_build_object('ok', true, 'count', v_n);
end;
$$;

revoke all on function public.compute_prepaid_balances(uuid) from public, anon, authenticated;
grant execute on function public.compute_prepaid_balances(uuid) to authenticated;

comment on function public.compute_prepaid_balances(uuid) is
  '선입금 vs 포함 항목 정산 잔액. refund 정책·양수면 refund_status=pending. CLU-186 0113';

-- flat_cash: 정액 합 ≠ 실비는 정상. 확정 시 차액을 remainder로 두고 장부에 flat_cash_surplus/dues_expense.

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
  v_preset text;
begin
  select * into v_s from public.event_item_settlements where item_id = p_item_id;
  select * into v_item from public.event_items where id = p_item_id;
  v_club := public.event_item_club_id(p_item_id);
  v_event := v_item.event_id;
  select cs.settlement_preset into v_preset
  from public.club_settings cs where cs.club_id = v_club;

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
    if v_preset = 'flat_cash' then
      -- remainder = 실비 − 정액합. 음수=잉여, 양수=부족
      if v_s.remainder_amount < 0 then
        insert into public.club_ledger_entries (
          club_id, entry_type, amount, currency, event_id, item_id, note, created_by
        ) values (
          v_club, 'flat_cash_surplus', abs(v_s.remainder_amount), v_s.currency, v_event, p_item_id,
          '정액 현금 잉여', p_actor
        );
      else
        insert into public.club_ledger_entries (
          club_id, entry_type, amount, currency, event_id, item_id, note, created_by
        ) values (
          v_club, 'dues_expense', v_s.remainder_amount, v_s.currency, v_event, p_item_id,
          '정액 현금 부족 회비 지출', p_actor
        );
      end if;
    else
      insert into public.club_ledger_entries (
        club_id, entry_type, amount, currency, event_id, item_id, note, created_by
      ) values (
        v_club, 'remainder_dues', abs(v_s.remainder_amount), v_s.currency, v_event, p_item_id,
        '정산 끝전 회비', p_actor
      );
    end if;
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
  v_preset text;
  v_diff bigint;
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

  select cs.settlement_preset into v_preset
  from public.club_settings cs where cs.club_id = v_club;

  v_diff := v_s.total_amount - v_sum;

  if v_preset = 'flat_cash' then
    -- 정액 합과 실비 차이는 회비 장부로 (0113)
    update public.event_item_settlements
    set remainder_amount = v_diff,
        remainder_bearer = 'club_dues',
        updated_at = now()
    where item_id = p_item_id;
    select * into v_s from public.event_item_settlements where item_id = p_item_id;
  elsif v_s.total_amount is distinct from v_sum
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
  return jsonb_build_object('ok', true, 'flat_cash_diff', case when v_preset = 'flat_cash' then v_diff else null end);
end;
$$;

revoke all on function public.confirm_event_item_settlement(uuid) from public, anon, authenticated;
grant execute on function public.confirm_event_item_settlement(uuid) to authenticated;

comment on function public.confirm_event_item_settlement(uuid) is
  '항목 정산 확정. flat_cash면 실비−정액합을 회비 장부(flat_cash_surplus/dues_expense). CLU-186 0113';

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
  v_type text;
  v_amount bigint;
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
  select count(*)::int into v_attendees
  from public.event_item_settlement_lines
  where item_id = p_item_id and included;

  select total_amount into v_actual
  from public.event_item_settlements where item_id = p_item_id;

  v_collected := p_flat_per_person * coalesce(v_attendees, 0);
  v_diff := v_collected - coalesce(v_actual, 0);

  if v_diff = 0 then
    return jsonb_build_object('ok', true, 'collected', v_collected, 'actual', v_actual, 'difference', 0);
  end if;

  if v_diff > 0 then
    v_type := 'flat_cash_surplus';
    v_amount := v_diff;
  else
    v_type := 'dues_expense';
    v_amount := -v_diff;
  end if;

  -- 확정 시 이미 같은 장부가 있으면 중복 삽입 안 함
  if exists (
    select 1 from public.club_ledger_entries e
    where e.item_id = p_item_id
      and e.entry_type = v_type
      and e.amount = v_amount
      and e.reverses_id is null
      and not exists (
        select 1 from public.club_ledger_entries c where c.reverses_id = e.id
      )
  ) then
    return jsonb_build_object(
      'ok', true, 'already', true,
      'collected', v_collected, 'actual', v_actual, 'difference', v_diff
    );
  end if;

  insert into public.club_ledger_entries (
    club_id, entry_type, amount, currency, event_id, item_id, note, created_by
  ) values (
    v_club, v_type, v_amount, 'KRW', v_event, p_item_id,
    case when v_diff > 0 then '정액 현금 잉여' else '정액 현금 부족 회비 지출' end,
    v_uid
  );

  return jsonb_build_object(
    'ok', true,
    'collected', v_collected,
    'actual', v_actual,
    'difference', v_diff
  );
end;
$$;

revoke all on function public.record_flat_cash_diff(uuid, bigint) from public, anon, authenticated;
grant execute on function public.record_flat_cash_diff(uuid, bigint) to authenticated;
