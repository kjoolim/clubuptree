# 05. API 명세

- 기준: `03_ARCHITECTURE.md`, `04_DATA_MODEL.md`
- 호출 방식 3가지
  1. **직접 테이블 접근** (supabase-js + RLS): 단순 조회·본인 데이터 쓰기
  2. **RPC** (Postgres 함수, `supabase.rpc()`): 여러 테이블을 한 트랜잭션으로 바꾸는 작업
  3. **Edge Function** (`supabase.functions.invoke()`): 외부 서비스 연동(R2·푸시·결제), 무거운 계산
- 공통: 요청·응답 스키마는 `packages/core/schemas`의 zod로 정의하고 앱·서버가 공유한다

---

## 1. 공통 규약

### 1.1 인증
- 모든 RPC·Edge Function은 `Authorization: Bearer <supabase access token>` 필요 (예외: `guest-rsvp`, `billing-webhook`, `kakao-oidc`, `session-display`)
- Edge Function은 토큰으로 사용자 클라이언트를 만들고, 권한 판정은 DB 함수(`is_club_admin` 등)를 호출해 RLS와 같은 기준을 쓴다

### 1.2 멱등성
- 쓰기 요청은 `Idempotency-Key: <uuid>` 헤더(Edge Function) 또는 `p_idempotency_key` 인자(RPC)를 받는다
- 같은 키로 다시 오면 첫 응답을 그대로 돌려준다 (오프라인 아웃박스 재전송 대비)

### 1.3 오류 형식
```json
{ "error": { "code": "QUOTA_EXCEEDED", "message_key": "errors.storage.quotaExceeded", "details": { "remaining_bytes": 1048576 } } }
```
| code | HTTP | 의미 |
|---|---|---|
| `UNAUTHENTICATED` | 401 | 로그인 필요 |
| `FORBIDDEN` | 403 | 권한 없음 (역할·편짜기 정책) |
| `NOT_FOUND` | 404 | |
| `VALIDATION_FAILED` | 422 | zod 검증 실패 (`details.issues`) |
| `CONFLICT_VERSION` | 409 | 낙관적 잠금 충돌 (편짜기·홈 편집) |
| `DUPLICATE_MATCH` | 409 | 같은 경기 중복 입력 |
| `DUPLICATE_MEDIA` | 409 | 같은 파일(해시) 이미 존재 |
| `QUOTA_EXCEEDED` | 402 | 클럽 저장 공간 부족 |
| `DAILY_LIMIT_EXCEEDED` | 429 | 1인 일일 업로드 한도 초과 |
| `FILE_TOO_LARGE` / `UNSUPPORTED_TYPE` | 413 / 415 | 플랜 상한 초과 / 형식 불가 |
| `INVALID_STATE` | 409 | 상태 전이 불가 (예: 확정 경기 수정) |
| `RATE_LIMITED` | 429 | 호출 과다 |
| `INVITE_INVALID` | 410 | 만료·폐기·사용 한도 초과 초대 |
| `REJOIN_BLOCKED` | 403 | 재가입 차단된 회원 |
| `OWNER_MUST_TRANSFER` | 409 | Owner가 넘기지 않고 나가려 함 |
| `OWNER_TRANSFER_REQUIRED` | 409 | 계정 삭제 시 Owner 클럽이 남음 (`details.blocked_clubs`·`solo_clubs`) |
| `CONSTRAINT_CONFLICT` | 422 | 조편성 고정 조건끼리 모순 (`details.conflicts`) |
| `HANDOVER_OPEN` | 409 | 진행 중인 인수인계가 이미 있음 |
| `ROSTER_CLAIM_INVALID` | 410 | 만료·사용된 계정 연결 링크, 또는 이미 같은 클럽 회원 |
| `EMAIL_LINK_REQUIRED` | 409 | 카카오 미인증 이메일을 다른 계정이 쓰고 있음 → `/account-link` (`details.providers`·`email`, FR-A34) |
| `ACCOUNT_NOT_EMPTY` | 409 | 정리하려는 새 계정에 이미 데이터가 있음 (`account-cleanup`, FR-A34) |

- 앱은 `message_key`로 다국어 문구를 표시한다

---

## 2. RPC (Postgres 함수)

> 모두 `security definer` + 내부에서 권한 함수로 검사. 이름은 `snake_case`.

### 2.0 계정 (FR-A34 · FR-A00 ⑤ · NFR-04)
| 함수 | 인자 | 반환 | 설명 | FR |
|---|---|---|---|---|
| `account_status` | – | {email, email_verified, providers[], needs_email, conflict: {providers[]} \| null} | 로그인 직후 매번. `conflict`는 같은 인증된 이메일을 쓰는 다른 계정의 수단 이름만(그 계정 id·닉네임은 주지 않음) | A34 |
| Edge `account-cleanup` | – (세션 사용자) | {deleted: true} | '이미 가입된 이메일'에서 기존 수단으로 넘어가기 **직전**, 자동 연결 안 돼 방금 생긴 **빈 계정**만 삭제(service role, `account_cleanup_check`). 같은 이메일 계정이 없으면 403 `FORBIDDEN`, 클럽·기록·명부 연결이 있으면 409 `ACCOUNT_NOT_EMPTY`, 세션 없음 401 | A34 |
| Edge `kakao-oidc` `exchange` 응답 확장 | `link?: boolean` | {id_token, email_verified} | 카카오 사용자 정보로 이메일 인증·유효 여부 확인. 미인증인데 다른 계정 이메일이면 409 `EMAIL_LINK_REQUIRED`. `link: true`는 사용자 JWT 필수(내 계정에 연결) | A34 |
| `kakao_exchange_check` | p_sub, p_email, p_verified, p_caller | {conflict, providers?} | `kakao-oidc` 전용(service role). 카카오 인증 여부 저장 + 충돌 판정 | A34 |
| `account_cleanup_check` | p_user | 'ok' \| 'not_empty' \| 'no_conflict' | `account-cleanup` 전용(service role) | A34 |
| `request_account_deletion` | reason?, delete_solo_clubs? | {scheduled_at, blocked_clubs[]} | 회원. 즉시 표시 익명화·멤버십 left·푸시/알림/초대/명부 토큰 정리·세션 무효화. 7일 뒤 워커가 마무리. Owner 클럽이 남으면 409 `OWNER_TRANSFER_REQUIRED`(`details.blocked_clubs`·`solo_clubs`). 혼자뿐인 클럽은 `delete_solo_clubs=true`로 **7일 뒤 finalize 때** 삭제(유예 중 취소하면 클럽 유지) | A00⑤ |
| `cancel_account_deletion` | – | void | 유예 중 본인만. 스냅샷으로 닉네임·멤버십 복원 | A00⑤ |
| `get_account_deletion_status` | – | {status: none\|pending\|done, scheduled_at} | 로그인 직후·삭제 취소 화면 | A00⑤ |
| `build_account_export` | user? | jsonb | 회원 본인(또는 service role). 프로필·클럽·경기·세트·골프 스코어·출석·회비·시상 JSON. 사진 제외. 하루 3회 초과 시 `RATE_LIMITED` | A00⑤ |
| Edge `account-export` | – (세션) | {url, expires_at} 또는 {data} | `build_account_export` 후 스토리지 서명 URL(1시간). 버킷 없으면 JSON 인라인 | A00⑤ |
| Edge `account-delete-worker` | – (cron, Bearer 시크릿) | {processed, completed, failed} | 매일. `list_due_account_deletions` → `finalize_account_deletion` → `auth.admin.deleteUser` → `mark_account_deletion_completed`. 멱등, 실패 시 다음날 재시도 | A00⑤ |

### 2.0a 골프장·코스 (FR-B28·B29)
| 함수 | 인자 | 반환 | 설명 | FR |
|---|---|---|---|---|
| `search_golf_venues` | q, kind('field'\|'screen'), club_id?, mine_only bool, limit(≤30) | [{id, name, sido, sigungu, holes_total, ownership, verified, courses[{id,name,holes,par}], club_used}] | 회원. 이름 부분 일치(name_norm, trigram), 폐업 제외. club_id가 있으면 그 클럽 지역 가까운 순·'우리 클럽이 간 곳' 먼저 | B28 |
| `add_golf_courses` | venue_id, courses[{name,holes,par}] | course_ids | 운영진(어느 클럽이든). **그 골프장에 active 코스가 하나도 없을 때만**. 하루 10건 제한 | B29 |
| `add_golf_venue` | {name, kind, sido, sigungu, holes_total} | venue_id | 운영진. source='user', verified=false. 같은 이름·시군구가 있으면 409 `DUPLICATE` | B29 |
| `suggest_golf_course_change` | venue_id, kind, payload | suggestion_id | 회원. 하루 10건 제한. kind에 `hole_pars` 포함 | B29 |
| `review_golf_suggestion` | suggestion_id, approve bool | void | service role(운영팀)만. 승인 시 마스터 반영 + verified=true. `hole_pars` 승인 시 같은 값 클럽 override 정리 | B29 |
| `get_course_holes` | course_id, club_id? | {course_id, holes, par, hole_pars, hole_handicaps, source, verified, hole_source, hole_confidence} | 회원. `source=club_override`\|`master_verified`\|`master_unverified`(`single_source`·미확인=확인 전). hole_pars null 가능 | B10 |
| `upsert_club_course_override` | club_id, course_id, hole_pars, hole_handicaps? | override_id | 클럽 운영진만. `golf_hole_pars_ok`(원소 3~6). null 마스터에도 upsert 가능. 마스터와 다르면 `hole_pars` 제안 | B10·B29 |
| `confirm_course_holes` | club_id, course_id, hole_pars?, hole_handicaps? | suggestion_id | 클럽 운영진. 첫 라운드 확인·입력 → `hole_pars` 제안. 값은 인자 또는 마스터(둘 다 null이면 거부). 플랫폼 `review_golf_suggestion`으로 확정 | B10·B29 |
| `set_golf_round_courses` | match_id, venue_id, front_course_id, back_course_id? | match_id | 운영진 또는 입력자. 필드 라운드에 골프장·OUT/IN 코스 지정. 홀 수가 라운드와 같아야 함. `hole_pars` 스냅샷·이름·홀·파는 유지 | B10·B28 |

### 2.1 클럽·가입
| 함수 | 인자 | 반환 | 설명 | FR |
|---|---|---|---|---|
| `create_club` | name, sport, region, country, template, setup?{operation_mode, term_name, term_starts_on, titles[]} | club_id | 클럽 + 설정 + 기본 홈 레이아웃 + storage_usage(Free) + Owner 멤버십 + 기본 직책 + 첫 임기 생성. setup 생략 시 기본값 | A01, E03, A23 |
| `create_invite` | club_id, expires_at?, max_uses? | {code, url} | `can_invite(club)` 검사 (운영진, 또는 `invite_policy='all_members'`면 회원) | A02, A13 |
| `list_invites` | club_id | [{code, created_by, uses, max_uses, expires_at, revoked}] | 운영진은 전체, 회원은 본인 발급분 | A13 |
| `revoke_invite` | invite_id | void | 운영진 또는 발급자 | A02 |
| `preview_invite` | code | {club 공개 정보, member_count, requires_bylaw_consent, bylaw_summary} | 로그인 전 호출 가능(anon) | A02 |
| `accept_invite` | code, bylaw_version_id?, display_name? | {status: 'active'\|'pending', restored: bool} | 회칙 동의 필요 시 version_id, 실명 필수 클럽이면 display_name 필수. 만료·폐기 코드 → `INVITE_INVALID`, 재가입 차단 → `REJOIN_BLOCKED`. 예전 회원이면 기존 행을 되살려 기록·레벨 이어받기(`restored: true`) | A02, A14, A15, F06 |
| `approve_member` / `reject_member` | club_id, user_id | void | 운영진 | A02 |
| `list_pending_members` | club_id | [{user_id, name, display_name?, join_message?, requested_at}] | 운영진. 가입 대기(`pending`) 목록 | A02 |
| `set_member_role` | club_id, user_id, role | void | Owner만 admin 지정. 감사로그 | A03 |
| `set_display_name` | club_id, user_id, display_name | void | 본인 또는 운영진(타인 수정) | A14 |
| `leave_club` | club_id | void | Owner는 `OWNER_MUST_TRANSFER` 오류. 미납 회비는 응답에 안내만 | A15 |
| `remove_member` | club_id, user_id, reason, block_rejoin | void | 운영진. Owner 대상 불가. 감사로그, 본인에게 중립 알림 | A15 |
| `unblock_member` | club_id, user_id | void | 운영진 | A15 |
| `transfer_ownership` | club_id, to_user_id | void | Owner만. 기존 Owner는 admin이 됨 | A15 |
| `search_clubs` | query?, sport?, region?, country?, cursor? | [club_directory 행] | 공개 클럽만 (P2) | A16 |
| `request_join` | club_id, message | {status:'pending'} | 공개 클럽 가입 신청, 항상 승인제 (P2) | A16 |
| `update_club_settings` | club_id, patch(jsonb) | settings | 운영진. `team_making_policy` 포함. 배드민턴: `bm_formats`·`bm_grades`·`bm_rules` (FR-I01·I02) | B27, I01, I02 |
| `set_member_grade` | club_id, user_id, grade?, region_note? | void | 운영진. 클럽 `bm_grades` 중 하나. grade 비우면 삭제 | I02 |
| `set_facilitator` | club_id, user_id, on, event_id? | void | event_id 있으면 일정별, 없으면 상시 | B27 |

### 2.1-b 배드민턴 게임판 (FR-I03~I10, 04 §6-3)
| 함수 | 인자 | 반환 | 설명 | FR |
|---|---|---|---|---|
| `open_session` | payload{event_id, courts, default_format?, rules?, kiosk_enabled?} | session_id | 운영진. 일정당 open 1개. format/rules 생략 시 클럽 bm_* 스냅샷. display_token 발급 | I03 |
| `close_session` | session_id | void | 운영진. closed+locked, display_token null. finished 게임 `bm_doubles` Elo 일괄 | I03·I12 |
| `get_session_recap` | session_id | jsonb | 회원. 오늘 게임·승·실력 변동·자주 함께한 짝 | I12 |
| `get_bm_grade_leaderboard` | club_id, grade?, limit?, offset? | jsonb | 회원. 급수 필터 가능한 `bm_doubles` 랭킹 | I12 |
| `check_in` | session_id, user_id? | void | 본인 또는(운영진·키오스크) 대리. state=in | I04 |
| `check_out` | session_id, user_id? | void | 대기열 제거·`state_version`++. 앱이 이어서 `session-dispatch` 호출(실패해도 RPC 성공) | I04 |
| `set_resting` | session_id, resting bool | void | 본인. resting 시 대기열 제거·consecutive 0 | I04 |
| `enqueue` | session_id, mode, user_ids[], game_type? | queue_id | 허용 queue_modes만. 체크인(in)만. `state_version`++ 후 앱→`session-dispatch` | I05 |
| `leave_queue` | queue_id | void | 본인(포함)·운영진. 미매칭만 | I05 |
| `court_start` | game_id, format? | void | called→playing. 참여자(체크인)·운영진·키오스크 | I08 |
| `update_score` | game_id, scores, format? | void | 참여자(체크인 중) 또는 운영진. 첫 점수 후 format은 pending→상대 확인. 점수 변경 시 `bm.edited`(편집자 제외, 3분 묶음) | I09 |
| `confirm_format_change` | game_id | void | pending 요청자의 상대팀 1명(또는 운영진). 확정 시 `bm.edited` | I09 |
| `court_finish` | game_id, scores | void | playing→finished, 코트 비움, games/consecutive++, `state_version`++. 앱→`session-dispatch` | I08 |
| `clear_court` | game_id | void | called/playing→void. 운영진·키오스크·다음 순서. 앱→`session-dispatch` | I08 |
| `admin_block_court` / `admin_reorder` / `admin_swap_player` / `admin_revert` | … | void | 운영진 수동 | I10 |
| `edit_locked_game` | game_id, scores, reason | void | 잠금 후 운영진. reason 필수. 참가자에게 `bm.edited`. 점수·승패 갱신 후 클럽 `bm_doubles` 재계산 | I09·I12 |
| `apply_session_dispatch` | session_id, games jsonb, state_version | {created,assigned,discarded?} | **service_role 전용**. advisory lock. 버전 불일치·선수 중복이면 후보 버림 → 게임 생성·코트 배정·`bm.called` | I06·I07 |
| `process_session_timeouts` | session_id | {recalled,reminded} | service_role. 호출 n분→`bm.recall` 재알림 → 한 번 더 n분→void(`recalled`). playing 초과→`bm.overtime` 1회 | I07·I08 |
| pg_cron `tick_play_sessions` (30초) | – | int | 시간 초과·자동 닫힘 후, 대기 큐 남은 세션만 Vault로 `session-dispatch` 호출 | I03·I07·I08 |

### 2.2 일정·참석·출석
| 함수 | 인자 | 반환 | 설명 | FR |
|---|---|---|---|---|
| `upsert_event` | event(jsonb) | event_id | 운영진. 단일 일정 생성·수정. `place_id`를 주면 장소를 복사, 없으면 직접 쓴 장소. 기존 일정 수정 시 반복 일정이면 `update_series`를 써야 함(이 RPC로 고치면 '이 일정만'과 같음, `overridden`에 항목 기록). recurrence를 주면 `create_series`로 넘김(호환) | A04 |
| `create_series` | series(jsonb: rrule, dtstart_local, until_date?, max_count?, template) | {series_id, event_ids[]} | 운영진. 규칙 검사(core와 같은 벡터) → 끝 조건까지(1년이면 12회) 생성, '계속'이면 매주 12주·매월 12개월 앞까지. 생성 알림 1번 | A31 |
| `update_series` | event_id, scope('this'\|'following'\|'all'), patch(jsonb), overwrite_overridden bool | {updated, recreated, cancelled, skipped_with_records} | 운영진. FR-A32 규칙. 미래 + 기록 없는 일정만. 규칙 변경이면 시리즈 분할. 알림 1번(`event.updated`, 묶음 키 series+버전) | A32 |
| `cancel_event` | event_id, scope('this'\|'following'), reason? | {cancelled} | 운영진. 취소 표시, 'following'이면 시리즈 ended_at. 응답자에게 `event.cancelled` 알림 1번 | A32 |
| `get_series_plan` | series_id | {series, items[{event_id, starts_at, place_name, tee_time, cancelled, overridden, has_records}]} | 회원(읽기). 연간 일정표 | A33 |
| `update_series_plan` | series_id, items[{event_id, starts_at?, place_id?, place_name?, place_url?, tee_time?, cancel?}] | {updated, cancelled, skipped_with_records} | 운영진. 여러 회차를 한 트랜잭션으로 '이 일정만' 수정·취소, 알림 1번 | A33 |
| `copy_series_next_year` | series_id, carry_month_places bool | {series_id, event_ids[]} | 운영진. 같은 규칙으로 다음 해 1월~12월(또는 같은 기간) 생성, next_of 연결 | A33 |
| `preview_series` | rrule, dtstart_local, until_date?, max_count?, n | timestamptz[] | 회원 이상. 화면 미리보기용(서버 계산과 화면이 같은 결과인지 E2E로 확인) | A31 |
| `upsert_place` / `archive_place` / `set_default_place` | place(jsonb) / place_id / place_id | place_id / void / void | 운영진. 20개 제한, 기본 1개. `upsert_place`에 `apply_to_future: true`면 그 장소를 쓰고 따로 안 바꾼 미래 일정의 장소 복사본도 갱신 | A30 |
| pg_cron `extend_series` (매일 03:10 KST) | – | – | 끝 조건이 '계속'인 시리즈를 매주 12주·매월 12개월 앞까지 이어서 생성. 멱등(`series_index` 고유) | A31 |
| `rsvp` | event_id, status, idempotency_key | {status, waitlist_pos} | 정원 초과 시 waitlist. +XP(rsvp) | A05 |
| `issue_attendance_qr` | event_id | {token, expires_at} | 운영진. 30초마다 갱신되는 서명 토큰 | A09 |
| `check_in_qr` | token | {ok} | 회원 스캔 | A09 |
| `confirm_attendance` | event_id, user_ids[] | {attended, no_shows} | 운영진. 출석 XP, 노쇼 기록 | A09, A11 |

### 2.3 경기
| 함수 | 인자 | 반환 | 설명 | FR |
|---|---|---|---|---|
| `submit_jokgu_match` | club_id, event_id?, team_sheet_id?, played_at, side1[], side2[], sets[{s1,s2}], idempotency_key | match_id | 세트 규칙 검증(클럽 설정·로컬룰). 운영진이면 즉시 confirmed | B01, B20, B03 |
| `submit_golf_round` | club_id, event_id?, played_at, round_kind, course_name, holes, par, scores[{user_id, gross, hole_scores?, mulligans_used}], local_rules_applied[], idempotency_key | match_id | 동반자 최대 3명 | B10, D06 |
| `submit_bulk_results` | event_id, matches[] | match_ids[] | 운영진 일괄 입력, 즉시 확정 | B03, B13 |
| `submit_bulk_scorecard` | event_id, payload{round_kind, course_name, holes, par, overwrite?, rows[{user_id, gross, hole_scores?}]} | {match_ids, created, overwritten} | 운영진 엑셀/홀별 일괄. going만. 기존 성적 있으면 `NEED_OVERWRITE` | B13, CLU-181 |
| `upsert_club_course_override` | club_id, course_id, hole_pars, hole_handicaps?, par? | override_id | 클럽 홀 파 덮어쓰기. `par`로 마스터 합과 다른 값 허용 | B28, CLU-181 |
| `consume_scorecard_ocr_quota` | club_id, limit? | remaining | 운영진. OCR 일일 한도 소비. 초과 `RATE_LIMITED` | CLU-182 |
| `confirm_match` | match_id | {status} | 상대·동반자만. +XP(confirm_other) | B02, B21 |
| `dispute_match` | match_id, reason | dispute_id | 운영진 알림 | B02 |
| `resolve_dispute` | dispute_id, resolution, corrected_payload? | {status} | 운영진. corrected면 수정 후 확정 | B02 |
| `edit_confirmed_match` | match_id, payload, reason | void | 운영진. 감사로그 + `rebuild_ratings` | NFR-08 |
| `void_match` | match_id, reason | void | 운영진 | |

### 2.4 랭킹·통계 (읽기)
| 함수 | 인자 | 반환 | FR |
|---|---|---|---|
| `get_leaderboard` | club_id, metric, season_id?, limit, offset | [{rank, user, value, games, provisional, delta_30d, wins}] (wins: 족구 확정 경기 승수, 골프는 null) | B04 |
| `get_member_stats` | club_id, user_id, sport | {rating_series[], recent[], stats{}, head_to_head[]} | B05, B14, B24 |
| `get_tournament_standings` | event_id, mode('gross'\|'net') | [{rank, user, gross, handicap, net}] | B13 |

### 2.5 편짜기·조편성
| 함수 | 인자 | 반환 | 설명 | FR |
|---|---|---|---|---|
| `save_team_sheet` | sheet_id?, event_id, kind, mode, team_count, slots[{user_id, team_no, is_captain}], constraints[], seed?, expected_version | {sheet_id, version} | `can_make_teams` 검사. version 불일치 → `CONFLICT_VERSION` | B15, B22, B25~27 |
| `finalize_team_sheet` | sheet_id | void | 편성 확정 → 경기 입력 화면에서 사용 | B22 |

### 2.6 규칙·회칙
| 함수 | 인자 | 반환 | FR |
|---|---|---|---|
| `search_rules` | club_id, query, sport | [{id, source:'local'\|'official', title, snippet, ref_code, edition, overrides_official}] | D02 |
| `upsert_local_rule` | club_id, rule(jsonb) | {rule_id, version} — 이력 저장, 회원 알림 | D03~D05 |
| `ack_local_rules` | club_id | void | D05 |
| `save_bylaw_draft` | club_id, articles[] , reason | version_id | F01 |
| `parse_bylaw_text` | text | articles[] (저장 안 함, 미리보기) | F02 |
| `activate_bylaw` | version_id | void — 이전 active → superseded, 공지 | F03 |
| `open_bylaw_vote` | version_id, closes_at, pass_ratio, quorum_ratio | vote_id | F05 |
| `cast_bylaw_ballot` | vote_id, choice | void | F05 |
| `consent_bylaw` | version_id | void | F04, F06 |

### 2.7 클럽 홈·성장
| 함수 | 인자 | 반환 | FR |
|---|---|---|---|
| `get_home_layout` | club_id | {published, draft?, can_revert, is_admin} — 회원은 published만, 운영진은 draft·되돌리기 가능 여부 | E02, E04 |
| `save_home_layout_draft` | club_id, blocks, template?, expected_version?(draft uuid) | layout_id | E02 |
| `publish_home_layout` | layout_id | void — 직전 published는 archived 1건만 유지 | E04 |
| `revert_home_layout` | club_id | void — archived 1건을 published로, 1단계만 | E04 |
| `normalize_home_blocks` | blocks | blocks — ranking_top3→ranking_top, 9키 채움, custom_text≤500 | E02 |
| `set_featured_badges` | club_id, badge_ids[≤3] | void | C02 |
| `equip_title` | club_id, title_id | void | C03 |
| `get_my_growth` | – | 본인 활성 클럽 [{club_id, name, sport, level, xp, celebrated_level, pending, xp_floor, xp_next, badges[], records{attendance, games, wins}}]. pending = level > celebrated_level (SCR-504) | C01, C02 |
| `ack_level_celebration` | club_id | {level, celebrated_level}. 본인 celebrated_level을 현재 level로. 이미 같으면 그대로 (1회) | C01 |
| `react_feed` | feed_id, emoji | void | C05 |

### 2.8 댓글 (FR-A19)
| 함수 | 인자 | 반환 | 설명 |
|---|---|---|---|
| `list_comments` | target_type, target_id, cursor?, limit(≤50) | [{id, author{id, display_name, level}, body, mentions, status, edited, created_at}], next_cursor | 숨김·삭제는 자리표시 문구로 반환(운영진에게만 원문) |
| `add_comment` | target_type, target_id, body, mentions[], idempotency_key | comment | 대상·같은 클럽·접근 권한 검사, 1분 5개 초과 → `RATE_LIMITED`, 알림 생성(언급·주인·참가자, 10분 묶음) |
| `edit_comment` | comment_id, body, mentions[] | comment | 작성자만, `edited_at` 기록. 새로 추가된 언급에만 알림 |
| `delete_comment` | comment_id | void | 작성자 또는 운영진(소프트 삭제) |
| `hide_comment` / `unhide_comment` | comment_id, reason? | void | 운영진, 감사 로그 |
| `report_comment` | comment_id, reason | void | 같은 사람 중복 신고는 무시, 운영진 알림 |

### 2.9 굿샷 요구 (v0.7)
| 함수 | 인자 | 반환 | 설명 | FR |
|---|---|---|---|---|
| Edge `roster-add` | club_id, members[{display_name, birth_year?, gender?, joined_year?, tags?, memo?}] | [{user_id}] | 운영진. 자리 계정 생성(서버 전용) + club_members + member_private. 붙여넣기·엑셀 가져오기도 이 함수 사용 | A21 |
| `update_member_private` | club_id, user_id, patch | void | 운영진(본인은 읽기만). patch 키는 `birth_year`·`gender`·`joined_year`·`tags`·`memo`. **갱신 시 null로 지울 수 없음** — `0009`가 `coalesce(excluded.*, mp.*)`라 생략·null은 기존 값을 유지한다. 미입력으로 되돌리려면 마이그레이션으로 coalesce/명시적 null 처리가 필요(앱 UI는 남·여·기타만 제공) | A21, B16 |
| `list_roster_members` | club_id | [{user_id, name, birth_year?, gender?, joined_year?}] | 운영진. 활성 명부(자리) 회원만 | A21, A22 |
| `create_roster_link` | club_id, user_id(명부), expires_in_days | {url} | 운영진. 해당 클럽 활성 명부 회원만 | A22 |
| `preview_roster_claim` | token | {club_id, club_name, member_name, expires_at} | 로그인 전 호출 가능(anon). 만료·사용됨 → `ROSTER_CLAIM_INVALID` | A22 |
| `claim_roster_member` | token | {club_id, merged: true} | 로그인 사용자. 기록 병합(트랜잭션), `ROSTER_CLAIM_INVALID` | A22 |
| `create_term` / `update_term` / `set_term_officers` | club_id, name, starts_on, ends_on? / term_id, patch{name, starts_on, ends_on} / term_id, officers[{user_id, title_id}] | term_id / void / void | 운영진. 지금 임기가 없으면 active, 있으면 planned로 만든다. 직책 이름·권한은 지정 시점 스냅샷으로 저장(지금·다음 임기 명단은 직책 이름 변경을 따라감). 지금 임기는 회장 직책 정확히 1명이고 그 사람은 지금 Owner(club_members.role=owner)여야 함(아니면 `VALIDATION_FAILED`), 다음 임기는 0~1명이고 아무 회원이나 적어 둘 수 있음. 마감(closed) 임기는 `INVALID_STATE`. 앱 권한(club_members.role)은 바꾸지 않는다(인수인계 A24) | A23 |
| `upsert_club_title` | club_id, title{id?, name, role, sort_order} | title_id | 운영진. 회장 직책의 role 변경 불가 | A23 |
| `reorder_club_titles` | club_id, title_ids[] | void | 운영진 | A23 |
| `archive_club_title` | title_id | void | 운영진. 회장 직책은 `INVALID_STATE`. 현 임기에 배정된 사람이 있으면 다른 직책으로 바꾸라는 `INVALID_STATE` | A23 |
| `get_term_summary` | club_id, term_id | {term{id, name, starts_on, ends_on, status}, officers[{user_id, name, title, title_id, role}], matches, events, tournaments, awards[], dues_total?, sponsorship_total} | 회원. 기간은 한국 날짜 starts_on~ends_on. 회비 합계는 운영진에게만, 찬조(현금) 합계는 운영진 전체·회원은 공개분만 | A25 |
| `start_handover` | club_id, to_term_id | {handover_id, checklist} | Owner. 점검표 서버 계산. 진행 중이면 `HANDOVER_OPEN` | A24 |
| `update_handover` | handover_id, checklist_acks, note | void | Owner | A24 |
| Edge `club-export` | club_id, handover_id? | {path, expires_at} | 운영진. 엑셀(xlsx) + 사진 목록 생성, 서명 URL | A24 |
| `request_handover` / `cancel_handover` | handover_id | void | Owner → 새 회장 푸시 | A24 |
| `accept_handover` | handover_id | void | 지정된 새 회장만. 권한 이관 트랜잭션, 감사 로그 | A24 |
| `revert_handover` | handover_id | void | 7일 이내, 이전·새 Owner 모두 동의 시 | A24 |
| `upsert_handicap_policy` | club_id, policy | policy_id | 운영진. 규칙 zod 검증 | B16 |
| `set_member_fixed_handicap` | club_id, user_id, value(numeric\|null) | void | 운영진·골프 클럽만. 값 0~54·소수 1자리. null이면 수동 핸디 삭제. 비골프·범위 위반 `VALIDATION_FAILED`, 비운영진 `FORBIDDEN` | B12, B17, CLU-174 |
| `preview_event_handicaps` | event_id, policy_id | [{user_id, base, applied[], final}] | 운영진. core `handicap/policy.ts`와 같은 계산 | B16 |
| `freeze_event_handicaps` | event_id, policy_id, overrides[{user_id, value, reason}] | void | 운영진. 스냅샷 저장, 이후 순위는 스냅샷 기준 | B16 |
| `list_group_handicaps` | event_id | [{user_id, handicap, source, provisional, gender?}] | 조편성 권한. **우선순위: 스냅샷 > 수동(fixed) > 클럽 핸디캡(계산)**. source=`snapshot`\|`fixed`\|`handicap_screen`\|`handicap_field` | B17, CLU-174 |
| Edge `groups-balance` | event_id, player_ids, group_size, group_count?, constraints[], seed | {groups[], spread, conflicts[]} | core `teams/balance.ts`(`list_group_handicaps` 결과: 스냅샷·수동·계산 순), 모순 시 `CONSTRAINT_CONFLICT` | B17 |
| `save_group_constraint` / `delete_group_constraint` | club_id, label, constraint_def | id | 운영진 | B17 |
| `upsert_award_type` | club_id, award_type | id | 운영진 | H01, H02 |
| `preview_awards` | event_id, manual[{award_type_id, user_id}] | [{award_type_id, user_id, basis, skipped[]}] | 운영진. core `awards/assign.ts`, 수상 이력 기준 | H02, H03 |
| `confirm_awards` | event_id, grants[], overrides[{award_type_id, user_id, reason}] | void | 운영진. award_grants 저장, 피드·명예의 전당 | H03 |
| `revoke_award` | grant_id, reason | void | 운영진, 감사 로그 | H03 |
| `get_award_history` | club_id, user_id?, award_type_id?, from?, to? | [grant + next_eligible_at] | 회원(다음 수상 가능일은 운영진) | H04 |
| `add_sponsorship` / `update_sponsorship` / `delete_sponsorship` | club_id, sponsorship | id | 운영진 | H05 |
| `sponsorship_summary` | club_id, year | {total_cash, goods_count, by_member[]} | 운영진(회원은 공개분만) | H05 |

### 2.M 월례회 식사·정산 (CLU-186, 마이그레이션 0109)
사용자 안내: `docs/guides/meal-settlement.md`.

| 함수 | 인자 | 반환 | 설명 |
|---|---|---|---|
| `list_event_items` / `upsert_event_item` / `delete_event_item` | event_id · item | [item] / id | 라운드·점심·저녁·기타 구성. 라운드 삭제는 제한 |
| `set_my_item_rsvp` / `set_member_item_rsvp` | item_id, attending, guest_* | void | 항목 참석·게스트. 대리는 운영진 |
| `list_event_item_rsvps` / `get_item_attendance_summary` | item_id | rows / {member_count, guest_count, …} | 인원 요약(공유 카드) |
| `upsert_event_item_settlement` / `get_event_item_settlement` | item_id, config | void / detail | payer·subsidy·split·총액, 줄·수금자 여부 |
| `save_settlement_lines` / `confirm_event_item_settlement` | item_id, lines | void | 포함·고정·끝전 후 확정 → 장부 자동 기록 |
| `claim_settlement_payment` / `confirm_settlement_payment` | item_id [, user_id] | void | 송금했어요 · 입금 확인 |
| `unconfirm_settlement_payment` | item_id, user_id, reason | status | 입금 확인 취소(확인자·운영진, 30일 후 운영진만) → claimed/none. 장부 정정 없음 |
| `sync_event_prepaid_payments` / `get_event_prepaid_detail` | event_id | detail | 선입금 줄 동기화·조회 |
| `claim_prepaid_payment` / `confirm_prepaid_payment` / `unconfirm_prepaid_payment` | event_id [, user_id, reason] | status | 선입금 송금·확인·취소. 확인 시 `prepaid_income`+payment_id, 취소 시 해당 건만 정정 |
| `confirm_cash_payments` | scope, target_id, user_ids[] | count | 현금 일괄 확인(settlement\|prepaid) |
| `apply_event_settlement_preset` / `record_flat_cash_diff` | event/item | void | 클럽 프리셋 적용 · 정액 vs 실비 장부 |
| `record_late_cancel` / `assign_late_cancel_substitute` / `waive_late_cancel` / `get_late_cancel_summary` | event… | summary | 임박 취소·대체·면제. RSVP going→불참 시 `apply_rsvp_change`가 마감 후 자동 기록·다시 going 시 `withdrawn`. 선입금 줄도 RSVP마다 sync |
| `send_settlement_reminders` | item_id | count | 미입금 리마인드(클럽·항목 하루 1회) |
| `attach_event_item_receipt` / `list_event_item_receipts` | item_id, media_id, ocr? | id / rows | 증빙 첨부·열람(참석자) |
| `consume_receipt_ocr_quota` | club_id, item_id, limit | remaining | 클럽 일 20회 |
| `list_club_ledger` | club_id, year? | [entry] | 운영진. 회비 지출·찬조 등 정산 출처 링크 |
| `is_settlement_collector` | item_id, uid | bool | 내부(수금자·운영진). authenticated EXECUTE 없음 |

**Edge `receipt-ocr`**: 수금자·운영진만. env `OCR_PROVIDER`/`OCR_API_KEY`/`OCR_MODEL`/`OCR_FALLBACK_MODEL`(scorecard-ocr와 공유). 응답 `store_name`·`date`·`total`·`items`·`confidence`/`needs_review`. 키·이미지·가게명 로그 금지.

**공유 카드(앱)**: 식당 인원(`저녁 · 일시 · 장소 / 회원 N + 게스트 M = 합`), 찬조 공지, 정산 결과 요약(개인 목록 옵션). Web Share · 미지원 시 복사.

---

## 3. Edge Functions

### 3.1 `POST /media-upload-init` (FR-G03, G10~G11, G17)
요청
```json
{
  "club_id": "uuid",
  "album_id": "uuid",
  "files": [
    { "client_id": "tmp-1", "kind": "image", "mime": "image/jpeg", "sha256": "…",
      "variants": { "orig": 0, "lg": 812345, "th": 45210 }, "width": 2048, "height": 1536 }
  ]
}
```
- `orig`가 0이면 원본 미업로드(무료 플랜)
- 검사 순서: 회원 여부 → 형식·크기(플랜) → 중복 해시 → 1인 일일 한도 → 클럽 잔여 용량(행 잠금 `for update`)

응답 200
```json
{
  "reservation_id": "uuid",
  "expires_at": "2026-12-08T05:20:00Z",
  "files": [
    { "client_id": "tmp-1", "media_id": "uuid",
      "uploads": { "lg": { "url": "https://…r2…", "headers": { "Content-Type": "image/jpeg" } },
                   "th": { "url": "…", "headers": {} } } }
  ],
  "quota": { "used_bytes": 0, "reserved_bytes": 857555, "quota_bytes": 5368709120 }
}
```
오류: `QUOTA_EXCEEDED`, `DAILY_LIMIT_EXCEEDED`, `DUPLICATE_MEDIA`(파일별 `details.duplicates[]`), `FILE_TOO_LARGE`, `UNSUPPORTED_TYPE`

### 3.2 `POST /media-upload-complete`
요청 `{ "reservation_id": "uuid", "completed": ["media_id", …], "failed": ["media_id", …] }`
- 완료분: R2 `HEAD`로 실제 크기 확인, 매직 바이트 검사 → `ready`, 사용량 확정
- 실패분: 예약 해제, `media` 삭제
- 임계치 통과 시 `storage.threshold` 알림 생성
응답 `{ "ready": [...], "rejected": [{ "media_id", "code" }], "quota": {…} }`

### 3.3 `POST /media-read-urls`
요청 `{ "media_ids": ["…"] , "variant": "th" | "lg" | "orig" }` (최대 100개)
응답 `{ "urls": { "<media_id>": { "url": "…", "expires_at": "…" } } }` — 1시간 만료, 권한(앨범 공개 범위) 검사

### 3.4 `POST /media-delete`
요청 `{ "media_ids": [...] }` — 업로더 본인 또는 운영진. 소프트 삭제(30일) 후 pg_cron이 R2에서 영구 삭제, 사용량 차감은 즉시

### 3.5 `POST /teams-balance` (FR-B22, B26, B15)
요청
```json
{ "event_id": "uuid", "kind": "jokgu_teams", "team_count": 2,
  "player_ids": ["…"], "constraints": [{ "type": "same", "a": "…", "b": "…" }],
  "seed": 42, "recent_window": 10 }
```
응답
```json
{ "seed": 42,
  "teams": [ { "team_no": 1, "player_ids": ["…"], "avg_rating": 1512.3 },
             { "team_no": 2, "player_ids": ["…"], "avg_rating": 1508.9 } ],
  "spread": 3.4, "repeat_pairs": 1, "constraint_violations": 0 }
```
- 저장은 하지 않는다. 앱이 결과를 보여주고 `save_team_sheet`로 저장
- 골프 조편성은 `kind: "golf_groups"`, 핸디캡 기준으로 조별 합이 비슷하게 (조당 2~4명)

### 3.5a `POST /kakao-oidc` (로그인 전, FR-A00, 03 §5.1)
- `verify_jwt = false`. secrets `KAKAO_REST_API_KEY`·`KAKAO_CLIENT_SECRET`·`KAKAO_REDIRECT_URIS`(쉼표 구분 허용 목록)
- 인가 주소: `{ "action": "authorize", "redirect_uri": "https://…/auth/kakao", "state": "<base64url 16~128자>", "nonce": "<sha256 hex>" }` → `{ "url": "https://kauth.kakao.com/oauth/authorize?…" }` (scope `openid,profile_nickname,profile_image,account_email`)
- 코드 교환: `{ "action": "exchange", "redirect_uri": "…", "code": "…", "link"?: true }` → `{ "id_token": "…", "email_verified": true }`. 코드 교환 뒤 `GET /v2/user/me`로 `is_email_valid && is_email_verified`를 확인한다(2.0, 03 §5.1a). `link: true`면 `Authorization` 사용자 JWT 필수(없으면 401 `UNAUTHENTICATED`, 카카오 호출 전에 거절)
- `EMAIL_LINK_REQUIRED` 409(`message_key` `auth.errors.emailLinkRequired`): 미인증 이메일이 다른 계정 것 — id_token을 주지 않는다
- 오류: `VALIDATION_FAILED` 422, `FORBIDDEN` 403(허용 목록에 없는 redirect_uri), `KAKAO_AUTH_FAILED` 400(`details.kakao_error`), `KAKAO_ID_TOKEN_MISSING` 502(카카오 OpenID Connect 꺼짐), `KAKAO_UNAVAILABLE` 502, `KAKAO_NOT_CONFIGURED` 503, `METHOD_NOT_ALLOWED` 405. `message_key`는 모두 `auth.errors.oauthFailed`

### 3.5b `POST /session-dispatch` (FR-I06·I07, 04 §6-3)
요청 `{ "session_id": "uuid", "seed"? }`. 인증: 클럽 회원 JWT **또는** cron용 Bearer(`SESSION_DISPATCH_SECRET` / Vault `session_dispatch_bearer`).
게임판 상태·큐·선수·급수·성별·이력을 읽어 core `matchBadmintonGames`(시드 고정)로 후보를 만들고 `apply_session_dispatch`를 호출한다. `state_version` 불일치·선수 중복이면 후보를 버리고 200 `{ discarded: true }` (경합 안전). 매칭 공식은 SQL에 두지 않는다.
앱은 enqueue·court_finish·clear_court·check_out **성공 후** 호출한다. Edge 5xx여도 앞선 RPC는 이미 성공이므로 화면 흐름을 막지 않는다(다음 cron/재시도로 배정).

### 3.5c `POST /session-display` (인증 없음, FR-I11, SCR-613)
요청 `{ "token": "<display_token>" }`. `verify_jwt = false`. 서비스 롤로 `play_sessions.display_token`을 조회해 **읽기 전용** 스냅샷을 반환한다(표시 이름·점수·대기 요약만).
- 200: `{ session_id, club_name, event_title, format_label, checked_in, kiosk_enabled, overtime_min, check_in_path, courts[], next[], solo_waiting, check_in_list[] }`
- 닫힘·토큰 null·없는 토큰 → 410 `GONE` (`message_key` `session.display.gone`)
- 키오스크 쓰기(체크인·코트 시작/끝)는 Edge가 하지 않는다. 입구 태블릿은 회원 JWT로 기존 RPC(`check_in`·`court_start`·`court_finish`)를 호출한다(`kiosk_enabled`일 때 대리·코트 액션 허용).

### 3.6 `POST /push-dispatch` (내부, pg_cron 1분)
- 미발송 `notifications` 중 `scheduled_at <= now()` 조회 → 사용자 설정·방해금지 반영 → `group_key` 묶음 → Expo Push 전송(100개 단위) → `sent_at` 기록, 실패 토큰 삭제

### 3.7 `POST /billing-webhook` (RevenueCat → 서버, FR-G15~G16)
- 서명 헤더 검증 → `billing_events`에 저장(이미 있으면 200 즉시 반환: 멱등)
- 이벤트 처리: `INITIAL_PURCHASE`/`RENEWAL`/`PRODUCT_CHANGE` → active, `BILLING_ISSUE` → grace(+7일), `EXPIRATION` → expired → Free 한도 적용
- `storage_usage.quota_bytes` = 기본 플랜 + 애드온 합계로 재계산, 피드·알림 생성

### 3.8 `GET /billing-status?club_id=`
응답 `{ "plan": "plus", "status": "active", "current_period_end": "…", "quota_bytes": …, "used_bytes": …, "can_pay": true, "offerings": [{ "code": "pro", "price_minor": 7900, "currency": "KRW", "store_product_id": "…" }] }`
- 앱은 RevenueCat SDK로 구매 → 구매 직후 이 API를 다시 불러 서버 상태 반영 확인

### 3.8b `POST /scorecard-ocr` (CLU-182·CLU-183, FR-B13)
요청(JSON, 사진 미저장):
```json
{
  "event_id": "uuid",
  "holes": 18,
  "hole_pars": [4,4,...] | null,
  "course_name": "…",
  "attendees": [{ "user_id": "uuid", "name": "…" }],
  "images": [{ "mime": "image/jpeg|image/png", "data_base64": "…" }],
  "mode": "admin" | "member"
}
```
- `mode` 기본 `admin`(운영진만, 클럽 일 20회 `consume_scorecard_ocr_quota`). `member`: 활성 회원·해당 일정 참석(going)·`member_scorecard_ocr_enabled`·같은 조(`list_member_ocr_group`)만. 프롬프트·응답은 같은 조 이름만. 한도 회원 1인 3회/일·클럽 합산 60회/일(`consume_member_scorecard_ocr_quota`, 운영진 20회와 별개). Edge 고정값 3/60.
- 이미지 최대 3장·장당 8MB. 클라이언트 축소 옵션: 표준(긴 변 2000·JPEG 0.8, 권장) / 고화질(3200·0.9, 8MB 초과 시 품질 낮춤 재시도). EXIF 제거는 공통. Secrets(이름만, 값 금지): `OCR_PROVIDER`(anthropic|openai|mock), `OCR_API_KEY`, `OCR_MODEL`(미설정 시 anthropic=`claude-haiku-5-5` / openai=`gpt-5.4-nano`), `OCR_FALLBACK_MODEL`(선택; 확인 필요 칸 비율 높을 때 1회 재시도, 미설정 시 생략). 로컬·CI는 mock.
- 초과 `429 RATE_LIMITED`. 비허용 `403 FORBIDDEN`.
- 응답 `{ rows: [{ name, holes, out?, in?, total?, confidence? }], remaining }`만(모델명·토큰 usage 없음). 서버 로그는 호출 개수만. admin은 미리보기 후 `submit_bulk_scorecard`; member는 홀별 입력에서 이름 연결 확인 후 `edit_golf_scores`(아웃박스). 동일 축소본 SHA-256+화질+mode는 화면 세션 캐시로 재사용해 쿼터 미소모.
- 스코어 저장 시 `golf_score_entry_logs` 기록. 다른 사람이 내 스코어를 바꾸면 `match.score_entered` 알림(본인 입력은 없음).
- CORS: OPTIONS 204 + 모든 응답에 CORS 헤더.

### 3.9 `POST /guest-rsvp` (인증 없음, FR-A06)
요청 `{ "token": "…", "guest_name": "홍길동", "status": "going" }` — 토큰은 일정별 게스트 링크 서명값. IP당 호출 제한

### 3.10 `GET /share-card?type=event|match|teams|tournament&id=` (웹 랜딩용)
- OG 이미지(PNG) 생성. 공개 범위는 클럽 설정에 따름(기본: 클럽명·일정 제목·일시만)

### 3.11 내부 정기 작업 (pg_cron → RPC/Edge)
| 주기 | 작업 |
|---|---|
| 1분 | `push-dispatch` |
| 10분 | 만료된 업로드 예약 해제, 서명 안 된 고아 객체 표시 |
| 15분 | `auto_confirm_matches()` (48시간 경과 pending → confirmed) |
| 매시 | 일정 마감 2시간 전 미응답자 알림 생성 |
| 매일 04:00 KST | `storage-reconcile` (R2 목록 vs DB 합계), 30일 지난 삭제 미디어 영구 삭제, 시즌 종료 처리, 4주 연속 출석 판정 |
| 매일 04:30 UTC | Edge `account-delete-worker` (`invoke_account_delete_worker`, T-090) |
| 매일 05:00 KST | 원가 집계 `admin_cost_daily` |
| 30초 | `tick_play_sessions` — 시간 초과·자동 닫힘 후 대기 큐 세션만 `session-dispatch` (Vault URL·bearer) |

---

## 4. Realtime 채널
| 채널 | 구독 화면 | 데이터 |
|---|---|---|
| `postgres_changes: event_rsvps (event_id=eq.X)` | SCR-102 | 참석 인원 실시간 (NFR-05) |
| `broadcast + presence: event:{id}:teams` | SCR-205/206 | 편짜기 편집자 표시, 저장 알림 |
| `postgres_changes: matches (club_id=eq.X, status)` | SCR-201 | 확인 요청함 갱신 |
| `postgres_changes: play_sessions / session_players / session_queue / session_games` | SCR-610·611 | 게임판·코트 상태 (테이블 RLS) |
| `broadcast + presence: session:{id}:board` | SCR-610 | 게임판 화면 동기화 신호 |

- `postgres_changes`는 테이블 RLS가 그대로 적용된다.
- broadcast·presence 채널은 **private 채널**(`config: { private: true }`)로만 연다. 권한은 `realtime.messages` RLS로 DB에서 판정한다(AGENTS 2-1).
  - `event:{id}:teams`: 그 일정 클럽에서 `can_make_teams`인 사람만 읽기(select)·보내기(insert). 토픽의 `{id}`가 uuid가 아니거나 일정이 없으면 거부.
  - `session:{id}:board`: 그 게임판 클럽 회원만 읽기·보내기. 토픽이 `session:<uuid>:board` 정규식에 맞지 않거나 세션이 없으면 거부.
  - 싣는 값: presence `{ user_id }`만, broadcast 이벤트 `saved`(payload 없음). 이름·점수는 싣지 않고 화면이 RLS로 읽는다.
  - Supabase 설정 Realtime "Allow public access"는 끈다(dev·prd).

---

## 5. 앱 측 API 계층 규칙 (Cursor 구현 가이드)
- `src/features/<feature>/api.ts`에만 Supabase 호출을 둔다. 화면 컴포넌트에서 직접 호출 금지
- 각 함수는 zod로 응답을 검증하고 도메인 타입을 반환
- TanStack Query 키 규칙: `['club', clubId, 'events', {range}]`, `['match', matchId]`, `['leaderboard', clubId, metric, seasonId]`
- 쓰기 후 무효화 대상은 각 `api.ts` 상단 주석에 명시
- 오프라인 가능한 쓰기(`rsvp`, `submit_*_match`, `confirm_match`)는 아웃박스를 거친다
