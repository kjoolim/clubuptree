-- pg_cron 1분마다 push-dispatch 호출 (pg_net). URL·키는 vault에서만 읽음.
-- CI/로컬: vault 비밀 없거나 확장 없으면 no-op (에러 아님).

create or replace function public.invoke_push_dispatch()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_bearer text;
  v_headers jsonb;
begin
  -- vault 미설치·비밀 없음 → 조용히 종료
  begin
    select ds.decrypted_secret into v_url
    from vault.decrypted_secrets ds
    where ds.name = 'push_dispatch_url'
    limit 1;
    select ds.decrypted_secret into v_bearer
    from vault.decrypted_secrets ds
    where ds.name = 'push_dispatch_bearer'
    limit 1;
  exception
    when undefined_table then
      return;
    when undefined_object then
      return;
    when others then
      return;
  end;

  if v_url is null or length(trim(v_url)) = 0 then
    return;
  end if;
  if v_bearer is null or length(trim(v_bearer)) = 0 then
    return;
  end if;

  v_headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || v_bearer
  );

  begin
    perform net.http_post(
      url := v_url,
      headers := v_headers,
      body := '{}'::jsonb
    );
  exception
    when undefined_function then
      return;
    when undefined_object then
      return;
    when others then
      return;
  end;
end;
$$;

revoke execute on function public.invoke_push_dispatch() from public, anon, authenticated;
grant execute on function public.invoke_push_dispatch() to service_role;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- 기존 동일 이름 잡이 있으면 제거 후 재등록
    begin
      perform cron.unschedule(j.jobid)
      from cron.job j
      where j.jobname = 'push-dispatch-every-minute';
    exception
      when others then
        null;
    end;
    perform cron.schedule(
      'push-dispatch-every-minute',
      '* * * * *',
      $job$select public.invoke_push_dispatch()$job$
    );
  end if;
exception
  when others then
    -- 로컬/CI에서 cron·권한 없어도 마이그레이션 실패하지 않음
    null;
end;
$cron$;
