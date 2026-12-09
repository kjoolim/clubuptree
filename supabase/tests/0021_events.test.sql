-- T-020: TC-DB-EV-04 RRULE 12주 + upsert 권한
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','m');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('일정클럽','jokgu',null,'KR','event_first',null);

create temporary table tmp_club as
select id from clubs where name='일정클럽';

-- 다음 토요일 10:00 KST
create temporary table tmp_start as
select (
  date_trunc('day', (now() at time zone 'Asia/Seoul'))
  + ((6 - extract(dow from (now() at time zone 'Asia/Seoul'))::int + 7) % 7) * interval '1 day'
  + time '10:00'
) at time zone 'Asia/Seoul' as starts_at;

select lives_ok(
  format(
    $q$select public.upsert_event(jsonb_build_object(
      'club_id', %L::uuid,
      'title', '토요 정모',
      'starts_at', %L,
      'ends_at', %L,
      'place_name', '체육관',
      'capacity', 16,
      'recurrence', 'FREQ=WEEKLY;BYDAY=SA'
    ))$q$,
    (select id from tmp_club),
    (select starts_at from tmp_start),
    (select starts_at + interval '2 hours' from tmp_start)
  ),
  'TC-DB-EV-04 upsert 반복 일정'
);

select is(
  (select count(*)::int from events where title='토요 정모' and series_id is not null),
  12,
  'TC-DB-EV-04 12주 인스턴스'
);

select ok(
  (
    select bool_and(extract(dow from (starts_at at time zone 'Asia/Seoul')) = 6)
    from events where title='토요 정모'
  ),
  'TC-DB-EV-04 KST 기준 토요일'
);

select ok(
  (
    select bool_and((starts_at at time zone 'Asia/Seoul')::time = time '10:00')
    from events where title='토요 정모'
  ),
  'TC-DB-EV-04 KST 같은 시각'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format(
    $q$select public.upsert_event(jsonb_build_object(
      'club_id', %L::uuid,
      'title', '거부',
      'starts_at', %L
    ))$q$,
    (select id from tmp_club),
    (select starts_at from tmp_start)
  ),
  'P0001', 'FORBIDDEN', '비운영진 upsert 거부'
);

select * from finish();
rollback;
