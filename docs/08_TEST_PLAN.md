# 08. 테스트 계획 (Codex용)

- 기준: `01_PRD.md` v0.4, `02_IA_USER_FLOWS.md`, `04_DATA_MODEL.md`, `05_API.md`, `07_BACKLOG.md`
- 담당: **Codex** = 테스트 작성·보강·실행·리포트, **Cursor** = 기능 구현과 기본 테스트. PR마다 Codex가 이 문서 기준으로 검증한다.
- 테스트 ID: `TC-<영역>-<번호>` (예: `TC-CORE-ELO-01`). 테스트 코드의 `describe`/`it` 이름 앞에 붙여 추적한다.

---

## 1. 테스트 피라미드와 도구

| 층 | 비중 | 도구 | 위치 | 실행 시점 |
|---|---|---|---|---|
| 도메인 로직 단위 | 가장 많음 | Vitest | `packages/core/**/*.test.ts` | 모든 PR |
| DB 보안·함수 | 많음 | pgTAP | `supabase/tests/*.sql` | 모든 PR (CI에서 `supabase start`) |
| 서버 함수 | 중간 | Deno test + 가짜 Provider | `supabase/functions/<fn>/*.test.ts` | 모든 PR |
| 앱 컴포넌트·훅 | 중간 | Jest + React Native Testing Library | `apps/mobile/**/__tests__` | 모든 PR |
| 웹 | 적음 | Vitest + Playwright(스모크) | `apps/web/**` | 모든 PR (스모크는 main) |
| E2E (1차 웹앱) | 적음, 핵심만 | Playwright (iPhone·Android 기기 에뮬레이션) | `apps/mobile/e2e-web/*.spec.ts` | main 머지, 배포 전 |
| E2E (2차 네이티브) | 적음 | Maestro | `apps/mobile/e2e/*.yaml` | 네이티브 출시 전 |
| 수동 인수 테스트 | 파일럿 | 체크리스트(이 문서 8장) | – | 파일럿 배포 전·중 |

### 1.1 CI 통과 기준 (PR 머지 조건)
- lint·typecheck 오류 0
- 전체 단위·pgTAP·Deno·Jest 통과
- `packages/core` 분기 커버리지 ≥ 90%, 전체 앱 라인 커버리지는 측정만(기준 없음)
- 다국어 누락 키 0 (ko·en)
- 새 테이블이 있으면 해당 pgTAP 파일 존재 (스크립트로 검사)

### 1.2 공통 원칙
- 시간·난수·UUID는 주입한다. 테스트에서 `now = 2026-12-12T06:00:00Z`(토 15:00 KST) 같은 고정값 사용
- 외부 서비스(R2, Expo Push, RevenueCat, Kakao)는 가짜 구현. 실제 호출은 staging 스모크에서만
- 테스트 이름은 행동을 문장으로: `TC-DB-RLS-01 다른 클럽 회원은 일정을 볼 수 없다`
- 버그를 고칠 때는 재현 테스트를 먼저 추가한다

---

## 2. 테스트 데이터 (fixtures)

`supabase/tests/_fixtures.sql`과 `packages/core/test/fixtures.ts`에 같은 인물을 정의해 모든 층에서 재사용한다.

| 키 | 역할 | 클럽 | 비고 |
|---|---|---|---|
| `owner_j` | Owner | 족구클럽 J | |
| `admin_j` | Admin | J | |
| `fac_j` | Member + 상시 진행자 | J | |
| `mem_j1`~`mem_j10` | Member | J | 실력 점수 1350~1700 |
| `prov_j` | Member, 배치 중(경기 3회) | J | |
| `left_j` | 탈퇴(status=left) | J | 재가입 테스트 |
| `banned_j` | 강퇴 + 재가입 차단 | J | |
| `owner_g` | Owner | 골프클럽 G | |
| `mem_g1`~`mem_g5` | Member | G | 라운드 기록 보유 |
| `outsider` | 어느 클럽에도 없음 | – | RLS 차단 확인용 |
| `multi` | J와 G 모두 Member | J, G | 클럽 전환 |

클럽 설정 기본값: J = 족구 4인제·15점·3세트 2선승·듀스 17, 자동가입, 초대 운영진만, 편짜기 운영진만 / G = 골프, 승인제, 실명 필수

---

## 3. 도메인 로직 단위 테스트 (packages/core)

### 3.1 족구 Elo — `rating/elo.ts` (T-030)
| ID | 입력 | 기대 |
|---|---|---|
| TC-CORE-ELO-01 | A 평균 1500 vs B 1500, A 승, K=24, 가중 없음 | A 선수 +12.0, B 선수 −12.0 |
| TC-CORE-ELO-02 | 1600 vs 1400, A 승, K=24 | A +5.8 |
| TC-CORE-ELO-03 | 1400 vs 1600, A 승, K=24 | A +18.2 |
| TC-CORE-ELO-04 | 1500 vs 1500, A 승, A 선수 경기 수 9(배치) | K=40 → +20.0 |
| TC-CORE-ELO-05 | 같은 팀에 배치 선수(K40)와 일반 선수(K24), 패배, 1500 vs 1500 | 배치 −20.0, 일반 −12.0 (선수별 K) |
| TC-CORE-ELO-06 | 1500 vs 1500, 세트 15:12·13:15·15:9, 가중 옵션 ON (15점·2선승) | 가중 0.6167 → 승팀 +7.4, 패팀 −7.4 |
| TC-CORE-ELO-07 | 세트 득실 합이 기준 이상(예: 15:0, 15:0) | 가중 상한 1.0 |
| TC-CORE-ELO-08 | 팀 인원 3인제·4인제 혼합 입력 | 평균으로 계산, 오류 없음 |
| TC-CORE-ELO-09 | 결과 반올림 | 소수 첫째 자리, 승팀 합 + 패팀 합의 대칭(같은 K일 때 합 0) |

### 3.2 골프 클럽 핸디캡 — `rating/handicap.ts` (T-040)
차이값 = 총타수 − 파. 배열은 시간순(오래된 것 먼저).

| ID | 차이값 | 기대 핸디캡 |
|---|---|---|
| TC-CORE-HCP-01 | [16, 20] (2라운드) | 배치 중(null) |
| TC-CORE-HCP-02 | [16, 20, 18] | 14.0 (최저 1개 − 2.0) |
| TC-CORE-HCP-03 | [16, 20, 18, 22, 15] | 15.0 |
| TC-CORE-HCP-04 | [16, 20, 18, 22, 15, 19] | 14.5 (최저 2개 평균 − 1.0) |
| TC-CORE-HCP-05 | [16, 20, 18, 22, 15, 19, 14, 21] | 14.5 (최저 2개 평균) |
| TC-CORE-HCP-06 | 10~29 (20라운드) | 13.5 (최저 8개 평균) |
| TC-CORE-HCP-07 | [5×5회] + 20~39 (25라운드) | 23.5 (최근 20개만 사용) |
| TC-CORE-HCP-08 | 9홀 2개: 44(파36) + 46(파36) | 18홀 1개, 차이값 18 |
| TC-CORE-HCP-09 | 9홀 1개만 | 합산 대기, 라운드 수에 포함 안 됨 |
| TC-CORE-HCP-10 | 스크린 5회 + 필드 3회 | 스크린·필드 각각 계산, 서로 섞이지 않음 |
| TC-CORE-HCP-11 | 멀리건 사용 라운드, `usesLocalRules=false` | 해당 라운드 제외 |
| TC-CORE-HCP-12 | course_rating·slope 있음 | (113/slope) × (gross − rating) 공식 사용 |
| TC-CORE-HCP-13 | 라운드 수 3·4·5·6·7·8·9·11·12·14·15·16·17·18·19·20 각 경계 | WHS 표의 개수·보정값 일치 (표 기반 파라미터 테스트) |

### 3.3 자동 편짜기 — `teams/balance.ts` (T-031)
| ID | 입력 | 기대 |
|---|---|---|
| TC-CORE-BAL-01 | 8명 1700·1650·…·1350(50 간격), 2팀, 시드 1 | 두 팀 합 6100으로 같음(평균 차이 0) |
| TC-CORE-BAL-02 | 같은 입력·같은 시드 2회 | 결과 완전히 동일 |
| TC-CORE-BAL-03 | 같은 입력·다른 시드 | 평균 차이는 같은 수준(±10 이내), 구성은 달라질 수 있음 |
| TC-CORE-BAL-04 | 고정 조건 same(A,B) | A·B 같은 팀, 위반 0 |
| TC-CORE-BAL-05 | 고정 조건 diff(A,B) + same(A,C) | A·C 같은 팀, B는 다른 팀 |
| TC-CORE-BAL-06 | 서로 모순되는 조건 same(A,B)+diff(A,B) | 오류 `CONSTRAINT_CONFLICT` |
| TC-CORE-BAL-07 | 최근 3경기 내내 같은 팀이던 쌍 4개 | 결과에서 반복 쌍 수 감소(가중치 w2 적용) |
| TC-CORE-BAL-08 | 배치 중 선수 포함 | 클럽 평균 점수로 간주 |
| TC-CORE-BAL-09 | 10명 → 3팀, 9명 → 2팀 | 인원 차이 최대 1명 |
| TC-CORE-BAL-10 | 골프 조편성 11명, 조당 최대 4 | 4·4·3 구성, 조별 핸디캡 합 차이 최소 |
| TC-CORE-BAL-11 | 40명 4팀 | 100ms 이내 (성능) |

### 3.4 XP·레벨·배지 — `gamification/` (T-050, T-051)
| ID | 상황 | 기대 |
|---|---|---|
| TC-CORE-XP-01 | 같은 일정에 참석 응답 2번(참석→불참→참석) | rsvp XP는 1번만(+5) |
| TC-CORE-XP-02 | 하루 경기 확정 6건 | 5건까지만 XP(+20×5) |
| TC-CORE-XP-03 | 확인해주기 6회 | 5회까지만 |
| TC-CORE-XP-04 | 레벨 경계 직전 + XP | 레벨업 이벤트 1회, 여러 레벨 동시 상승 시 최종 레벨 |
| TC-CORE-XP-05 | 4주 연속 출석(주 단위, 사용자 타임존 기준) | +100, 3주 + 결석 1주 → 지급 안 함 |
| TC-CORE-BDG-01 | 첫 경기 확정 | `first_match` 1회만 |
| TC-CORE-BDG-02 | 골프 라이프 베스트 갱신 | `life_best` + 피드 이벤트, 동점은 갱신 아님 |
| TC-CORE-BDG-03 | 10연승 후 패배 후 다시 10연승 | 배지는 1회, 피드는 2회 |

### 3.5 용량 — `media/quota.ts` (T-070)
| ID | 상황 | 기대 |
|---|---|---|
| TC-CORE-Q-01 | used 4.0GB, reserved 0.5GB, 요청 0.6GB, 한도 5GB | 거부 `QUOTA_EXCEEDED`, remaining 0.5GB |
| TC-CORE-Q-02 | 사용률 79.9% → 80.1% | 80% 알림 1회 |
| TC-CORE-Q-03 | 이미 80% 알림 후 85% | 추가 알림 없음, 95%에서 1회 |
| TC-CORE-Q-04 | 다운그레이드로 한도 < 사용량 | 업로드만 차단, 열람 허용 상태 |
| TC-CORE-Q-05 | Free 플랜 영상 61초 / 201MB | `FILE_TOO_LARGE` |
| TC-CORE-Q-06 | free + 용량 팩 | 한도 = 5GB + 팩 용량×수량 (20/50/100GB) |

### 3.6 규칙 검색·회칙 파서 — `rules/`, `bylaws/` (T-060, T-064)
| ID | 입력 | 기대 |
|---|---|---|
| TC-CORE-RS-01 | "오비" | 정규화 → "OB" |
| TC-CORE-RS-02 | "ㅇㅂ" | 초성 질의로 판별, "오비" 항목 매칭 |
| TC-CORE-RS-03 | "해저드" | "페널티 구역" |
| TC-CORE-RS-04 | "양파" | "더블파" |
| TC-CORE-RS-05 | 공백·대소문자 섞인 " ob " | "OB" |
| TC-CORE-BY-01 | "제1장 총칙\n제1조(목적) …\n제2조(명칭) …" | 장 1, 조 2, 제목 추출 |
| TC-CORE-BY-02 | "제 3 조 (회비)" 띄어쓰기 변형 | 번호 3, 제목 "회비" |
| TC-CORE-BY-03 | 조 번호가 빠지거나 중복 | 경고 목록 반환(저장은 사용자 확인 후) |
| TC-CORE-BY-04 | 조 단위 비교(v1 → v2) | 추가·삭제·변경 조를 정확히 구분 |

### 3.6-1 핸디 정책 — `handicap/policy.ts` (T-046)
기준값 18.4(클럽 핸디캡), 상·하한 0~36, 반올림 정수, 나이 기준 연말

| ID | 회원 조건 | 정책 규칙 | 기대 |
|---|---|---|---|
| TC-CORE-HP-01 | 만 55세 | 60세 이상 +2 | 18 (규칙 미적용) |
| TC-CORE-HP-02 | 만 63세 | 60세 이상 +2, 70세 이상 +4 | 20 |
| TC-CORE-HP-03 | 만 72세, sum | 60세 이상 +2, 70세 이상 +4 | 24 (18.4+2+4=24.4) |
| TC-CORE-HP-04 | 만 72세, best_one | 위와 같음 | 22 (18.4+4) |
| TC-CORE-HP-05 | 여성 63세, sum | 60세 이상 +2, 여성 +5 | 25 |
| TC-CORE-HP-06 | 태그 '신입', 63세 | 신입 고정 20, 60세 이상 +2 | 22 (고정값 위에 가산) |
| TC-CORE-HP-07 | 기준 34, 여성 +5 | 상한 36 | 36 |
| TC-CORE-HP-08 | 출생연도 없음 | 나이 규칙 | 미적용 + "나이 정보 없음" 경고 |
| TC-CORE-HP-09 | 대회일 기준 vs 연말 기준 | 생일 전 대회 | age_basis에 따라 나이 1살 차이 반영 |

### 3.6-2 시상 배정·중복 방지 — `awards/assign.ts` (T-047)
네트 순위: A 1위, B 2위, C 3위, D 4위 / 그로스 1위 A / 시상: 메달리스트(그로스 1위, 우선순위 10), 네트 1·2·3위(우선순위 20·21·22, 묶음 '순위상')

| ID | 중복 방지 설정 | 이력 | 기대 |
|---|---|---|---|
| TC-CORE-AW-01 | 없음 | – | 메달리스트 A, 네트1 A, 네트2 B, 네트3 C |
| TC-CORE-AW-02 | 대회 내 1인 1개 | – | 메달리스트 A, 네트1 B, 네트2 C, 네트3 D (A 건너뜀 사유 `max_per_event`) |
| TC-CORE-AW-03 | 네트1 6개월 재수상 금지 | B가 3개월 전 네트1 | 대회 내 1개와 함께: 네트1 C(B 건너뜀 `same_award_cooldown`), 네트2 B, 네트3 D |
| TC-CORE-AW-04 | 묶음 '순위상' 대회 내 1개 | – | 네트 1~3이 서로 다른 사람 |
| TC-CORE-AW-05 | 연 2회 상한 | A가 올해 2회 수상 | A는 모든 상에서 건너뜀, 다음 순위 승계 |
| TC-CORE-AW-06 | 후보 부족(참가 3명, 상 4개) | – | 남는 상은 "해당자 없음" |
| TC-CORE-AW-07 | 수동 상(롱기스트) 지정자가 중복 금지에 걸림 | – | 경고와 함께 운영진 선택 유지(수동 상은 자동 승계 안 함) |
| TC-CORE-AW-08 | 같은 입력 2회 | – | 같은 결과(결정적) |

### 3.6-3 골프 조편성 고정 조건 — `teams/balance.ts` (T-043)
| ID | 입력 | 기대 |
|---|---|---|
| TC-CORE-GRP-01 | 12명, 4인 3조, 함께(A,B) | A·B 같은 조, 조별 평균 핸디 차이 최소 |
| TC-CORE-GRP-02 | 분리(회장, 총무) + 조 고정(회장→1조) | 회장 1조, 총무 2·3조 |
| TC-CORE-GRP-03 | 함께(A,B,C,D,E) 조 인원 4 | `CONSTRAINT_CONFLICT`(인원 초과) |
| TC-CORE-GRP-04 | 함께(A,B) + 분리(A,B) | `CONSTRAINT_CONFLICT`, 충돌 조건 2개 반환 |
| TC-CORE-GRP-05 | 11명, 조 인원 4 | 4·4·3, 조장 지정자는 각 조 1명 |

### 3.8 배드민턴 매칭 — `badminton/matchmaking.ts` (T-131)
| ID | 입력 | 기대 |
|---|---|---|
| TC-CORE-BM-01 | solo 4명 같은 급수 | 1게임, 2:2 |
| TC-CORE-BM-02 | solo 8명, 게임 수 0·0·0·0·2·2·2·2 | 게임 수 0인 4명이 먼저 |
| TC-CORE-BM-03 | 급수 A·A·D·D, max_grade_gap 1 | 매칭 보류(대기), 사유 `grade_gap` |
| TC-CORE-BM-04 | 같은 날 이미 짝이었던 2명 | 다른 짝으로 우선 배치 |
| TC-CORE-BM-05 | pair 1팀 + solo 2명 | 짝 유지, 상대를 solo 2명으로 |
| TC-CORE-BM-06 | four 1건 | 매칭 없이 그대로 순서 진입 |
| TC-CORE-BM-07 | game_type xd, 남 2·여 2 | 각 팀 남1·여1 |
| TC-CORE-BM-08 | max_consecutive 2, 방금 2연속 | 이번 매칭에서 제외 |
| TC-CORE-BM-09 | 분리 조건(A,B) | 같은 팀·상대 모두 아님(설정에 따라 상대 허용) |
| TC-CORE-BM-10 | 같은 입력·시드 | 같은 결과 |
| TC-CORE-BM-11 | solo 3명 | 게임 없음(대기) |
| TC-CORE-BM-12 | 팀 실력 합 차이 | 후보 중 차이 최소 조합 |

### 3.9 반복 일정 — `events/recurrence.ts` (T-020c)
- 테스트 벡터 파일 `packages/core/src/events/recurrence.vectors.json`을 pgTAP도 읽어 같은 결과인지 확인한다(TC-DB-SER-01~03).
| ID | 입력 | 기대 |
|---|---|---|
| TC-CORE-RR-01 | 2027-01-17 07:30, 매월 셋째 일요일, 6개 | 1/17, 2/21, 3/21, 4/18, 5/16, 6/20 |
| TC-CORE-RR-02 | 매월 마지막 토요일 | 달마다 마지막 토요일 |
| TC-CORE-RR-03 | 1/31 시작, 매월 31일 | 1/31, 3/31, 5/31 … (없는 달 건너뜀) |
| TC-CORE-RR-04 | 매월 말일(-1) | 1/31, 2/28, 3/31 … (윤년이면 2/29) |
| TC-CORE-RR-05 | 격주 토요일 | 14일 간격 |
| TC-CORE-RR-06 | 매주 화·목, 시작이 수요일 | 첫 회는 다음 목요일 |
| TC-CORE-RR-07 | until_date와 max_count 둘 다 | 먼저 닿는 쪽에서 끝 |
| TC-CORE-RR-08 | 지원 밖 규칙 | 오류 코드 반환(throw 없이 결과 타입) |

### 3.7 종목 규칙 모듈 — `sports/jokgu`, `sports/golf`
| ID | 입력 | 기대 |
|---|---|---|
| TC-CORE-JK-01 | 세트 15:12 | 유효 |
| TC-CORE-JK-02 | 세트 15:14 (듀스 ON, 2점 차 필요) | 무효 `VALIDATION_FAILED` |
| TC-CORE-JK-03 | 세트 17:16 (듀스 상한 17) | 유효(상한 도달 시 1점 차 허용) |
| TC-CORE-JK-04 | 세트 18:16 (상한 17) | 무효 |
| TC-CORE-JK-05 | 2:0으로 끝났는데 3세트 입력 | 무효 |
| TC-CORE-JK-06 | 4인제 클럽에 팀당 3명 | 무효(3인제 옵션 OFF) |
| TC-CORE-GF-01 | 18홀 총타수 17 / 201 | 무효 |
| TC-CORE-GF-02 | 홀별 합 ≠ 총타수 | 무효 |
| TC-CORE-GF-03 | 동반자 4명(본인 포함 5) | 무효 |

---

## 4. DB 보안·함수 테스트 (pgTAP)

### 4.1 RLS 패턴 매트릭스 (04_DATA_MODEL 12장)
| ID | 패턴 | 검증 |
|---|---|---|
| TC-DB-RLS-01 | P1 | `outsider`는 J의 clubs·events·matches·player_ratings·albums를 0행 조회 |
| TC-DB-RLS-02 | P1 | `multi`는 J·G 모두 조회, `mem_g1`은 J 조회 불가 |
| TC-DB-RLS-03 | P2 | `mem_j1`의 events·notices·local_rules·bylaw_versions·home_layouts·club_settings 쓰기 거부, `admin_j`는 허용 |
| TC-DB-RLS-04 | P3 | `mem_j1`이 `mem_j2`의 event_rsvps·match_confirmations·bylaw_ballots 쓰기 거부 |
| TC-DB-RLS-05 | P5 | 참가하지 않은 경기 insert 거부(회원), 운영진은 허용 / `confirmed` 경기 update 거부 |
| TC-DB-RLS-06 | P6 | player_ratings·rating_events·xp_events·storage_usage·club_subscriptions·audit_logs 클라이언트 insert/update/delete 전부 거부 |
| TC-DB-RLS-07 | P7 | `mem_j1`은 타인 dues_payments·no_shows·media_reports 조회 불가, 본인 것은 조회 |
| TC-DB-RLS-08 | P8 | 로그인 사용자 rule_articles·badges·plans 조회 가능, 쓰기 거부 |
| TC-DB-RLS-09 | P9 | 같은 클럽 회원이 `removed_reason` 조회 불가, 운영진은 가능 / 본인 display_name 수정 가능 |
| TC-DB-RLS-10 | 탈퇴자 | `left_j`는 J 데이터 조회 불가 |

### 4.2 편짜기 권한 매트릭스 (FR-B27, `can_make_teams`)
| 정책 \ 사용자 | admin_j | fac_j(상시) | 일정별 진행자 mem_j1 | mem_j2 | outsider |
|---|---|---|---|---|---|
| admins_only | ✅ | ❌ | ❌ | ❌ | ❌ |
| admins_and_facilitators | ✅ | ✅ | ✅ (그 일정만) | ❌ | ❌ |
| all_members | ✅ | ✅ | ✅ | ✅ | ❌ |
- TC-DB-TEAM-01~15: 위 15칸 각각 `save_team_sheet` 성공/`FORBIDDEN`
- TC-DB-TEAM-16: 일정별 진행자가 다른 일정의 편짜기 시도 → 거부
- TC-DB-TEAM-17: `expected_version` 불일치 → `CONFLICT_VERSION`

### 4.2-1 이메일로 한 계정 (T-010d, FR-A34)
| ID | 상황 | 기대 |
|---|---|---|
| TC-AUTH-01 | 이메일 OTP로 가입한 a@x.com, 이후 같은 이메일 Google 로그인 | 같은 계정(identity 2개), 새 계정 생기지 않음 |
| TC-AUTH-02 | 카카오(이메일 인증됨, a@x.com)로 로그인, a@x.com 계정 이미 있음 | 같은 계정. 자동 연결이 안 되면 SCR-012b로 가고, 기존 수단 로그인 후 연결, 빈 새 계정 삭제 |
| TC-AUTH-03 | 카카오 이메일 미인증 | 자동 연결 안 함, 로그인·앱 사용은 그대로, 내 정보에 '이메일 미확인' (1차) |
| TC-AUTH-04 | 이메일 없는 기존 카카오 계정 로그인 | 카카오 추가 동의로 이메일 채워짐, 앱 접근은 막지 않음 (1차) |
| TC-AUTH-05 | 카카오 인증 이메일이 이미 다른 계정(이메일 OTP)에서 쓰임, 자동 연결 안 됨 | SCR-012b, 그 계정의 id·닉네임은 노출 안 함 |
| TC-AUTH-06 | account-cleanup: 새 계정에 클럽 가입 기록 있음 | 409 ACCOUNT_NOT_EMPTY, 삭제 안 함 |
| TC-AUTH-07 | 로그인 수단 1개만 남았을 때 해제 | 앱 버튼 비활성 + 서버 거부 |
| TC-AUTH-08 | 대문자 A@X.com과 a@x.com | 같은 이메일로 취급 |
| TC-AUTH-09 | 운영진이 회원 목록·회원 상세 조회 | 이메일 없음 |
| TC-AUTH-10 | EXPO_PUBLIC_AUTH_PROVIDERS=kakao,email | Google 버튼 안 보임 |

### 4.2-2 골프장·코스 (T-049, T-049a, FR-B28·B29)
| ID | 상황 | 기대 |
|---|---|---|
| TC-GV-01 | '레이크' 검색 | 이름에 레이크가 든 골프장, 폐업 제외, 클럽 지역 가까운 순 |
| TC-GV-02 | '솔빛 레이크 CC' / '솔빛레이크컨트리클럽' | 같은 골프장(공백·접미어 무시) |
| TC-GV-03 | 코스 없는 골프장에 add_golf_courses | 등록, verified=false |
| TC-GV-04 | 코스 있는 골프장에 add_golf_courses | VALIDATION_FAILED → 수정 제안으로 안내 |
| TC-GV-05 | 회원이 golf_venue_courses insert/update 직접 | 거부(grant 없음) |
| TC-GV-06 | 하루 11번째 제안 | RATE_LIMITED |
| TC-GV-07 | 라운드 입력에서 레이크/밸리 선택 | course_name '…· 레이크/밸리', holes 18, par 72 저장 |
| TC-GV-08 | 코스 이름이 나중에 바뀜 | 지난 라운드의 course_name 그대로 |
| TC-GV-09 | 장소에 골프장 연결 | course_labels가 코스 이름으로, 조편성 티오프 라벨이 OUT/IN 대신 코스 이름 |
| TC-GV-10 | 가져오기 스크립트 두 번 실행 | 중복 0, 바뀐 홀 수만 갱신 |

### 4.3 초대·가입·탈퇴 (FR-A02, A13~A15)
| ID | 상황 | 기대 |
|---|---|---|
| TC-DB-INV-01 | invite_policy=admins_only, 회원이 `create_invite` | `FORBIDDEN` |
| TC-DB-INV-02 | invite_policy=all_members, 회원이 생성 | 성공, created_by 기록 |
| TC-DB-INV-03 | 만료·폐기·사용 한도 초과 코드로 `accept_invite` | `INVITE_INVALID` |
| TC-DB-INV-04 | 자동가입 클럽 | status=active, used_count+1 |
| TC-DB-INV-05 | 승인제 클럽 | status=pending, 운영진 알림 1건 |
| TC-DB-INV-06 | 실명 필수 클럽에 display_name 없이 가입 | `VALIDATION_FAILED` |
| TC-DB-INV-07 | 회칙 동의 필수, version_id 없이 가입 | `VALIDATION_FAILED` / 동의 기록 생성 확인 |
| TC-DB-INV-08 | `left_j` 재가입 | 같은 행 active 복원, xp·level 유지, `restored=true` |
| TC-DB-INV-09 | `banned_j` 재가입 | `REJOIN_BLOCKED`, 차단 해제 후 성공 |
| TC-DB-INV-10 | Owner `leave_club` | `OWNER_MUST_TRANSFER` / 넘긴 뒤 성공, 기존 Owner는 admin |
| TC-DB-INV-11 | admin이 Owner 강퇴 | `FORBIDDEN` |
| TC-DB-INV-12 | 강퇴 | audit_logs 1건, 본인 알림 문구에 사유 미포함 |
| TC-DB-INV-13 | 이미 회원인 사람이 다시 초대 수락 | 상태 변화 없음, 오류 없음(멱등) |

### 4.4 일정·참석·출석 (FR-A04~A11)
| ID | 상황 | 기대 |
|---|---|---|
| TC-DB-EV-01 | 정원 16, 16명 참석 후 17번째 | waitlist 1번 |
| TC-DB-EV-02 | 참석자 1명 불참 전환 | 대기 1번 자동 승격 + 승격 알림 |
| TC-DB-EV-03 | 마감 후 응답 | 거부(운영진은 허용) |
| TC-DB-EV-04 | RRULE 매주 토요일 | 12주 인스턴스, KST 기준 같은 시각(UTC 저장) |
| TC-DB-EV-05 | `confirm_attendance` | 응답 참석·실제 불참 → no_shows 생성, 출석 XP |
| TC-DB-EV-06 | QR 토큰 만료(30초 경과) | 거부 |

### 4.4-1 장소·반복 일정 (T-020b~d, FR-A30~A32)
| ID | 상황 | 기대 |
|---|---|---|
| TC-DB-PL-01 | 기본 장소 2개 지정 시도 | 고유 인덱스 위반 → 이전 기본 해제 후 새 기본(RPC가 처리) |
| TC-DB-PL-02 | 21번째 장소 추가 | VALIDATION_FAILED |
| TC-DB-PL-03 | 장소 이름 수정 + apply_to_future | 미래·장소 안 바꾼 일정만 갱신, 지난 일정·`overridden`에 place 있는 일정 그대로 |
| TC-DB-PL-04 | 회원이 club_places insert | 거부 |
| TC-DB-SER-01 | 매월 셋째 일요일, 1년 | 12개 인스턴스(1월~12월), KST 같은 시각. '계속'이면 12개월치 |
| TC-DB-SER-02 | 매월 31일 | 31일 없는 달 건너뜀 / 말일(-1)은 매달 생성 |
| TC-DB-SER-03 | 매주 화·목, 10회 | 정확히 10개, 이후 extend_series가 더 만들지 않음 |
| TC-DB-SER-04 | extend_series 2번 실행 | 중복 0 (series_index 고유) |
| TC-DB-SER-05 | 2회차만 장소 변경(this) 후 following으로 시간 변경 | 2회차 장소 유지·시간도 유지(덮어쓰기 안 함), 나머지 시간 변경 |
| TC-DB-SER-06 | following으로 요일 변경 | 시리즈 분할(split_from), 응답 없는 이후 일정 삭제·재생성, 응답 있는 일정 취소 + 알림 |
| TC-DB-SER-07 | all 수정, 지난 일정과 출석 기록 있는 미래 일정 존재 | 둘 다 그대로, skipped_with_records 수 반환 |
| TC-DB-SER-08 | 이 일정만 취소 | cancelled_at, 응답 불가(EVENT_CANCELLED), 알림 1번 |
| TC-DB-SER-09 | 이후 일정 모두 취소 | 시리즈 ended_at, extend_series 대상 제외 |
| TC-DB-SER-10 | 시리즈 수정 알림 | 일정 5개가 바뀌어도 알림 1번(묶음 키) |
| TC-DB-SER-11 | 지원하지 않는 rrule(FREQ=DAILY) | VALIDATION_FAILED |
| TC-DB-SER-12 | 0054로 만든 기존 매주 반복 | 마이그레이션 후 event_series에 이어 붙고 series_index 1..n |
| TC-DB-SER-13 | update_series_plan: 2월 장소, 7·8월 취소, 출석 기록 있는 1월 시각 변경 | 2월·7월·8월 반영, 1월은 skipped_with_records, 알림 1번 |
| TC-DB-SER-14 | copy_series_next_year(carry_month_places) | 2028년 12개, 2월만 하늘숲CC, 쉬는 달은 가져오지 않음(새 해는 모두 생성), next_of 연결 |
| TC-DB-SER-15 | 회원이 update_series_plan | FORBIDDEN, get_series_plan은 허용 |

### 4.5 경기·레이팅 (FR-B01~B06, NFR-08)
| ID | 상황 | 기대 |
|---|---|---|
| TC-DB-MT-01 | 회원 입력 → 상대팀 1명 `confirm_match` | confirmed, rating_events 8행(4인제), player_ratings 갱신 |
| TC-DB-MT-02 | 같은 팀원이 확인 | 확정 안 됨(상대팀만 유효) |
| TC-DB-MT-03 | 운영진 입력 | 즉시 confirmed |
| TC-DB-MT-04 | 48시간 경과 `auto_confirm_matches()` | confirmed / auto_confirm_hours=0이면 유지 |
| TC-DB-MT-05 | 이의제기 → upheld / corrected / voided | 각각 상태·레이팅 반영 정확 |
| TC-DB-MT-06 | 같은 idempotency_key로 2회 제출 | 1건만 생성 |
| TC-DB-MT-07 | 확정 경기 수정 → `rebuild_ratings` | 전체를 처음부터 계산한 값과 일치 |
| TC-DB-MT-08 | 경기 순서를 바꿔 입력(played_at 과거) | 재계산 결과가 시간순 계산과 일치 |
| TC-DB-MT-09 | 탈퇴 회원 포함 경기 | 기록 유지, 랭킹 목록에서 제외, 상대 점수 불변 |
| TC-DB-MT-10 | DB 함수 결과 = core 함수 결과 | 같은 입력 100건 무작위 비교(속성 기반) |
| TC-DB-MT-11 | 골프 라운드 확정 | 해당 종류(스크린/필드) 핸디캡만 갱신 |

### 4.6 규칙·회칙·홈
| ID | 상황 | 기대 |
|---|---|---|
| TC-DB-RU-01 | `search_rules('오비')` | 로컬 결과가 공식보다 먼저, source 라벨 정확 |
| TC-DB-RU-02 | 로컬 규칙 수정 | version+1, history 1건, 알림 생성 |
| TC-DB-BY-01 | 회칙 활성 버전 2개 시도 | 고유 인덱스로 거부 |
| TC-DB-BY-02 | 투표 마감, 찬성 60%(기준 50%), 정족수 충족 | passed, 새 버전 active, 이전 superseded |
| TC-DB-BY-03 | 정족수 미달 | rejected |
| TC-DB-BY-04 | 1인 2표 | 두 번째 표는 덮어쓰기(마감 전) / 마감 후 거부 |
| TC-DB-HM-01 | 게시 레이아웃 2개 | 거부 / 되돌리기 시 직전 archived가 published |

### 4.6-0 명부·인수인계·찬조 (v0.7)
| ID | 상황 | 기대 |
|---|---|---|
| TC-DB-RS-01 | 명부 운영 클럽에 `accept_invite` | `INVITE_INVALID`(초대 꺼짐) |
| TC-DB-RS-02 | 회원이 member_private 타인 행 조회 | 0행, 본인 행은 조회 |
| TC-DB-RS-03 | `claim_roster_member` 후 | 출석·경기 참가·레이팅·핸디 스냅샷·수상·찬조·회비의 user_id가 실제 계정으로, 자리 계정 merged_into 기록 |
| TC-DB-RS-04 | user_id 열을 가진 모든 public 테이블 | `merge_member_references()` 목록에 포함 (스키마 검사) |
| TC-DB-RS-05 | 이미 같은 클럽 회원이 연결 링크 사용 | `ROSTER_CLAIM_INVALID` |
| TC-DB-RS-06 | 명부 회원 포함 경기를 회원이 입력 | 확정되지 않음, 운영진 확인 시 확정 |
| TC-DB-HO-01 | 진행 중 인수인계가 있는데 `start_handover` | `HANDOVER_OPEN` |
| TC-DB-HO-02 | 지정되지 않은 회원이 `accept_handover` | `FORBIDDEN` |
| TC-DB-HO-03 | 수락 | 새 회장 owner 1명, 새 운영진 admin, 이전 운영진 member, 임기 상태 전환, 감사 로그 |
| TC-DB-HO-04 | 수락 후 8일째 되돌리기 | 거부 |
| TC-DB-HO-06 | 인수 후 이전 회장이 지난 인계 메모·회비 장부 전체 조회 | 0행 (본인 회비·회원 공개 기록은 조회) |
| TC-DB-HO-07 | 인수 후 새 회장이 2년 전 인계 메모·감사 로그 조회 | 조회됨 |
| TC-DB-HO-08 | 직책 '경기이사' 이름을 '경기위원장'으로 변경 후 보관 | 지난 임기 term_officers.title은 '경기이사' 그대로 |
| TC-DB-HO-09 | 회장 직책 보관 / 회장 직책 2개 생성 | `INVALID_STATE` / 고유 인덱스 위반 |
| TC-DB-HO-10 | 일반 회원이 임기 필터로 2025년 경기·시상 조회 | 조회됨, 회비·찬조 합계 필드 없음 |
| TC-DB-HO-05 | 인수인계 전후 | 경기·회비·찬조·시상·사진 행 수 변화 없음 |
| TC-DB-SP-01 | 회원이 `visibility='admins'` 찬조 조회 | 본인 찬조만 보임 |
| TC-DB-SP-02 | 현금 찬조 금액 없음 / 물품 품목 없음 | 제약 위반 |
| TC-DB-AW-01 | `confirm_awards` 같은 대회·같은 상·같은 사람 2회 | 고유 인덱스로 1건 |
| TC-DB-AW-02 | 회원이 award_grants 직접 insert | 거부 (RPC 전용) |
| TC-DB-HS-01 | 대회 핸디 고정 후 회원 출생연도 수정 | 그 대회 네트 순위 불변 |

### 4.6-2 배드민턴 게임판 (T-132)
| ID | 상황 | 기대 |
|---|---|---|
| TC-DB-BM-01 | 같은 코트에 두 게임 동시 배정 시도 | 고유 인덱스로 1건 |
| TC-DB-BM-02 | dispatch 동시 2회 | advisory lock, 중복 게임 없음 |
| TC-DB-BM-03 | 참여자가 체크인 중 점수 수정 | 허용, 이력 1건, 다른 3명 알림 |
| TC-DB-BM-04 | 참여자가 체크아웃 후 수정 | FORBIDDEN |
| TC-DB-BM-05 | 비참여 회원이 수정 | FORBIDDEN |
| TC-DB-BM-06 | 닫힘 후 운영진 수정 사유 없음 | VALIDATION_FAILED |
| TC-DB-BM-07 | 첫 점수 후 방식 변경, 상대 확인 없음 | 대기 상태(pending_format), 확정 안 됨 |
| TC-DB-BM-08 | display_token으로 조회 | 표시 이름·점수만, 닫힌 뒤 410 |
| TC-DB-BM-09 | 명부 회원 병합 후 | team1/team2/user_ids 배열의 자리 계정이 실제 계정으로 |

### 4.6-3 공개 클럽·가입 관리 (T-142~144)
| ID | 상황 | 기대 |
|---|---|---|
| TC-DB-JR-01 | 비공개 클럽을 search_clubs로 조회 | 결과 없음 |
| TC-DB-JR-02 | club_directory에서 회원 이름·사진 열 | 존재하지 않음 |
| TC-DB-JR-03 | 같은 클럽에 대기 중 신청이 있는데 또 신청 | 고유 인덱스로 거부 |
| TC-DB-JR-04 | 하루 6번째 신청 | RATE_LIMITED |
| TC-DB-JR-05 | 거절 후 29일째 재신청 | 거부, 31일째 허용 |
| TC-DB-JR-06 | 다른 클럽 운영진이 join_requests 조회 | 0행 |
| TC-DB-JR-07 | approve | club_members active 생성, 신청자 알림 |
| TC-DB-JR-08 | trial accept | 해당 일정 게스트 RSVP 생성 |
| TC-DB-JR-09 | 90일 지난 거절 요청 | pg_cron으로 삭제 |
| TC-DB-JR-10 | 정렬 | 같은 동 → 같은 구 → 인접 구 순 |

### 4.6-1 댓글 (FR-A19)
| ID | 상황 | 기대 |
|---|---|---|
| TC-DB-CM-01 | `outsider`가 J 일정 댓글 조회·작성 | 0행 / `FORBIDDEN` |
| TC-DB-CM-02 | 다른 클럽 대상 id로 `add_comment` | `FORBIDDEN` |
| TC-DB-CM-03 | 회원이 운영진 전용 앨범 사진에 댓글 | `FORBIDDEN` |
| TC-DB-CM-04 | 1분에 6번째 댓글 | `RATE_LIMITED` |
| TC-DB-CM-05 | 클럽 밖 사용자·탈퇴 회원 언급 | 언급 목록에서 제거, 알림 없음 |
| TC-DB-CM-06 | 운영진 숨김 | 회원 조회 시 본문 대신 자리표시, `hidden_reason` 비노출, 운영진은 원문 |
| TC-DB-CM-07 | 타인 댓글 수정·삭제 | 거부 (운영진 삭제는 허용) |
| TC-DB-CM-08 | 10분 안 같은 경기 댓글 3개 | `comment.onMine` 알림 1건(묶음) |
| TC-DB-CM-09 | 수정으로 언급 추가 | 새로 언급된 사람에게만 알림 |
| TC-DB-CM-10 | comments 직접 insert(클라이언트) | 거부 (RPC 전용) |
| TC-CORE-CM-01 | "@김민수(A동) 늦어요" 언급 추출 | 표시 이름 매칭, 괄호 포함 이름 처리 |

### 4.7 미디어·과금
| ID | 상황 | 기대 |
|---|---|---|
| TC-DB-MD-01 | 동시 업로드 요청 2건이 남은 용량을 함께 넘김 | 하나만 예약 성공(행 잠금) |
| TC-DB-MD-02 | 예약 만료 정리 | reserved_bytes 복구 |
| TC-DB-MD-03 | 같은 해시 재업로드 | `DUPLICATE_MEDIA` |
| TC-DB-MD-04 | 회원이 타인 미디어 삭제 | 거부, 운영진은 허용 |
| TC-DB-BL-01 | 같은 웹훅 이벤트 2회 | 1회만 처리 |
| TC-DB-BL-02 | BILLING_ISSUE → 7일 후 EXPIRATION | grace → expired, 한도 Free로 |

---

## 5. 서버 함수 테스트 (Deno)

각 함수는 **성공 1개 + 05_API 오류 코드별 1개 이상**.

| 함수 | 필수 케이스 |
|---|---|
| `media-upload-init` | 성공(URL·예약), UNAUTHENTICATED, FORBIDDEN(비회원), QUOTA_EXCEEDED, DAILY_LIMIT_EXCEEDED, DUPLICATE_MEDIA, FILE_TOO_LARGE, UNSUPPORTED_TYPE, 멱등키 재요청 시 같은 응답 |
| `media-upload-complete` | 성공(크기 확인), HEAD 크기 불일치 → 실제 크기로 기록, 매직 바이트 불일치(확장자 위조) → 거부·삭제, 80% 임계 통과 시 알림 1건 |
| `media-read-urls` | 회원 성공, 운영진 전용 앨범을 회원이 요청 → 해당 항목 제외, 100개 초과 → VALIDATION_FAILED |
| `media-delete` | 본인·운영진 성공, 사용량 즉시 차감 |
| `teams-balance` | 성공(시드 재현), 권한 정책별 FORBIDDEN, 모순 조건 |
| `push-dispatch` | 방해금지 시간 이연, 묶음(확인 요청 3건 → 1건), 비활성 키 미발송, 웹 푸시 410 구독 삭제, (2차) DeviceNotRegistered 토큰 삭제, 웹·네이티브 동시 구독 시 중복 발송 없음 |
| `billing-webhook` | 서명 불일치 401, 멱등, 각 이벤트 상태 전이, 한도 재계산 |
| `billing-status` | 결제자/비결제자 `can_pay`, 플래그 off 시 offerings 비움 |
| `guest-rsvp` | 성공, 만료 토큰, IP 호출 제한 |
| `share-card` | 비회원에게 최소 정보만(회원 이름 미포함) |

---

## 6. 앱 테스트 (Jest + RNTL)

| ID | 대상 | 검증 |
|---|---|---|
| TC-APP-UI-01 | `src/ui` 전 컴포넌트 | 역할·라벨로 찾기 가능, 비활성·선택 상태가 `accessibilityState`에 반영, 라이트·다크 렌더 |
| TC-APP-UI-02 | Button | 터치 영역 ≥ 48, loading 중 중복 탭 무시 |
| TC-APP-UI-03 | 상태 표시(MatchCard 등) | 색만이 아니라 아이콘·문구가 함께 렌더 |
| TC-APP-OB-01 | outbox | 오프라인 중 3건 → 온라인 시 순서대로 전송, 409 DUPLICATE는 성공 처리 |
| TC-APP-EV-01 | 일정 상세 | 참석 탭 → 낙관적 업데이트 → 실패 시 원복 + 오류 문구 |
| TC-APP-TM-01 | 편짜기 | 탭 배정으로 미배정 → 팀 이동, 평균·차이 재계산, 차이 50 이상 경고 표시 |
| TC-APP-TM-02 | 편짜기 충돌 | CONFLICT_VERSION 응답 → "다른 사람이 먼저 수정했어요" 안내 |
| TC-APP-JK-01 | 족구 입력 | 규칙 위반 세트 입력 시 저장 버튼 비활성 + 이유 문구 |
| TC-APP-GF-01 | 골프 입력 | 숫자 패드 입력·지움, 파 대비 표시(+16) |
| TC-APP-RL-01 | 규칙 검색 | "오비" 입력 → 동의어 안내 문구 표시 |
| TC-APP-MD-01 | 업로드 큐 | 30장 선택 → 동시 3개, 실패 1장만 재시도 버튼 |
| TC-APP-I18N-01 | 전 화면 | 영어 전환 시 하드코딩 한글 0 (스냅샷 대신 텍스트 검사) |
| TC-APP-ST-01 | 목록 화면 | 빈 상태·로딩·오류·오프라인 4가지 렌더 |

---

## 7. E2E (1차: Playwright 웹앱, 2차: Maestro 네이티브 — 같은 시나리오)

| ID | 흐름 | 시나리오 | 성공 기준 |
|---|---|---|---|
| TC-E2E-01 | FLOW-01 가입 | 브라우저 A(총무)가 클럽 생성 → 초대 링크 → 브라우저 B가 `<도메인>/i/{code}` → [바로 시작] → 이메일 OTP(테스트) 로그인 → 클럽 홈 | B 시작부터 홈까지 60초 이내, 탭 8회 이하 |
| TC-E2E-02 | FLOW-02 참석 | A가 일정 생성 → B 알림함(웹 푸시는 TC-WEB-05 수동) → 참석 | A 화면 참석 인원 실시간 +1 |
| TC-E2E-03 | FLOW-04 족구 | 출석 확정 → 자동 편짜기 → 경기 입력 → 상대 확인 → 랭킹 | 랭킹 점수 변화, 기록 탭 확인 요청 소멸 |
| TC-E2E-04 | FLOW-05 골프 | 스크린 라운드 입력 → 동반자 확인 → 핸디캡 | 3라운드 후 핸디캡 표시 |
| TC-E2E-05 | FLOW-10 업로드 | 사진 10장 업로드, 중간에 비행기 모드 on/off | 실패분 재시도로 10장 완료, 사용량 증가 |
| TC-E2E-06 | FLOW-14 탈퇴·재가입 | 탈퇴 → 새 링크로 재가입 | 레벨·점수 복원 |
| TC-E2E-07 | 오프라인 경기 입력 | 비행기 모드에서 족구 결과 저장 → 복귀 | 1건만 서버 생성 |
| TC-E2E-08 | 계정 삭제 | 앱에서 삭제 → 웹에서 로그인 시도 | 로그인 불가, 경기 기록은 "탈퇴한 회원" |
| TC-DB-DEL-01 | 계정 삭제 요청 | 회원 요청 | 즉시 닉네임 "탈퇴한 회원", 멤버십 left, 푸시 삭제, scheduled_at=+7d |
| TC-DB-DEL-02 | Owner 차단 | Owner(다른 회원 있음) 요청 | `OWNER_TRANSFER_REQUIRED`, blocked_clubs |
| TC-DB-DEL-03 | 유예 취소 | pending 중 cancel | 닉네임·멤버십 복원, status=none |
| TC-DB-DEL-04 | 워커 멱등 | finalize 두 번 + deleteUser | 경기·회비 합계 불변, completed 한 번 |
| TC-DB-DEL-05 | 내보내기 한도 | build_account_export 4회/일 | 4회째 `RATE_LIMITED` |
| TC-DB-DEL-06 | 혼자 클럽 | delete_solo_clubs 요청 → 취소 / 7일 뒤 finalize | 요청 직후 클럽 유지·멤버십 left, 취소 시 복원, finalize 시 클럽 삭제 |
| TC-E2E-09 | FLOW-16 안내 | 카톡 인앱 브라우저 User-Agent로 진입 → 외부 브라우저 안내 / iPhone Safari → 홈 화면 추가 안내 / Android Chrome → 설치 버튼 | 첫 참석 응답 직후 1회, [다음에] 후 30일 미노출 |
| TC-E2E-21 | FLOW-21 배드민턴 게임판 | 체크인 8명 → session-dispatch 자동 매칭 2게임 → 코트 인·점수·아웃 → 체크아웃 전 수정 허용 / 후 거부 / 닫힘 후 운영진 사유 수정 | `e2e-web/t138-flow21.spec.ts`, 캡처 FLOW-21-board·court (라이트) |

### 7.1 웹앱 전용 (1차)
| ID | 항목 | 기준 |
|---|---|---|
| TC-WEB-01 | 브라우저 매트릭스 | iPhone Safari(iOS 16.4+), Android Chrome, 카카오톡 인앱 브라우저(iOS·Android), PC Chrome에서 가입·참석 응답·경기 확인·사진 업로드 성공 |
| TC-WEB-02 | 카톡 인앱 브라우저 | 카카오 로그인·참석 응답·경기 확인이 외부 브라우저로 나가지 않고도 완료 |
| TC-WEB-03 | PWA 설치 | 매니페스트 검사 통과, 홈 화면 아이콘으로 열면 주소창 없는 화면(standalone) |
| TC-WEB-04 | 서비스 워커 업데이트 | 새 버전 배포 후 다음 실행에서 "새 버전이 있어요" 안내, 경기 입력 중에는 미노출 |
| TC-WEB-05 | 웹 푸시 (수동, 실기기) | Android Chrome 구독 → 확인 요청 알림 수신·탭 시 해당 경기 화면 / iPhone 홈 화면 추가 후 구독 → 수신 / 홈 화면 미추가 iPhone은 알림함에만 표시 |
| TC-WEB-06 | 오프라인 | 비행기 모드에서 앱 화면 열림, 경기 입력 저장 → 복귀 후 1건 전송 |
| TC-WEB-07 | 이미지 처리 | 웹 Canvas 압축 결과 긴 변 2048 이하, EXIF 위치정보 없음, HEIC 미지원 브라우저는 안내 문구 |
| TC-WEB-08 | 새로고침·뒤로가기 | 모든 화면 주소로 직접 접속·새로고침 시 같은 화면 복원(SPA 라우팅), 뒤로가기 동작 |

---

## 8. 비기능·수동 테스트

### 8.1 성능 (NFR-05)
| ID | 기준 |
|---|---|
| TC-NF-P-01 | 클럽 홈·일정 상세·랭킹 첫 로딩 2초 이내 (4G 시뮬레이션, 회원 100명·경기 1,000건 데이터) |
| TC-NF-P-02 | 랭킹 쿼리 p95 300ms 이내 (DB EXPLAIN에 순차 스캔 없음) |
| TC-NF-P-03 | 편짜기 40명 계산 100ms 이내 |

### 8.2 보안
| ID | 기준 |
|---|---|
| TC-NF-S-01 | 앱 번들·저장소에 service role 키·R2 키 없음 (CI 비밀값 스캐너) |
| TC-NF-S-02 | 서명 URL 만료 후 접근 거부(업로드 10분, 읽기 1시간) |
| TC-NF-S-03 | 업로드 이미지 EXIF 위치정보 제거 확인(표본 10장) |
| TC-NF-S-04 | 공개 웹 페이지·공유 카드에 회원 이름·기록 미노출 |

### 8.3 접근성·사용성 (UX-05, UX-09)
| ID | 기준 |
|---|---|
| TC-NF-A-01 | VoiceOver·TalkBack으로 FLOW-01·02·04 완료 가능 |
| TC-NF-A-02 | 시스템 글자 크기 최대(1.3배 이상)에서 핵심 10화면 잘림 없음 |
| TC-NF-A-03 | 다크 테마 핵심 10화면 대비 기준 통과 (파일럿: 라이트 고정이므로 시스템이 dark여도 `scheme===light`·라이트 배경 캡처로 대체, 06 §5) |
| TC-NF-A-04 | 50대 이상 회원 3명 관찰 테스트: 도움 없이 참석 응답·경기 확인 성공 |

### 8.4 파일럿 인수 체크리스트 (배포 전, 운영진과 함께)
**위시티 족구 동호회**
- [ ] 단톡방에 초대 카드 공유 → 회원 10명 이상 가입
- [ ] 토요일 정모 일정 생성 → 참석 응답 마감 알림 수신
- [ ] 현장에서 QR 또는 명단 출석
- [ ] 자동 편짜기 → 수동 조정 → 카톡 공유
- [ ] 3게임 기록 → 상대팀 확인 → 랭킹 반영
- [ ] 로컬 규칙(세트 점수·듀스) 등록 → 경기 입력에 반영
- [ ] 사진 앨범 업로드

**위시티 자이 굿샷**
- [ ] 승인제 + 실명 필수로 가입 → 운영진 승인
- [ ] 스크린 라운드 기록 → 동반자 확인
- [ ] 3라운드 이상 회원의 클럽 핸디캡 표시
- [ ] 월례회 조편성(자동·수동) → 일괄 입력 → 그로스/네트 순위 (P1)
- [ ] 회칙 붙여넣기 → 조 분리 → 회원 동의
- [ ] "오비"·"멀리건" 규칙 검색

---

## 9. 결함 관리

| 등급 | 정의 | 처리 |
|---|---|---|
| S1 치명 | 데이터 유출, 권한 우회, 데이터 손실, 앱 실행 불가 | 즉시 수정, 배포 중단 |
| S2 심각 | 핵심 흐름(가입·참석·경기 기록·확정) 실패, 점수 계산 오류 | 24시간 내 수정 |
| S3 보통 | 우회 가능한 기능 오류, 표시 오류 | 다음 스프린트 |
| S4 경미 | 문구·정렬·미세 디자인 | 백로그 |

- 버그 이슈에는 재현 단계, 기대/실제, 화면 ID, 기기·OS, 클럽 설정을 적는다
- S1·S2는 재현 테스트를 먼저 추가하고 고친다

---

## 10. Codex 작업 프롬프트 예시

**PR 검증**
```
PR feat/T-033-teams를 검증해 줘.
1. docs/08_TEST_PLAN.md에서 T-033과 관련된 TC(TC-CORE-BAL-*, TC-DB-TEAM-*, TC-APP-TM-*)를 찾아 구현 여부를 확인해.
2. 빠진 테스트를 추가하고 전체 테스트를 실행해.
3. 결과를 "통과/추가함/실패(원인)" 표로 PR 코멘트에 남겨. 실패는 고치지 말고 원인만 적어.
```

**회귀 실행 (주 1회 또는 배포 전)**
```
main 기준으로 전체 테스트와 Maestro E2E(TC-E2E-01~08)를 staging에서 실행하고,
실패 항목을 결함 등급(S1~S4)과 함께 이슈로 만들어 줘.
```
