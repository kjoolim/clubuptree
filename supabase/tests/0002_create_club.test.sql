-- T-011 pgTAP: create_club 기본 직책·임기·용량·레이아웃
begin;

create extension if not exists pgtap with schema extensions;

select plan(10);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    'a1111111-1111-4111-8111-111111111111',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'owner-create@example.com',
    crypt('pw', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  );

insert into public.profiles (id, nickname)
values ('a1111111-1111-4111-8111-111111111111', 'maker');

create or replace function test_as_user(p_uid uuid)
returns void
language plpgsql
as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end;
$$;

select test_as_user('a1111111-1111-4111-8111-111111111111');

select lives_ok(
  $$select public.create_club('테스트클럽', 'jokgu', '서울', 'KR', 'event_first', null)$$,
  'create_club 기본 호출 성공'
);

select is(
  (select count(*)::int from public.club_titles t
    join public.clubs c on c.id = t.club_id
    where c.name = '테스트클럽' and t.archived_at is null),
  3,
  '기본 직책 3개'
);

select is(
  (select count(*)::int from public.club_titles t
    join public.clubs c on c.id = t.club_id
    where c.name = '테스트클럽' and t.is_owner),
  1,
  '회장(owner) 직책 1개'
);

select is(
  (select count(*)::int from public.club_terms t
    join public.clubs c on c.id = t.club_id
    where c.name = '테스트클럽' and t.status = 'active'),
  1,
  '첫 임기 active 1개'
);

select is(
  (select role::text from public.club_members m
    join public.clubs c on c.id = m.club_id
    where c.name = '테스트클럽' and m.user_id = 'a1111111-1111-4111-8111-111111111111'),
  'owner',
  '생성자는 Owner'
);

select is(
  (select quota_bytes from public.storage_usage u
    join public.clubs c on c.id = u.club_id
    where c.name = '테스트클럽'),
  5368709120::bigint,
  'Free 5GB 용량'
);

select is(
  (select template from public.home_layouts h
    join public.clubs c on c.id = h.club_id
    where c.name = '테스트클럽' and h.status = 'published'),
  'event_first',
  '기본 홈 템플릿'
);

select is(
  (select operation_mode from public.club_settings s
    join public.clubs c on c.id = s.club_id
    where c.name = '테스트클럽'),
  'invite',
  'setup 생략 시 초대 가입'
);

select lives_ok(
  $$select public.create_club(
      '명부클럽',
      'golf',
      '부산',
      'KR',
      'ranking_first',
      '{"operation_mode":"roster","readonly_share":"cards","term_name":"2026 운영","term_starts_on":"2026-01-01"}'::jsonb
    )$$,
  'setup 포함 create_club'
);

select is(
  (select operation_mode from public.club_settings s
    join public.clubs c on c.id = s.club_id
    where c.name = '명부클럽'),
  'roster',
  '명부 운영 모드 반영'
);

select * from finish();
rollback;
