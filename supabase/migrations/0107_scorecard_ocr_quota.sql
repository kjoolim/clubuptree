-- CLU-182: 스코어카드 OCR 클럽당 일일 한도 (하루 20회)
-- migration 0107 (main 0106+1). 열린 마이그레이션 PR 없음.

create table public.club_scorecard_ocr_usage (
  club_id uuid not null references public.clubs on delete cascade,
  day date not null,
  count int not null default 0 check (count >= 0),
  updated_at timestamptz not null default now(),
  primary key (club_id, day)
);

comment on table public.club_scorecard_ocr_usage is
  '스코어카드 OCR 호출 횟수(클럽·UTC 일자). Edge scorecard-ocr만 갱신.';

create trigger club_scorecard_ocr_usage_set_updated_at
before update on public.club_scorecard_ocr_usage
for each row execute function public.set_updated_at();

alter table public.club_scorecard_ocr_usage enable row level security;

-- 클라이언트 직접 접근 없음 (RPC·service_role만)
revoke all on table public.club_scorecard_ocr_usage from public, anon, authenticated;
grant select, insert, update on table public.club_scorecard_ocr_usage to service_role;

create or replace function public.consume_scorecard_ocr_quota(
  p_club_id uuid,
  p_limit int default 20
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (timezone('utc', now()))::date;
  v_count int;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_club_id is null or p_limit is null or p_limit < 1 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  insert into public.club_scorecard_ocr_usage (club_id, day, count)
  values (p_club_id, v_day, 1)
  on conflict (club_id, day) do update
    set count = public.club_scorecard_ocr_usage.count + 1,
        updated_at = now()
  where public.club_scorecard_ocr_usage.count < p_limit
  returning count into v_count;

  if v_count is null then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  return greatest(p_limit - v_count, 0);
end;
$$;

comment on function public.consume_scorecard_ocr_quota(uuid, int) is
  '운영진만. 클럽 OCR 일일 한도 소비 후 남은 횟수 반환. 초과 시 RATE_LIMITED.';

revoke all on function public.consume_scorecard_ocr_quota(uuid, int)
  from public, anon, authenticated;
grant execute on function public.consume_scorecard_ocr_quota(uuid, int)
  to authenticated;
