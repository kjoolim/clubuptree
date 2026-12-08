-- T-023: 공지 작성·고정 상한·읽음
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select x.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', x.email,
       crypt('pw', gen_salt('bf')), now(), '{"provider":"email"}'::jsonb, '{}'::jsonb, now(), now()
from (values
  ('a1111111-1111-4111-8111-111111111111'::uuid, 'o@ex.com'),
  ('b2222222-2222-4222-8222-222222222222'::uuid, 'm1@ex.com')
) as x(id, email);
insert into public.profiles(id, nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','m1');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('공지클럽','jokgu',null,'KR','event_first',null);
create temporary table tmp_club as select id as club_id from clubs where name='공지클럽';

reset role;
insert into club_members(club_id,user_id,role,status)
select club_id, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_club;

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format(
    $q$select public.upsert_notice(jsonb_build_object(
      'club_id', %L::uuid, 'title', '불가', 'body', 'x', 'pinned', false
    ))$q$,
    (select club_id from tmp_club)
  ),
  'P0001', 'FORBIDDEN', '회원은 공지 작성 불가'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_notice(notice_id uuid);
insert into tmp_notice
select public.upsert_notice(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'title', '고정1',
  'body', '본문',
  'pinned', true
));

select is(
  (select count(*)::int from notices where club_id=(select club_id from tmp_club) and pinned),
  1,
  '고정 공지 1건'
);

select public.upsert_notice(jsonb_build_object(
  'club_id', (select club_id from tmp_club), 'title', '고정2', 'body', 'b', 'pinned', true
));
select public.upsert_notice(jsonb_build_object(
  'club_id', (select club_id from tmp_club), 'title', '고정3', 'body', 'c', 'pinned', true
));
select throws_ok(
  format(
    $q$select public.upsert_notice(jsonb_build_object(
      'club_id', %L::uuid, 'title', '고정4', 'body', 'd', 'pinned', true
    ))$q$,
    (select club_id from tmp_club)
  ),
  'P0001', 'VALIDATION_FAILED', '고정 공지 최대 3건'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (public.mark_notice_read((select notice_id from tmp_notice)))->>'ok',
  'true',
  '회원 읽음 처리'
);
select is(
  ((public.get_notice_detail((select notice_id from tmp_notice)))->>'read_count')::int,
  1,
  '읽음 수 1'
);
select is(
  jsonb_array_length(public.list_pinned_notices((select club_id from tmp_club))),
  3,
  '홈 pinned_notice 최대 3'
);

select * from finish();
rollback;
