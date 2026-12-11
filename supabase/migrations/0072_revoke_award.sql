-- T-048: 시상 취소 revoke_award (FR-H03, 05_API §2.9)
-- 운영진만, status=revoked + 감사 로그, 멱등. 사유 필수.

create or replace function public.revoke_award(
  p_grant_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_grant public.award_grants%rowtype;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_grant_id is null or v_reason is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_grant from public.award_grants where id = p_grant_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_grant.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  -- 이미 취소된 건은 감사 로그를 다시 남기지 않고 성공 (멱등)
  if v_grant.status = 'revoked' then
    return;
  end if;

  update public.award_grants
  set status = 'revoked'
  where id = v_grant.id;

  insert into public.audit_logs (club_id, actor_id, action, target, before, after)
  values (
    v_grant.club_id,
    v_uid,
    'award.revoke',
    jsonb_build_object(
      'grant_id', v_grant.id,
      'award_type_id', v_grant.award_type_id,
      'user_id', v_grant.user_id,
      'event_id', v_grant.event_id,
      'reason', v_reason
    ),
    jsonb_build_object('status', v_grant.status),
    jsonb_build_object('status', 'revoked')
  );
end;
$$;

revoke all on function public.revoke_award(uuid, text) from public, anon, authenticated;
grant execute on function public.revoke_award(uuid, text) to authenticated;
