-- T-028 tip: dues_payments·notification_prefs 복합키 병합 + 가드용 목록
-- 머지된 마이그레이션은 수정하지 않고 create or replace 로만 교체

create or replace function public.merge_member_composite_key_targets()
returns table(table_name text, column_name text)
language sql
immutable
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
    ('profiles', 'merged_into')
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
      update public.club_members f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.club_members t
          where t.club_id = f.club_id and t.user_id = p_to
        );
      delete from public.club_members where user_id = p_from;
    elsif r.table_name = 'term_officers' and r.column_name = 'user_id' then
      update public.term_officers f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.term_officers t
          where t.term_id = f.term_id and t.user_id = p_to
        );
      delete from public.term_officers where user_id = p_from;
    elsif r.table_name = 'member_private' and r.column_name = 'user_id' then
      update public.member_private f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.member_private t
          where t.club_id = f.club_id and t.user_id = p_to
        );
      delete from public.member_private where user_id = p_from;
    elsif r.table_name = 'event_facilitators' and r.column_name = 'user_id' then
      update public.event_facilitators f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.event_facilitators t
          where t.event_id = f.event_id and t.user_id = p_to
        );
      delete from public.event_facilitators where user_id = p_from;
    elsif r.table_name = 'event_rsvps' and r.column_name = 'user_id' then
      update public.event_rsvps f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.event_rsvps t
          where t.event_id = f.event_id and t.user_id = p_to
        );
      delete from public.event_rsvps where user_id = p_from;
    elsif r.table_name = 'attendance' and r.column_name = 'user_id' then
      update public.attendance f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.attendance t
          where t.event_id = f.event_id and t.user_id = p_to
        );
      delete from public.attendance where user_id = p_from;
    elsif r.table_name = 'no_shows' and r.column_name = 'user_id' then
      update public.no_shows f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.no_shows t
          where t.event_id = f.event_id and t.user_id = p_to
        );
      delete from public.no_shows where user_id = p_from;
    elsif r.table_name = 'notice_reads' and r.column_name = 'user_id' then
      update public.notice_reads f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.notice_reads t
          where t.notice_id = f.notice_id and t.user_id = p_to
        );
      delete from public.notice_reads where user_id = p_from;
    elsif r.table_name = 'notification_prefs' and r.column_name = 'user_id' then
      -- 실계정 prefs 유지, 자리 계정 prefs 삭제
      delete from public.notification_prefs where user_id = p_from
        and exists (select 1 from public.notification_prefs t where t.user_id = p_to);
      update public.notification_prefs set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'dues_payments' and r.column_name = 'user_id' then
      -- 동일 item_id 충돌: paid=true 우선, 자리 행 삭제 후 나머지 이전
      update public.dues_payments t
      set
        paid = (t.paid or f.paid),
        paid_at = case
          when (t.paid or f.paid) and not (t.paid and f.paid) then
            case when f.paid then f.paid_at else t.paid_at end
          when t.paid and f.paid then coalesce(t.paid_at, f.paid_at)
          else null
        end,
        memo = case
          when f.paid and not t.paid then f.memo
          when t.paid and not f.paid then t.memo
          else coalesce(t.memo, f.memo)
        end,
        marked_by = case
          when f.paid and not t.paid then f.marked_by
          when t.paid then t.marked_by
          else coalesce(t.marked_by, f.marked_by)
        end
      from public.dues_payments f
      where f.user_id = p_from
        and t.user_id = p_to
        and t.item_id = f.item_id;
      delete from public.dues_payments f
      using public.dues_payments t
      where f.user_id = p_from
        and t.user_id = p_to
        and t.item_id = f.item_id;
      update public.dues_payments set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'profiles' and r.column_name = 'merged_into' then
      update public.profiles set merged_into = p_to where merged_into = p_from;
    else
      execute format(
        'update public.%I set %I = $1 where %I = $2',
        r.table_name, r.column_name, r.column_name
      ) using p_to, p_from;
    end if;
  end loop;

  update public.profiles
  set merged_into = p_to,
      is_placeholder = false,
      deleted_at = coalesce(deleted_at, now())
  where id = p_from;
end;
$$;

revoke execute on function public.merge_member_composite_key_targets() from public, anon, authenticated;
revoke execute on function public.merge_member_references(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_member_references(uuid, uuid) to service_role;
