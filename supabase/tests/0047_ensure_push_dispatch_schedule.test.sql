-- ensure_push_dispatch_schedule: 멱등 + authenticated 실행 거부
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

-- pg_cron 없으면 스킵 가능한 환경에서도 함수는 존재해야 함
select has_function(
  'public',
  'ensure_push_dispatch_schedule',
  array[]::text[],
  'ensure_push_dispatch_schedule 함수 존재'
);

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ens@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id, nickname) values ('b2222222-2222-4222-8222-222222222222','ens');

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.ensure_push_dispatch_schedule()$$,
  '42501',
  null,
  'authenticated는 ensure_push_dispatch_schedule 실행 불가'
);
reset role;

-- 멱등: 두 번 호출해도 동일 jobname 잡은 1개 (pg_cron 있을 때만 강한 검증)
do $chk$
declare
  v_has_cron boolean;
  v_r1 jsonb;
  v_r2 jsonb;
  v_count int;
begin
  select exists (select 1 from pg_extension where extname = 'pg_cron') into v_has_cron;
  if not v_has_cron then
    -- CI/로컬 without cron: 호출은 살아 있고 ok=false
    perform public.ensure_push_dispatch_schedule();
    perform public.ensure_push_dispatch_schedule();
    return;
  end if;

  v_r1 := public.ensure_push_dispatch_schedule();
  v_r2 := public.ensure_push_dispatch_schedule();

  select count(*) into v_count
  from cron.job
  where jobname = 'push-dispatch-every-minute';

  if v_count is distinct from 1 then
    raise exception 'expected 1 push-dispatch job, got %', v_count;
  end if;
  if (v_r2->>'action') is distinct from 'unchanged' then
    raise exception 'second call should be unchanged, got %', v_r2;
  end if;
end;
$chk$;

select ok(true, 'ensure_push_dispatch_schedule 두 번 호출 → 잡 1개(또는 pg_cron 없음 no-op)');

-- schedule/command 불일치 시 교정
do $fix$
declare
  v_has_cron boolean;
  v_jobid bigint;
  v_r jsonb;
begin
  select exists (select 1 from pg_extension where extname = 'pg_cron') into v_has_cron;
  if not v_has_cron then
    return;
  end if;

  select jobid into v_jobid from cron.job where jobname = 'push-dispatch-every-minute' limit 1;
  if v_jobid is not null then
    perform cron.unschedule(v_jobid);
  end if;
  perform cron.schedule(
    'push-dispatch-every-minute',
    '*/5 * * * *',
    $job$select 1$job$
  );

  v_r := public.ensure_push_dispatch_schedule();
  if (v_r->>'ok')::boolean is not true then
    raise exception 'fix failed: %', v_r;
  end if;
  if (v_r->>'action') is distinct from 'replaced' then
    raise exception 'expected replaced, got %', v_r;
  end if;
  if not exists (
    select 1 from cron.job
    where jobname = 'push-dispatch-every-minute'
      and schedule = '* * * * *'
      and trim(both from command) = 'select public.invoke_push_dispatch()'
  ) then
    raise exception 'schedule/command not corrected';
  end if;
end;
$fix$;

select ok(true, 'ensure_push_dispatch_schedule가 다른 schedule/command면 교정');

-- allow-list 가드: authenticated EXECUTE에 포함되면 안 됨
select is(
  (
    select count(*)::int
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'ensure_push_dispatch_schedule'
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')
  ),
  0,
  'ensure_push_dispatch_schedule는 authenticated allow-list 밖'
);

select * from finish();
rollback;
