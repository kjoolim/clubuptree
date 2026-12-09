-- T-044: submit_bulk_results · get_tournament_standings
begin;
create extension if not exists pgtap with schema extensions;
select plan(2);

select has_function('public', 'submit_bulk_results', array['uuid', 'jsonb']);
select has_function('public', 'get_tournament_standings', array['uuid', 'text']);

select * from finish();
rollback;