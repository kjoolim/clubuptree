-- CLU-186: 입금 확인 취소 (unconfirm_settlement_payment)
-- 확인한 수금자 본인 또는 운영진. 30일 이후는 운영진만. 정산 확정 후에도 가능.

alter table public.event_item_settlement_logs
  add column if not exists action text not null default 'amount_change'
    check (action in ('amount_change', 'unconfirm_payment')),
  add column if not exists reason text;

comment on column public.event_item_settlement_logs.action is 'amount_change | unconfirm_payment';
comment on column public.event_item_settlement_logs.reason is '입금 확인 취소 사유 등';

-- 바로 확인 시 claimed_at을 채우지 않음 → 취소 시 claimed/none 구분 가능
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
      updated_at = now()
  where item_id = p_item_id and user_id = p_user_id and included and amount > 0;
  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  return jsonb_build_object('ok', true, 'placeholder_direct', coalesce(v_placeholder, false));
end;
$$;

revoke all on function public.confirm_settlement_payment(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.confirm_settlement_payment(uuid, uuid)
  to authenticated;

create or replace function public.unconfirm_settlement_payment(
  p_item_id uuid,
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
  v_line public.event_item_settlement_lines%rowtype;
  v_s public.event_item_settlements%rowtype;
  v_next text;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_event uuid;
  v_title text;
  v_existing uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_reason is null or char_length(v_reason) > 200 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  v_club := public.event_item_club_id(p_item_id);
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  v_admin := public.is_club_admin(v_club);
  if not v_admin and not public.is_settlement_collector(p_item_id, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  -- 대납 수금자는 자기 수금만
  if not v_admin then
    select * into v_s from public.event_item_settlements where item_id = p_item_id;
    if v_s.payer_user_id is distinct from v_uid then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
  end if;

  select * into v_line
  from public.event_item_settlement_lines
  where item_id = p_item_id and user_id = p_user_id;
  if not found or not v_line.included or v_line.amount <= 0 then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_line.transfer_status <> 'confirmed' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  -- 확인한 수금자 본인 또는 운영진
  if not v_admin and v_line.confirmed_by is distinct from v_uid then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  -- 30일 이후는 운영진만
  if not v_admin
     and v_line.confirmed_at is not null
     and v_line.confirmed_at < (timezone('utc', now()) - interval '30 days') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  -- claimed_at이 있으면 회원이 송금했어요를 눌렀던 경우(바로 확인은 claimed_at null)
  if v_line.claimed_at is not null then
    v_next := 'claimed';
  else
    v_next := 'none';
  end if;

  update public.event_item_settlement_lines
  set transfer_status = v_next,
      confirmed_at = null,
      confirmed_by = null,
      claimed_at = case when v_next = 'claimed' then claimed_at else null end,
      amount_at_claim = case when v_next = 'claimed' then amount_at_claim else null end,
      updated_at = now()
  where item_id = p_item_id and user_id = p_user_id;

  insert into public.event_item_settlement_logs (
    item_id, user_id, actor_id, old_amount, new_amount, action, reason
  ) values (
    p_item_id, p_user_id, v_uid, v_line.amount, v_line.amount,
    'unconfirm_payment', v_reason
  );

  -- 해당 입금액이 선입금 수입으로 잡혀 있으면 같은 금액만큼 정정
  select e.id into v_existing
  from public.club_ledger_entries e
  where e.item_id = p_item_id
    and e.entry_type = 'prepaid_income'
    and e.reverses_id is null
  order by e.created_at
  limit 1;
  if v_existing is not null then
    insert into public.club_ledger_entries (
      club_id, entry_type, amount, currency, event_id, item_id, note, reverses_id, created_by
    )
    select club_id, 'settlement_correction', v_line.amount, currency, event_id, item_id,
           '입금 확인 취소 정정', v_existing, v_uid
    from public.club_ledger_entries where id = v_existing;
  end if;

  select event_id, title into v_event, v_title from public.event_items where id = p_item_id;
  if exists (
    select 1 from public.profiles p
    where p.id = p_user_id and coalesce(p.is_placeholder, false) = false
  ) then
    perform public.enqueue_notification(
      p_user_id, v_club, 'settlement.payment_unconfirmed',
      'push.settlement.payment_unconfirmed.title',
      'push.settlement.payment_unconfirmed.body',
      jsonb_build_object('item_id', p_item_id, 'title', v_title, 'reason', v_reason),
      '/event/' || v_event::text || '/settlement/' || p_item_id::text,
      'settlement.unconfirm:' || p_item_id::text || ':' || p_user_id::text || ':' || extract(epoch from now())::bigint::text,
      now()
    );
  end if;

  return jsonb_build_object('ok', true, 'transfer_status', v_next);
end;
$$;

revoke all on function public.unconfirm_settlement_payment(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.unconfirm_settlement_payment(uuid, uuid, text)
  to authenticated;
