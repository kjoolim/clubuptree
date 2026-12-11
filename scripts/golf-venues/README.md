# 골프장 기초데이터 가져오기 (FR-B28 ①, T-049)

문화체육관광부 '전국 골프장 현황'을 `golf_venues`(source='mcst')에 넣는다. **CSV 원본은 저장소에 넣지 않는다.**

| 항목 | 값 |
|---|---|
| 데이터 | [문화체육관광부_전국 골프장 현황 (data.go.kr 15118920)](https://www.data.go.kr/data/15118920/fileData.do) |
| 이용허락 | 이용허락범위 제한 없음 |
| 기준일 | 2024-12-31 (포털 수정일 2026-10-06, 데이터 버전 8) |
| 내려받기 | 위 페이지 [다운로드] → zip. 안의 `문화체육관광부_전국 골프장 현황_20241231_정비.csv`(UTF-8) |
| 건수 | 541줄 → 회원제·대중제로 나뉜 같은 골프장을 합쳐 **500곳** |

## 실행

```bash
# 1) 내려받은 zip을 풀고 정비.csv 경로를 넘긴다
node scripts/golf-venues/import-mcst.ts ~/Downloads/…_정비.csv --dry-run   # 건수만
SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
  node scripts/golf-venues/import-mcst.ts ~/Downloads/…_정비.csv           # 넣기

# 2) service role 키가 없으면 SQL로 뽑아 SQL 편집기·Supabase MCP execute_sql로 실행
node scripts/golf-venues/import-mcst.ts ~/Downloads/…_정비.csv --sql > /tmp/golf-venues.sql
```

- Node 22.18 이상(TypeScript 그대로 실행). 의존성 없음.
- 결과 한 줄: `inserted`·`updated`·`unchanged`. **멱등**: 같은 파일을 다시 돌리면 0·0·전체.
- 키(`source_key`)는 `시군구코드:정리한 이름`(시군구가 없는 세종은 시도코드). 정리 규칙은 DB `golf_name_norm`과 같다.
- 다시 돌리면 지역·주소·홀 수·구분만 고친다. 이름·폐업(status)·확인 여부는 건드리지 않는다(폐업 반영은 행안부 동기화, P1).
- 키 값은 셸 기록·로그에 남기지 않는다. 출력에 키를 쓰지 않는다.

## 테스트

- `node --test scripts/golf-venues/mcst.test.ts` — CSV 읽기·합치기·차이 계산(합성 예시 `fixtures/sample.csv`)
- `bash scripts/golf-venues/check-idempotent.sh` — 로컬 Supabase에서 REST·SQL 모드를 두 번씩 돌려 두 번째가 0건인지(CI pgTAP 잡)
