-- T-033a: 편짜기 함께 편집 채널 권한 (05_API §4, AGENTS 2-1, SCR-205)
-- event:{id}:teams private 채널의 presence·broadcast는 그 일정에서 can_make_teams인 사람만 읽고 보낸다.
-- 토픽이 형식에 맞지 않거나 일정이 없으면 거부한다(CASE로 정규식 검사 뒤에만 uuid로 바꾼다).

create policy teams_channel_select on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and case
      when realtime.topic() ~ '^event:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:teams$'
        then coalesce(public.can_make_teams(substring(realtime.topic() from 7 for 36)::uuid), false)
      else false
    end
  );

create policy teams_channel_insert on realtime.messages
  for insert to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and case
      when realtime.topic() ~ '^event:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:teams$'
        then coalesce(public.can_make_teams(substring(realtime.topic() from 7 for 36)::uuid), false)
      else false
    end
  );
