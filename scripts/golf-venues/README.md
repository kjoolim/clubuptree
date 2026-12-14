# 골프장 기초데이터 가져오기 (FR-B28 ①, T-049)

문화체육관광부 '전국 골프장 현황'을 `golf_venues`(source='mcst')에 넣는다. **CSV 원본은 저장소에 넣지 않는다.**

| 항목 | 값 |
|---|---|
| 데이터 | [문화체육관광부_전국 골프장 현황 (data.go.kr 15118920)](https://www.data.go.kr/data/15118920/fileData.do) |
| 이용허락 | 이용허락범위 제한 없음 |
| 기준일 | 2024-12-31 (포털 수정일 2026-10-06, 데이터 버전 8) |
| 내려받기 | 위 페이지 [다운로드] → zip. 안의 `문화체육관광부_전국 골프장 현황_20241231_정비.csv`(UTF-8) |
| 건수 | CSV 본문 **541줄** → 빈 이름 건너뜀 + 회원제·대중제 등으로 나뉜 같은 골프장 합침 → **500곳**. 실행 시 stderr에 `CSV N줄 → 빈 이름 A줄 건너뜀, 같은 골프장 합침 B줄 → C곳`을 찍어요. |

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

## 운영팀 작업: 제안 승인·확인·코스 미리 입력 (FR-B29, T-049a)

관리 화면은 P1이에요. 1차는 `review.ts`(service role)로 해요. 키 값은 셸 기록·로그에 남기지 않아요.

```bash
export SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=…
node scripts/golf-venues/review.ts list                     # 확인 기다리는 제안, 확인 전 골프장·코스
node scripts/golf-venues/review.ts approve <제안 id>         # 반영 + 그 골프장·코스 '확인됨'
node scripts/golf-venues/review.ts reject <제안 id>
node scripts/golf-venues/review.ts verify <골프장 id>        # 클럽이 직접 추가·등록한 골프장과 코스를 '확인됨'으로
node scripts/golf-venues/review.ts courses <골프장 id> '레이크:9:36,밸리:9:36,마운틴:9'   # 코스 미리 입력(파 생략 시 36/72)
node scripts/golf-venues/review.ts courses <골프장 id> '…' --sql > /tmp/courses.sql      # 키 없이 SQL 편집기·MCP execute_sql
```

- 승인은 DB 함수 `review_golf_suggestion(id, approve)`예요. 실행 권한은 service role에만 있어요. SQL 편집기에서는 `select public.review_golf_suggestion('<id>', true);`로도 돼요.
- `courses`는 그 골프장에 운영 중인 코스가 하나도 없을 때만 넣어요. 그래서 두 번 실행해도 같아요. 이미 있는 코스를 고칠 때는 제안을 승인하세요.
- 파일럿 전에 굿샷이 자주 가는 골프장의 코스를 `courses`로 미리 넣어요(FR-B29 ⑤). 골프장 id는 `list`나 Table Editor에서 찾아요.
- 클럽 쪽 제한: 코스 등록·골프장 추가·수정 제안을 합쳐 사람마다 하루(한국 날짜) 10건까지예요(`RATE_LIMITED`).

## 홀 파 마스터 시드 (CLU-177)

마이그레이션과 같은 시드를 다시 돌릴 때 써요. 골프장이 없으면 건너뛰어요.

| 골프장 | 코스 | confidence | verified |
|---|---|---|---|
| 세종레이캐슬 | 세종·레이·캐슬 (파+핸디) | cross_checked | true |
| 스프링힐스 | 전체 (파) | single_source | false |
| 아도니스 | 중 (파) / 동·서·대중 (이름만, hole_pars null) | single_source / null | false |

```bash
SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
  node scripts/golf-venues/seed-hole-master.ts
node scripts/golf-venues/seed-hole-master.ts --sql > /tmp/hole-master.sql
```

- 이름은 DB `golf_name_norm`과 같은 규칙으로 맞춰요. 없으면 stderr에 `skipped`만 남기고 끝나요.
- 테스트A/B 같은 다른 코스는 건드리지 않아요.
- `list`는 같은 `hole_pars` 제안을 묶어서 보여 줘요.
- 운영진 확인·첫 입력은 RPC `confirm_course_holes` → `review_golf_suggestion`이에요.
