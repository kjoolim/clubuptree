-- T-019 follow-up: 함수 EXECUTE는 명시적 grant만 (이미 머지된 0001–0003은 수정하지 않음)

alter default privileges in schema public
  revoke execute on functions from public, anon, authenticated;

-- PUBLIC 기본 EXECUTE와 클라이언트 역할을 걷어낸 뒤 allow-list만 다시 부여
revoke execute on all functions in schema public from public, anon, authenticated;

-- RLS 헬퍼
grant execute on function public.is_club_member(uuid) to authenticated, service_role;
grant execute on function public.is_club_admin(uuid) to authenticated, service_role;
grant execute on function public.can_invite(uuid) to authenticated, service_role;
grant execute on function public.can_pay_for_club(uuid) to authenticated, service_role;

-- 클라이언트 RPC
grant execute on function public.create_club(text, public.sport_code, text, char, text, jsonb) to authenticated;
grant execute on function public.create_invite(uuid, timestamptz, int) to authenticated;
grant execute on function public.list_invites(uuid) to authenticated;
grant execute on function public.revoke_invite(uuid) to authenticated;
grant execute on function public.preview_invite(text) to anon, authenticated;
grant execute on function public.accept_invite(text, text, uuid) to authenticated;
grant execute on function public.approve_member(uuid, uuid) to authenticated;
grant execute on function public.reject_member(uuid, uuid) to authenticated;
grant execute on function public.list_my_clubs() to authenticated;
grant execute on function public.list_club_members(uuid) to authenticated;
grant execute on function public.set_member_role(uuid, uuid, public.club_role) to authenticated;
grant execute on function public.set_display_name(uuid, uuid, text) to authenticated;
grant execute on function public.leave_club(uuid) to authenticated;
grant execute on function public.remove_member(uuid, uuid, text, boolean) to authenticated;
grant execute on function public.unblock_member(uuid, uuid) to authenticated;
grant execute on function public.transfer_ownership(uuid, uuid) to authenticated;
grant execute on function public.update_club_settings(uuid, jsonb) to authenticated;
grant execute on function public.create_roster_link(uuid, uuid, int) to authenticated;
grant execute on function public.claim_roster_member(text) to authenticated;
grant execute on function public.update_member_private(uuid, uuid, jsonb) to authenticated;

-- 서버 전용
grant execute on function public.merge_member_references(uuid, uuid) to service_role;
