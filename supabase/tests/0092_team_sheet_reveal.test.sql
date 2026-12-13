-- T-055x: 조편성 공개 시점 · 권한 · going∪attendance
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','x@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','운영'),
 ('b2222222-2222-4222-8222-222222222222','회원'),
 ('c3333333-3333-4333-8333-333333333333','지정');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('공개클럽','golf',null,'KR','event_first',null);

reset role;
create temporary table tmp_c as select id as club_id from clubs where name='공개클럽';
grant select on tmp_c to authenticated;

insert into club_members(club_id, user_id, role, status, display_name)
select club_id, uid, 'member', 'active', n
from tmp_c, (values
  ('b2222222-2222-4222-8222-222222222222'::uuid, '회원'),
  ('c3333333-3333-4333-8333-333333333333'::uuid, '지정')
) v(uid, n);

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_e as
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_c),
  'title', '월례회',
  'kind', 'tournament',
  'starts_at', now() + interval '1 day'
)) as event_id;
grant select on tmp_e to authenticated;

select lives_ok(
  format(
    $q$select public.save_team_sheet(jsonb_build_object(
      'event_id', %L::uuid,
      'kind', 'golf_groups',
      'mode', 'manual',
      'team_count', 2,
      'slots', jsonb_build_array(
        jsonb_build_object('user_id','a1111111-1111-4111-8111-111111111111','team_no',1),
        jsonb_build_object('user_id','b2222222-2222-4222-8222-222222222222','team_no',2)
      )
    ))$q$,
    (select event_id from tmp_e)
  ),
  '운영진 저장'
);

create temporary table tmp_s as
select id as sheet_id from team_sheets where event_id = (select event_id from tmp_e);
grant select on tmp_s to authenticated;

-- 회원은 편집 중 표를 못 봄
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from team_sheets where event_id = (select event_id from tmp_e)),
  0,
  '회원은 미공개 편집 표를 못 본다'
);

select is(
  public.get_event_detail((select event_id from tmp_e))->>'team_sheet_status',
  null,
  '회원 get_event_detail은 편성 중을 숨긴다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.finalize_team_sheet(
  (select sheet_id from tmp_s),
  jsonb_build_object('mode','manual')
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from team_sheets where event_id = (select event_id from tmp_e)),
  0,
  '회원은 나중에 공개 확정 표를 못 본다'
);
select throws_ok(
  format($q$select public.reveal_team_sheet(%L::uuid)$q$, (select sheet_id from tmp_s)),
  'P0001',
  'FORBIDDEN',
  '회원 reveal_team_sheet 거부'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.reveal_team_sheet((select sheet_id from tmp_s));

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from team_sheets where event_id = (select event_id from tmp_e)),
  1,
  '공개 후 회원이 표를 본다'
);
select is(
  public.get_event_detail((select event_id from tmp_e))->>'team_sheet_status',
  'final',
  '공개 후 회원 team_sheet_status=final'
);

-- 지정 시각이 지난 scheduled는 cron 없이도 보임
set local role postgres;
update team_sheets
set revealed_at = null, reveal_mode = 'scheduled', reveal_at = now() - interval '1 minute'
where id = (select sheet_id from tmp_s);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from team_sheets where event_id = (select event_id from tmp_e)),
  1,
  '지정 시각이 지나면 회원에게 보인다'
);

set local role postgres;
update team_sheets
set revealed_at = null, reveal_mode = 'scheduled', reveal_at = now() + interval '1 day'
where id = (select sheet_id from tmp_s);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from team_sheets where event_id = (select event_id from tmp_e)),
  0,
  '지정 시각 전에는 회원에게 안 보인다'
);

set local role postgres;
select is(
  public.reveal_due_team_sheets(),
  0,
  '아직 시각 전 cron은 0건'
);
update team_sheets set reveal_at = now() - interval '1 second'
where id = (select sheet_id from tmp_s);
select is(
  public.reveal_due_team_sheets(),
  1,
  '시각이 지난 scheduled는 cron이 공개한다'
);
select isnt(
  (select revealed_at from team_sheets where id = (select sheet_id from tmp_s)),
  null,
  'cron이 revealed_at을 채운다'
);

-- 골프 일정 진행자는 조편성 불가, 출석 관리는 가능
reset role;
insert into event_facilitators(event_id, user_id)
select event_id, 'b2222222-2222-4222-8222-222222222222' from tmp_e;

select test_as_user('b2222222-2222-4222-8222-222222222222');
select ok(
  not public.can_make_teams((select event_id from tmp_e)),
  '골프 일정 진행자는 조편성 불가'
);
select ok(
  public.can_manage_attendance((select event_id from tmp_e)),
  '골프 일정 진행자는 출석 관리 가능'
);

-- group_makers 권한
select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  format(
    $q$select public.update_club_settings(%L::uuid, jsonb_build_object(
      'group_makers', jsonb_build_array('c3333333-3333-4333-8333-333333333333'),
      'match_chair_ids', jsonb_build_array('b2222222-2222-4222-8222-222222222222'),
      'group_reveal_default', 'manual'
    ))$q$,
    (select club_id from tmp_c)
  ),
  '조편성 권한 저장'
);

select test_as_user('c3333333-3333-4333-8333-333333333333');
select ok(
  public.can_make_teams((select event_id from tmp_e)),
  'group_makers는 조편성 가능'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select ok(
  public.can_make_teams((select event_id from tmp_e)),
  '경기위원장은 조편성 가능'
);

-- notifications는 본인 행만 보이므로 전체 건수는 postgres로 센다
reset role;
select is(
  (select count(*)::int from notifications
    where key = 'team.revealed'
      and group_key = 'team.revealed:' || (select sheet_id from tmp_s)::text),
  6,
  '수동 공개·cron 공개 때 활성 회원에게 알림이 간다'
);

select * from finish();
rollback;
