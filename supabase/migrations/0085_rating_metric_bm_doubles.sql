-- T-137 (part 1/2): rating_metric에 bm_doubles 추가 (FR-I12)
-- enum ADD VALUE는 같은 트랜잭션에서 바로 쓸 수 없어 파일 분리.
-- 번호: T-050=0084 선점. T-050 머지 후 main 마지막+1부터 rename.

do $$
begin
  if not exists (
    select 1 from pg_enum e
    join pg_type t on t.oid = e.enumtypid
    where t.typname = 'rating_metric' and e.enumlabel = 'bm_doubles'
  ) then
    alter type public.rating_metric add value 'bm_doubles';
  end if;
end $$;
