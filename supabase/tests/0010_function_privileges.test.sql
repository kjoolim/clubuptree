-- authenticated가 실행할 수 있는 public 함수 = allow-list와 정확히 일치
begin;
create extension if not exists pgtap with schema extensions;
select plan(2);

create temporary table allow_list (sig text primary key);
insert into allow_list(sig) values
  ('is_club_member(uuid)'),
  ('is_club_admin(uuid)'),
  ('can_invite(uuid)'),
  ('can_pay_for_club(uuid)'),
  ('create_club(text,sport_code,text,character,text,jsonb)'),
  ('create_invite(uuid,timestamp with time zone,integer)'),
  ('list_invites(uuid)'),
  ('revoke_invite(uuid)'),
  ('preview_invite(text)'),
  ('accept_invite(text,text,uuid)'),
  ('approve_member(uuid,uuid)'),
  ('reject_member(uuid,uuid)'),
  ('list_my_clubs()'),
  ('list_club_members(uuid)'),
  ('set_member_role(uuid,uuid,club_role)'),
  ('set_display_name(uuid,uuid,text)'),
  ('leave_club(uuid)'),
  ('remove_member(uuid,uuid,text,boolean)'),
  ('unblock_member(uuid,uuid)'),
  ('transfer_ownership(uuid,uuid)'),
  ('update_club_settings(uuid,jsonb)'),
  ('create_roster_link(uuid,uuid,integer)'),
  ('claim_roster_member(text)'),
  ('update_member_private(uuid,uuid,jsonb)');

create temporary table actual_auth_exec (sig text primary key);
insert into actual_auth_exec(sig)
select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')'
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prokind = 'f'
  and has_function_privilege('authenticated', p.oid, 'EXECUTE');

select is_empty(
  $$select sig from actual_auth_exec except select sig from allow_list$$,
  'authenticated EXECUTE에 allow-list 밖 함수 없음'
);

select is_empty(
  $$select sig from allow_list except select sig from actual_auth_exec$$,
  'allow-list 함수는 모두 authenticated가 EXECUTE 가능'
);

select * from finish();
rollback;
