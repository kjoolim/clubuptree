-- T-081: preview_invite 다음 일정·만료 주입, preview_event/match/bylaw 비회원 최소 정보
-- 시각은 clubuptree.freeze_now 주입 (now()/current_date에 기대지 않음)
-- anon/authenticated는 세션 소유자 temp 테이블을 못 읽음 → set_config로 id/code 전달
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('a8100000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'share-own@ex.com', crypt('pw', gen_salt('bf')), now(),
   '{"provider":"email"}'::jsonb, '{}'::jsonb, now(), now()),
  ('a8100000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'share-mem@ex.com', crypt('pw', gen_salt('bf')), now(),
   '{"provider":"email"}'::jsonb, '{}'::jsonb, now(), now());

insert into public.profiles (id, nickname) values
  ('a8100000-0000-4000-8000-000000000001', 'share-owner'),
  ('a8100000-0000-4000-8000-000000000002', 'share-mem');

create or replace function test_as_user(p_uid uuid)
returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end;
$$;

-- 고정: 2026-06-15 00:00 KST = 2026-06-14 15:00 UTC
select set_config('clubuptree.freeze_now', '2026-06-14 15:00:00+00', true);

select test_as_user('a8100000-0000-4000-8000-000000000001');
select public.create_club('공유미리보기클럽', 'jokgu', '서울', 'KR', 'event_first', null);

reset role;
select set_config(
  'test.share_club',
  (select id::text from public.clubs where name = '공유미리보기클럽'),
  true
);

insert into public.club_members (club_id, user_id, role, status)
values (
  current_setting('test.share_club')::uuid,
  'a8100000-0000-4000-8000-000000000002',
  'member',
  'active'
);

insert into public.events (id, club_id, kind, title, starts_at, place_name, created_by)
values
  (
    'b8100000-0000-4000-8000-000000000011',
    current_setting('test.share_club')::uuid,
    'regular',
    '지난 모임',
    '2026-06-14 14:00:00+00',
    '옛 장소',
    'a8100000-0000-4000-8000-000000000001'
  ),
  (
    'b8100000-0000-4000-8000-000000000012',
    current_setting('test.share_club')::uuid,
    'tournament',
    '6월 월례회',
    '2026-06-20 22:00:00+00',
    '족구장 A',
    'a8100000-0000-4000-8000-000000000001'
  );

select test_as_user('a8100000-0000-4000-8000-000000000001');
select public.create_invite(
  current_setting('test.share_club')::uuid,
  '2026-06-30 15:00:00+00',
  null
);

reset role;
select set_config(
  'test.share_code',
  (
    select code
    from public.invites
    where club_id = current_setting('test.share_club')::uuid
    order by created_at desc
    limit 1
  ),
  true
);

set local role anon;
select ok(
  (select (public.preview_invite(current_setting('test.share_code'))->>'member_count')::int >= 2),
  'anon preview_invite: 회원 수'
);

select is(
  (select public.preview_invite(current_setting('test.share_code'))->'next_event'->>'title'),
  '6월 월례회',
  'anon preview_invite: 다음 일정은 freeze_now 이후 첫 일정'
);

select ok(
  (
    select (public.preview_invite(current_setting('test.share_code'))->>'expires_at')::timestamptz
      = '2026-06-30 15:00:00+00'::timestamptz
  ),
  'anon preview_invite: expires_at'
);

select ok(
  (select public.preview_invite(current_setting('test.share_code'))->'next_event' ? 'place_name'),
  'anon preview_invite: 다음 일정에 장소(회원 이름 필드 없음)'
);

select set_config('clubuptree.freeze_now', '2026-07-01 00:00:00+00', true);
select throws_ok(
  $$select public.preview_invite(current_setting('test.share_code'))$$,
  'P0001',
  'INVITE_INVALID',
  '만료된 초대는 INVITE_INVALID (주입 시각)'
);

select set_config('clubuptree.freeze_now', '2026-06-14 15:00:00+00', true);

select is(
  (select public.preview_event('b8100000-0000-4000-8000-000000000012')->>'allowed'),
  'true',
  'anon preview_event: allowed'
);

select is(
  (select public.preview_event('b8100000-0000-4000-8000-000000000012')->'event'->>'title'),
  '6월 월례회',
  'anon preview_event: 제목만 (참석자 목록 없음)'
);

select ok(
  (
    select not (public.preview_event('b8100000-0000-4000-8000-000000000012')->'event' ? 'facilitators')
      and not (public.preview_event('b8100000-0000-4000-8000-000000000012') ? 'members')
  ),
  'anon preview_event: 회원·진행자 필드 없음'
);

reset role;
insert into public.matches (
  id, club_id, sport, event_id, played_at, status, entered_by, entered_as_admin
)
values (
  'c8100000-0000-4000-8000-000000000021',
  current_setting('test.share_club')::uuid,
  'jokgu',
  'b8100000-0000-4000-8000-000000000012',
  '2026-06-20 23:00:00+00',
  'confirmed',
  'a8100000-0000-4000-8000-000000000001',
  true
);
insert into public.jokgu_sets (match_id, set_no, side1, side2) values
  ('c8100000-0000-4000-8000-000000000021', 1, 15, 10),
  ('c8100000-0000-4000-8000-000000000021', 2, 15, 13);

set local role anon;
select is(
  (select jsonb_array_length(public.preview_match('c8100000-0000-4000-8000-000000000021')->'match'->'sets')),
  2,
  'anon preview_match: 세트 점수만'
);

select ok(
  (
    select not (public.preview_match('c8100000-0000-4000-8000-000000000021')->'match' ? 'participants')
      and not (public.preview_match('c8100000-0000-4000-8000-000000000021') ? 'names')
  ),
  'anon preview_match: 참가자 이름 없음'
);

select is(
  (select public.preview_bylaw(current_setting('test.share_club')::uuid, '제5조')->>'content_available'),
  'false',
  'anon preview_bylaw: 회칙 테이블 전 content_available=false'
);

select is(
  (select public.preview_bylaw(current_setting('test.share_club')::uuid, '제5조')->'article'->>'ref'),
  '제5조',
  'anon preview_bylaw: 조항 ref만'
);

reset role;
update public.club_settings
set operation_mode = 'roster', readonly_share = 'none'
where club_id = current_setting('test.share_club')::uuid;

set local role anon;
select is(
  (select public.preview_event('b8100000-0000-4000-8000-000000000012')->>'allowed'),
  'false',
  'roster+readonly_share=none → preview_event allowed=false'
);

select is(
  (select public.preview_match('c8100000-0000-4000-8000-000000000021')->>'reason'),
  'SHARE_DISABLED',
  'roster+readonly_share=none → SHARE_DISABLED'
);

select * from finish();
rollback;
