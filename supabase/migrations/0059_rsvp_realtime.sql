-- 참석 인원 실시간 채널 권한 (05_API §4, NFR-05, AGENTS 2-1, SCR-102)
-- event:{id}:rsvp private 채널은 그 일정 클럽 회원만 읽는다. 변경 행은 event_rsvps RLS가 한 번 더 거른다.
-- 토픽이 형식에 맞지 않거나 일정이 없으면 거부한다(정규식 검사를 통과할 때만 uuid로 바꾼다).

create policy rsvp_channel_select on realtime.messages
  for select to authenticated
  using (
    coalesce((
      select public.is_club_member(e.club_id)
      from public.events e
      -- 인덱스 키는 스캔 시작 때 계산되므로 CASE를 키 안에 둔다
      where e.id = case
        when realtime.topic() ~ '^event:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:rsvp$'
          then substring(realtime.topic() from 7 for 36)::uuid
      end
    ), false)
  );

-- postgres_changes로 참석 응답 변경을 받으려면 발행 대상이어야 한다
alter publication supabase_realtime add table public.event_rsvps;
