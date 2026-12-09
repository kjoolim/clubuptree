-- ensure_push_dispatch_schedule: 0030 cron이 pg_cron 미설치로 건너뛴 환경 복구.
-- 멱등: 잡이 없거나 schedule/command가 다르면 재등록. 클라이언트 호출 불가.

create or replace function public.ensure_push_dispatch_schedule()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jobname text := 'push-dispatch-every-minute';
  v_schedule text := '* * * * *';
  v_command text := 'select public.invoke_push_dispatch()';
  v_jobid bigint;
  v_existing_schedule text;
  v_existing_command text;
  v_action text := 'unchanged';
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    return jsonb_build_object(
      'ok', false,
      'reason', 'pg_cron_missing',
      'jobname', v_jobname
    );
  end if;

  begin
    select j.jobid, j.schedule, j.command
      into v_jobid, v_existing_schedule, v_existing_command
    from cron.job j
    where j.jobname = v_jobname
    limit 1;
  exception
    when undefined_table then
      return jsonb_build_object(
        'ok', false,
        'reason', 'cron_job_table_missing',
        'jobname', v_jobname
      );
    when undefined_object then
      return jsonb_build_object(
        'ok', false,
        'reason', 'cron_schema_missing',
        'jobname', v_jobname
      );
  end;

  if v_jobid is not null then
    if coalesce(v_existing_schedule, '') = v_schedule
       and trim(both from coalesce(v_existing_command, '')) = v_command then
      return jsonb_build_object(
        'ok', true,
        'action', 'unchanged',
        'jobid', v_jobid,
        'jobname', v_jobname,
        'schedule', v_schedule
      );
    end if;

    begin
      perform cron.unschedule(v_jobid);
    exception
      when others then
        null;
    end;
    v_action := 'replaced';
  else
    v_action := 'created';
  end if;

  begin
    perform cron.schedule(v_jobname, v_schedule, v_command);
  exception
    when others then
      return jsonb_build_object(
        'ok', false,
        'reason', sqlerrm,
        'jobname', v_jobname,
        'action', v_action
      );
  end;

  select j.jobid into v_jobid
  from cron.job j
  where j.jobname = v_jobname
  limit 1;

  return jsonb_build_object(
    'ok', true,
    'action', v_action,
    'jobid', v_jobid,
    'jobname', v_jobname,
    'schedule', v_schedule
  );
exception
  when others then
    return jsonb_build_object(
      'ok', false,
      'reason', sqlerrm,
      'jobname', v_jobname
    );
end;
$$;

revoke all on function public.ensure_push_dispatch_schedule() from public, anon, authenticated;
grant execute on function public.ensure_push_dispatch_schedule() to postgres, service_role;

-- 마이그레이션 적용 시 한 번 시도 (pg_cron 없으면 ok:false JSON, 실패 아님)
select public.ensure_push_dispatch_schedule();
