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
