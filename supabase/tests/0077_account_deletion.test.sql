-- T-090 계정 삭제·익명화·내보내기 (NFR-04)
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

create or replace function test_as(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select set_config('app.now', '2026-06-01T00:00:00+00', true);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a0000001-0001-4001-8001-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','owner@x.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('a0000001-0001-4001-8001-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','member@x.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('a0000001-0001-4001-8001-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','solo@x.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('a0000001-0001-4001-8001-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','other@x.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values
 ('a0000001-0001-4001-8001-000000000001','a0000001-0001-4001-8001-000000000001','{"sub":"a0000001-0001-4001-8001-000000000001","email":"owner@x.com"}'::jsonb,'email',now(),now(),now()),
 ('a0000001-0001-4001-8001-000000000002','a0000001-0001-4001-8001-000000000002','{"sub":"a0000001-0001-4001-8001-000000000002","email":"member@x.com"}'::jsonb,'email',now(),now(),now()),
 ('a0000001-0001-4001-8001-000000000003','a0000001-0001-4001-8001-000000000003','{"sub":"a0000001-0001-4001-8001-000000000003","email":"solo@x.com"}'::jsonb,'email',now(),now(),now()),
 ('a0000001-0001-4001-8001-000000000004','a0000001-0001-4001-8001-000000000004','{"sub":"a0000001-0001-4001-8001-000000000004","email":"other@x.com"}'::jsonb,'email',now(),now(),now());

insert into public.profiles(id, nickname, avatar_path) values
 ('a0000001-0001-4001-8001-000000000001','운영자','avatars/owner.png'),
 ('a0000001-0001-4001-8001-000000000002','회원갑','avatars/member.png'),
 ('a0000001-0001-4001-8001-000000000003','혼자','avatars/solo.png'),
 ('a0000001-0001-4001-8001-000000000004','상대','avatars/other.png');

select test_as('a0000001-0001-4001-8001-000000000001');
select public.create_club('위시티족구','jokgu',null,'KR','event_first',null);
reset role;

insert into public.club_members(club_id, user_id, role, status, display_name)
select c.id, 'a0000001-0001-4001-8001-000000000002', 'member', 'active', '김갑'
from public.clubs c where c.name = '위시티족구';
insert into public.club_members(club_id, user_id, role, status, display_name)
select c.id, 'a0000001-0001-4001-8001-000000000004', 'member', 'active', '상대님'
from public.clubs c where c.name = '위시티족구';

select test_as('a0000001-0001-4001-8001-000000000003');
select public.create_club('혼자골프','golf',null,'KR','event_first',null);
reset role;

insert into public.dues_items(id, club_id, title, amount, currency, due_on, created_by)
select
  'd0000001-0001-4001-8001-0000000000d1',
  c.id,
  '6월 회비', 10000, 'KRW', '2026-06-30',
  'a0000001-0001-4001-8001-000000000001'
from public.clubs c where c.name = '위시티족구';

insert into public.dues_payments(item_id, user_id, paid, paid_at) values
 ('d0000001-0001-4001-8001-0000000000d1','a0000001-0001-4001-8001-000000000002', true, '2026-06-01T00:00:00+00'),
 ('d0000001-0001-4001-8001-0000000000d1','a0000001-0001-4001-8001-000000000004', true, '2026-06-01T00:00:00+00');

insert into public.matches(id, club_id, sport, status, played_at, entered_by)
select
  'b0000001-0001-4001-8001-000000000001',
  c.id,
  'jokgu', 'confirmed', '2026-05-01T03:00:00+00',
  'a0000001-0001-4001-8001-000000000001'
from public.clubs c where c.name = '위시티족구';

insert into public.match_participants(match_id, user_id, side, result) values
 ('b0000001-0001-4001-8001-000000000001','a0000001-0001-4001-8001-000000000002',1,1),
 ('b0000001-0001-4001-8001-000000000001','a0000001-0001-4001-8001-000000000004',2,0);

insert into public.jokgu_sets(match_id, set_no, side1, side2) values
 ('b0000001-0001-4001-8001-000000000001',1,15,10);

insert into public.push_tokens(token, user_id, platform, web_keys, updated_at)
values (
  'tok-member',
  'a0000001-0001-4001-8001-000000000002',
  'web',
  '{"p256dh":"x","auth":"y"}'::jsonb,
  now()
);

insert into public.notification_prefs(user_id) values ('a0000001-0001-4001-8001-000000000002');

select test_as('a0000001-0001-4001-8001-000000000002');
select is(public.get_account_deletion_status() ->> 'status', 'none', '삭제 요청 전 status=none');
reset role;

select test_as('a0000001-0001-4001-8001-000000000001');
select throws_ok(
  $$select public.request_account_deletion(null, false)$$,
  'P0001',
  'OWNER_TRANSFER_REQUIRED',
  'Owner는 OWNER_TRANSFER_REQUIRED'
);
reset role;

select test_as('a0000001-0001-4001-8001-000000000002');
select ok(
  (public.request_account_deletion('테스트', false) ->> 'scheduled_at')::timestamptz
    = '2026-06-08T00:00:00+00'::timestamptz,
  '요청 시 scheduled_at = now+7일'
);
select is(public.get_account_deletion_status() ->> 'status', 'pending', '요청 후 pending');
reset role;

select is(
  (select nickname from public.profiles where id = 'a0000001-0001-4001-8001-000000000002'),
  '탈퇴한 회원',
  '즉시 닉네임이 탈퇴한 회원'
);
select is(
  (select avatar_path from public.profiles where id = 'a0000001-0001-4001-8001-000000000002'),
  null,
  '아바타 경로 비움'
);
select is(
  (select m.status::text from public.club_members m
   join public.clubs c on c.id = m.club_id
   where c.name = '위시티족구' and m.user_id = 'a0000001-0001-4001-8001-000000000002'),
  'left',
  '클럽 멤버십 left'
);
select is(
  (select m.display_name from public.club_members m
   join public.clubs c on c.id = m.club_id
   where c.name = '위시티족구' and m.user_id = 'a0000001-0001-4001-8001-000000000002'),
  null,
  '클럽 표시 이름 비움'
);
select is(
  (select count(*)::int from public.push_tokens where user_id = 'a0000001-0001-4001-8001-000000000002'),
  0,
  '푸시 토큰 삭제'
);
select is(
  (select count(*)::int from public.notification_prefs where user_id = 'a0000001-0001-4001-8001-000000000002'),
  0,
  '알림 설정 삭제'
);

select is(
  (select count(*)::int from public.match_participants
   where match_id = 'b0000001-0001-4001-8001-000000000001'),
  2,
  '경기 참가자 행 유지'
);
select is(
  (select nickname from public.profiles where id = 'a0000001-0001-4001-8001-000000000004'),
  '상대',
  '상대 닉네임 불변'
);
select is(
  (select count(*)::int from public.dues_payments
   where item_id = 'd0000001-0001-4001-8001-0000000000d1' and paid),
  2,
  '회비 납부 합계(건수) 불변'
);

select is(
  (select count(*)::int from public.club_members m
   join public.clubs c on c.id = m.club_id
   where c.name = '위시티족구' and m.status = 'active'
     and m.user_id = 'a0000001-0001-4001-8001-000000000002'),
  0,
  'active 회원 목록에서 제외'
);

select test_as('a0000001-0001-4001-8001-000000000002');
select lives_ok($$select public.cancel_account_deletion()$$, '유예 중 취소 가능');
select is(public.get_account_deletion_status() ->> 'status', 'none', '취소 후 status=none');
reset role;

select is(
  (select nickname from public.profiles where id = 'a0000001-0001-4001-8001-000000000002'),
  '회원갑',
  '취소 후 닉네임 복원'
);
select is(
  (select m.status::text from public.club_members m
   join public.clubs c on c.id = m.club_id
   where c.name = '위시티족구' and m.user_id = 'a0000001-0001-4001-8001-000000000002'),
  'active',
  '취소 후 멤버십 active 복원'
);
select is(
  (select m.display_name from public.club_members m
   join public.clubs c on c.id = m.club_id
   where c.name = '위시티족구' and m.user_id = 'a0000001-0001-4001-8001-000000000002'),
  '김갑',
  '취소 후 표시 이름 복원'
);

select test_as('a0000001-0001-4001-8001-000000000002');
select public.request_account_deletion(null, false);
reset role;

select set_config('app.now', '2026-06-09T00:00:00+00', true);
set local role service_role;
select lives_ok(
  $$select public.finalize_account_deletion('a0000001-0001-4001-8001-000000000002', '2026-06-09T00:00:00+00'::timestamptz)$$,
  '워커 finalize 1회'
);
select lives_ok(
  $$select public.finalize_account_deletion('a0000001-0001-4001-8001-000000000002', '2026-06-09T00:00:00+00'::timestamptz)$$,
  '워커 finalize 2회도 안전(멱등)'
);
select public.mark_account_deletion_completed(
  'a0000001-0001-4001-8001-000000000002',
  '2026-06-09T00:00:00+00'::timestamptz,
  null
);
select lives_ok(
  $$select public.mark_account_deletion_completed(
    'a0000001-0001-4001-8001-000000000002',
    '2026-06-09T00:00:00+00'::timestamptz,
    null
  )$$,
  'completed 표시 멱등'
);
reset role;

select isnt(
  (select deleted_at from public.profiles where id = 'a0000001-0001-4001-8001-000000000002'),
  null,
  '완료 후 profiles.deleted_at 설정'
);
select ok(
  (select completed_at is not null from public.account_deletions
   where user_id = 'a0000001-0001-4001-8001-000000000002'),
  'account_deletions.completed_at'
);

select set_config('app.now', '2026-06-01T00:00:00+00', true);
select test_as('a0000001-0001-4001-8001-000000000003');
select throws_ok(
  $$select public.request_account_deletion(null, false)$$,
  'P0001',
  'OWNER_TRANSFER_REQUIRED',
  '혼자 Owner도 기본은 차단(클럽 함께 삭제 안내)'
);
select ok(
  (public.request_account_deletion(null, true) ->> 'scheduled_at') is not null,
  'delete_solo_clubs=true 면 요청 성공'
);
reset role;

select is(
  (select count(*)::int from public.clubs where name = '혼자골프'),
  1,
  '요청 직후엔 혼자 클럽이 아직 남아 있음(7일 유예)'
);
select is(
  (select m.status::text from public.club_members m
   join public.clubs c on c.id = m.club_id
   where c.name = '혼자골프' and m.user_id = 'a0000001-0001-4001-8001-000000000003'),
  'left',
  '유예 중 혼자 클럽 멤버십은 left(목록·접근 제외)'
);

select test_as('a0000001-0001-4001-8001-000000000003');
select lives_ok($$select public.cancel_account_deletion()$$, '혼자 클럽 유예 중 취소');
reset role;
select is(
  (select count(*)::int from public.clubs where name = '혼자골프'),
  1,
  '취소 후 혼자 클럽·기록 유지'
);
select is(
  (select m.status::text from public.club_members m
   join public.clubs c on c.id = m.club_id
   where c.name = '혼자골프' and m.user_id = 'a0000001-0001-4001-8001-000000000003'),
  'active',
  '취소 후 혼자 클럽 멤버십 복원'
);

select set_config('app.now', '2026-06-01T00:00:00+00', true);
select test_as('a0000001-0001-4001-8001-000000000003');
select public.request_account_deletion(null, true);
reset role;
select set_config('app.now', '2026-06-09T00:00:00+00', true);
set local role service_role;
select public.finalize_account_deletion(
  'a0000001-0001-4001-8001-000000000003',
  '2026-06-09T00:00:00+00'::timestamptz
);
select public.mark_account_deletion_completed(
  'a0000001-0001-4001-8001-000000000003',
  '2026-06-09T00:00:00+00'::timestamptz,
  null
);
reset role;
select is(
  (select count(*)::int from public.clubs where name = '혼자골프'),
  0,
  '7일 뒤 finalize 시 혼자뿐인 클럽 삭제'
);

select set_config('app.now', '2026-07-01T01:00:00+00', true);
select test_as('a0000001-0001-4001-8001-000000000004');
select ok((public.build_account_export(null) -> 'profile') is not null, '내보내기 1회');
select ok((public.build_account_export(null) -> 'clubs') is not null, '내보내기 2회');
select ok((public.build_account_export(null) -> 'dues_payments') is not null, '내보내기 3회');
select throws_ok(
  $$select public.build_account_export(null)$$,
  'P0001',
  'RATE_LIMITED',
  '하루 4회째는 RATE_LIMITED'
);
reset role;

select test_as('a0000001-0001-4001-8001-000000000004');
select is(
  (select count(*)::int from public.account_deletions
   where user_id = 'a0000001-0001-4001-8001-000000000002'),
  0,
  '다른 회원 삭제 행은 RLS로 안 보임'
);
reset role;

select * from finish();
rollback;
