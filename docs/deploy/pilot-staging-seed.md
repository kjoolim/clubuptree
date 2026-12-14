# 파일럿 시드 · 스테이징 (T-094)

근거: `docs/04_DATA_MODEL.md` §13, `docs/09_PILOT_PLAYBOOK.md` −2주, `docs/03_ARCHITECTURE.md` §10, `docs/07_BACKLOG.md` T-094.

**목적:** staging(`clubuptree-stg`)에 두 동호회 클럽·설정·로컬 규칙 초안·회칙 draft·Owner를 멱등으로 등록한다.  
**원칙:** 실 Owner 이메일·회칙 원문·연락처·명단은 git·PR·채팅에 넣지 않는다. 이름은 변수로만 적고 값은 `pilot.env`(로컬, gitignore)에만 둔다.

마이그레이션 슬롯을 쓰지 않는다. 시드 파일: `supabase/seed/pilot_clubs.sql`.

---

## 1. 산출물

| 경로 | 역할 |
|---|---|
| `supabase/seed/pilot_clubs.sql` | 멱등 시드 본체 + staging 가드 |
| `scripts/pilot-seed/config.example.json` | 클럽 뼈대(플레이스홀더) |
| `scripts/pilot-seed/pilot.env.example` | 주입 변수 **이름**만 |
| `scripts/pilot-seed/apply.sh` | 환경 가드 + 변수 치환 + 적용 |
| `scripts/pilot-seed/cleanup.sh` | slug 기준 롤백/정리 |
| `scripts/pilot-seed/check-idempotent.sh` | CI 문법·가드·멱등 |
| `supabase/tests/t094_pilot_clubs.test.sql` | pgTAP 가드·멱등 |

기본 slug(멱등 키):

- 골프: `pilot-wishcity-goodshot` → 클럽명 `위시티 자이 굿샷`
- 족구: `pilot-wishcity-jokgu` → 클럽명 `위시티 족구 동호회`

---

## 2. 스테이징 프로젝트 구성 체크리스트

사람 작업(값 금지, 이름만). 상세 선행은 `docs/09_PILOT_PLAYBOOK.md` §3·§11 · `docs/07_BACKLOG.md` §0.

- [ ] Supabase 프로젝트 **`clubuptree-stg`** 생성·조직 소속 (`docs/03_ARCHITECTURE.md` §10)
- [ ] staging에 마이그레이션 `db push` 완료(운영 DB 직접 수정 금지)
- [ ] Auth Site URL · Redirect URLs에 staging 웹앱 origin 등록
- [ ] Edge secrets 이름만 확인: `KAKAO_*`, `VAPID_PRIVATE_KEY`, R2 관련 등(값은 콘솔에만)
- [ ] 챔피언 2명(족구·굿샷) 섭외·동의, staging 웹앱에서 **한 번씩 로그인** → `auth.users`에 Owner 후보 생성
- [ ] (선택) R2 `media-stg` 버킷·자격증명 등록 — 사진 FLOW는 T-095 전

---

## 3. 사용자 입력 항목 (시드에 넣지 말고 `pilot.env` / 로컬 config만)

| 변수·필드 이름 | 설명 | 누가 |
|---|---|---|
| `SUPABASE_PROJECT_REF` | staging 프로젝트 ref (`clubuptree-stg`) | 제품 책임자 |
| `DATABASE_URL` | staging DB URL | 제품 책임자(시크릿 저장소) |
| `PILOT_OWNER_EMAIL_GOLF` | 굿샷 챔피언 로그인 이메일 | 챔피언 계정 |
| `PILOT_OWNER_EMAIL_JOKGU` | 족구 챔피언 로그인 이메일 | 챔피언 계정 |
| `PILOT_BYLAW_TEXT_GOLF` (선택) | 굿샷 회칙 원문 치환 | 운영진 제공 → 책임자 주입 |
| `PILOT_BYLAW_TEXT_JOKGU` (선택) | 족구 회칙 원문 치환 | 운영진 제공 → 책임자 주입 |
| config `settings.*` | 가입·실명·초대·편짜기·세트 규칙 확정값 | −2주 미팅 |
| config `local_rules[].body/value` | 로컬 규칙 확정 문구·값 | −2주 미팅 |
| config `operation_mode` | 굿샷 명부(`roster`) vs 초대(`invite`) | −2주 미팅 |
| 명단·연락처·출생연도·성별 | **시드 밖** — 앱 명부/초대 또는 별도 운영 절차 | 챔피언 |

가상 회원 대량 시드는 이 티켓 범위에 넣지 않는다(개인정보·실명 혼선 방지). 화면 데모는 `supabase/seed/demo.sql`(로컬 전용).

---

## 4. 시드 적용 순서

1. 챔피언이 staging 웹앱에 로그인(계정 존재 확인).
2. 로컬에서만:
   ```bash
   cp scripts/pilot-seed/pilot.env.example scripts/pilot-seed/pilot.env
   cp scripts/pilot-seed/config.example.json scripts/pilot-seed/config.json
   # pilot.env·config.json에 확정값 입력 (git 상태 깨끗한지 확인 — 커밋 금지)
   ```
3. 적용:
   ```bash
   bash scripts/pilot-seed/apply.sh
   ```
   - `SUPABASE_PROJECT_REF`에 `prd`/`prod`가 있으면 **즉시 거절**
   - staging이 아니면 거절(로컬 Docker 시험만 `ALLOW_LOCAL_PILOT_SEED=1`)
   - SQL 세션 `app.pilot_seed_allow=staging` 없으면 시드 본문이 **거절**
4. 앱에서 확인: 클럽 2개, Owner, 설정, 로컬 규칙, 회칙 draft.
5. 회칙·로컬 규칙 실문은 챔피언이 앱에서 최종 수정·활성화(시드는 draft/초안만).
6. `pilot.env` / `config.json`은 디스크·시크릿 저장소에만 유지, 워크트리에서 삭제해도 됨.

재실행해도 slug 기준으로 안전(멱등). Owner 이메일을 바꾸면 해당 계정이 이미 로그인돼 있어야 하며, 기존 Owner는 admin으로 내려간다.

---

## 5. 롤백 · 정리

```bash
# staging 또는 로컬만. production 거절.
bash scripts/pilot-seed/cleanup.sh
```

- `public_slug`가 `pilot-wishcity-goodshot` / `pilot-wishcity-jokgu`인 클럽을 `delete`(하위 cascade).
- 실사용 데이터가 쌓인 뒤에는 백업 없이 실행하지 말 것.
- 다른 slug를 썼다면 `PILOT_CLEANUP_SLUGS=a,b`로 지정.

---

## 6. 검증

| 검증 | 명령 |
|---|---|
| pgTAP 가드 계약 | `supabase test db` (파일 `t094_pilot_clubs.test.sql` — allow/config 거절 메시지) |
| CI 스크립트(적용·멱등) | `bash scripts/pilot-seed/check-idempotent.sh` (`supabase start` 후, 시드 파일 직접 적용) |
| 수동 | apply 2회 → 클럽·규칙·draft 수 불변, Owner 역할 확인 |

---

## 7. 운영 주의

- **production(`clubuptree-prd`)에 적용 금지** — 셸 가드 + SQL 가드 이중.
- 시드·PR·이슈·슬랙에 이메일·회칙 원문·전화·명단을 붙이지 말 것.
- `supabase/config.jsonc`의 기본 `seed.sql`에는 파일럿 시드를 **넣지 않음**(로컬 reset마다 staging 클럽이 생기지 않게).
- 파일럿 일정·KPI는 `docs/09_PILOT_PLAYBOOK.md`를 따른다.
