-- authenticated/anon 테이블 privilege = 명시 allow-list
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

create temporary table expect_grant (
  table_name text not null,
  privilege text not null,
  primary key (table_name, privilege)
);

insert into expect_grant(table_name, privilege) values
  ('profiles', 'SELECT'),
  ('profiles', 'INSERT'),
  ('profiles', 'UPDATE'),
  ('clubs', 'SELECT'),
  ('club_members', 'SELECT'),
  ('club_settings', 'SELECT'),
  ('invites', 'SELECT'),
  ('club_terms', 'SELECT'),
  ('club_titles', 'SELECT'),
  ('term_officers', 'SELECT'),
  ('home_layouts', 'SELECT'),
  ('storage_usage', 'SELECT'),
  ('audit_logs', 'SELECT'),
  ('roster_links', 'SELECT'),
  ('member_private', 'SELECT'),
  ('team_sheet_groups', 'SELECT');

select is_empty(
  $$
    select table_name || ':' || privilege
    from expect_grant e
    where not has_table_privilege('authenticated', 'public.' || e.table_name, e.privilege)
  $$,
  '명시 grant가 모두 존재'
);

select is_empty(
  $$
    select t.table_name || ':' || p.privilege
    from (
      select distinct table_name from expect_grant
    ) t
    cross join (values ('SELECT'),('INSERT'),('UPDATE'),('DELETE')) as p(privilege)
    where has_table_privilege('authenticated', 'public.' || t.table_name, p.privilege)
      and not exists (
        select 1 from expect_grant e
        where e.table_name = t.table_name and e.privilege = p.privilege
      )
  $$,
  'authenticated에 allow-list 밖 SELECT/INSERT/UPDATE/DELETE 없음'
);

select is_empty(
  $$
    select t.table_name || ':' || p.privilege
    from (
      select distinct table_name from expect_grant
    ) t
    cross join (values ('SELECT'),('INSERT'),('UPDATE'),('DELETE')) as p(privilege)
    where has_table_privilege('anon', 'public.' || t.table_name, p.privilege)
  $$,
  'anon에 대상 테이블 권한 없음'
);

select * from finish();
rollback;
