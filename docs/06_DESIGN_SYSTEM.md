# 06. 디자인 시스템과 화면 디자인

- 디자인 시스템 원본: **ClubUpTree 디자인 시스템** (Claude 디자인 시스템 페이지) — 색·글자·간격·모서리 토큰과 브랜드 북
- 화면 디자인: **ClubUpTree 핵심 화면 디자인** 캔버스 — 핵심 화면 10개 (390×844)
- 코드 반영: `apps/mobile/src/ui/tokens.ts` (디자인 시스템의 `tokens.json`에서 생성, 원본 `docs/design/tokens.ts`)
- 저장소 사본: 화면 이미지·소스 `docs/design/mockups/`, 디자인 시스템 `docs/design/design-system/`
- **화면 리프레시(2026-12-13 채택, 아이보리 & 포레스트): `docs/design/mockups/refresh/README.md`** — 색 토큰 교체 + 위계 규칙. 기존 목업과 다르면 리프레시가 이긴다(뼈대·문구는 기존 목업 그대로)
- **구현 지시서: `docs/design/mockups/IMPLEMENTATION_GUIDE.md`** (화면↔티켓 대응, 값→토큰 변환표, 화면별 사양, PR 체크리스트)

---

## 1. 원칙 요약
1. **한눈에 읽히고 한 번에 눌린다**: 본문 17px, 탭 대상 48px 이상, 주요 버튼 56px
2. **초록은 행동, 브라스는 성장**: `brand`(포레스트)는 화면당 주요 행동 1개·선택 상태, `accent`(브라스)는 XP·레벨·배지·1위에만
3. **색만으로 구분하지 않는다**: 상태는 아이콘+글자 동반, 족구 팀은 ●▲■◆ 모양 + 번호
4. **클럽 테마 색은 커버·상단 띠에만**: 버튼과 상태색은 시스템 토큰 고정
5. **두 테마(라이트·다크) 같은 토큰 이름**: 화면 코드에 색 값 직접 쓰기 금지

## 2. 토큰 (요약 — 값은 tokens.ts)
| 그룹 | 토큰 |
|---|---|
| 색 (17) | bg, surface, surfaceAlt, ink, inkMuted, line, lineSoft, lineStrong, brand, onBrand, brandSoft, brandText, accent, onAccent, success, warning, danger (+ warningSoft·onWarningSoft) |
| 글자 (10) | score 48/52, display 30/38, title 22/30, heading 19/26, body 17/26, bodyStrong 17/26, label 16/22, caption 14/20, tabLabel 13/16, sectionLabel 12/16(자간 0.14em) |
| 간격 | 4, 8, 12, 16, 24, 32 |
| 크기 | touchMin 48, buttonLg 56, avatarMd 40 |
| 모서리 | sm 8, md 14, card 18, lg 24, pill 999 |
| 그림자 | card(라이트만), float(주인공 카드만, 약하게) |
| 외부 로그인 (`partner`, 테마 무관 고정) | kakao: container #FEE500 · symbol #000000 · label 검정 85% · radius 12 (카카오 로그인 디자인 가이드) / google: container #FFFFFF · stroke #747775 · label #1F1F1F · pill, 컬러 G 로고 (Sign in with Google 브랜딩 가이드) |

- 글꼴: **Pretendard** (OFL) — `expo-font`로 Regular/SemiBold/Bold 3종 번들
- 모든 글자·컨트롤 대비는 두 테마에서 기준(글자 4.5:1, 컨트롤 테두리 3:1) 통과 확인

## 3. 컴포넌트 목록 (`apps/mobile/src/ui/`)

| 컴포넌트 | 변형·상태 | 사용 화면 | 규칙 |
|---|---|---|---|
| `Button` | primary / secondary(테두리) / soft(brandSoft) / inverse(아이보리+brand) / danger-text · default·pressed·disabled·loading · size md(48)·lg(56) | 전체 | 화면당 primary 1개 |
| `SegmentedControl` | 2~3칸, surfaceAlt 바탕 | 랭킹 기간, 골프 스크린/필드, 편짜기 자동/수동/드래프트 | 선택 칸 surface + ink |
| `Chip` | filter / selected / dashed(추가) | 규칙 필터, 동반자, 최근 코스 | 높이 36~40, 탭 영역은 48 확보 |
| `Badge` | brand-soft(우리 클럽) / neutral(공식) / warning-soft(다르게 적용) / level(accent pill) | 규칙, 프로필 | |
| `Card` | default(헤어라인·radius.card) / emphasized(약한 float·lg) / dashed(빈 슬롯) | 전체 | padding 16. 그림자는 주인공 1개만 |
| `SectionLabel` | 12px · 자간 0.14em · muted/onBrand/strong | 홈·랭킹·일정 섹션 | 카드 제목 대신 |
| `ListRow` | 아이콘·제목·보조·오른쪽 값·화살표 | 일정 정보, 최근 경기, 랭킹 | 최소 높이 52, 구분선 lineSoft |
| `BottomActionBar` | 버튼 1~3개 + 위 안내 1줄 | 일정 상세, 경기 입력, 편짜기, 홈 편집 | shadow-float, 안전영역 포함 |
| `TabBar` | 4탭, 배지 숫자 | 메인 | 선택: 채운 아이콘 + brand / 비선택: lineStrong |
| `ScoreStepper` | −/숫자/+ (score 글자) | 족구 세트 점수 | 버튼 48×48 |
| `NumberPad` | 3×4, 지움·홀별 | 골프 타수 | 키 높이 48 |
| `ProgressBar` | brand / warning / danger / accent(XP·레벨) | 참석 인원, 업로드, 저장 공간, 레벨 XP | 높이 8, pill. accent는 성장 막대에만 |
| `LevelAvatar` | 아바타 + 브라스(accent) 링 + 레벨 pill | 상단 바, 랭킹 내 순위 | accent는 성장·영예에만 |
| `TeamCard` | 팀 기호·평균 점수·선수 칸(드래그·탭 배정) | 편짜기 | 드래그 + 탭 배정 동시 지원 |
| `MatchCard` | pending(확인 요청) / waiting(내가 입력) / confirmed / disputed | 기록 탭 | 상태는 아이콘+문장 |
| `Toggle` | on / off (off 트랙 lineStrong) | 홈 편집, 설정 | role=switch |
| `SearchField` | 기본 / 포커스(brand 테두리) / 동의어 안내 | 규칙 | |
| `MediaTile` | 이미지 / 영상(길이) / 업로드 중 / 실패 | 앨범 | 정사각, radius sm |
| `Banner` | info(surfaceAlt) / warning / danger | 로컬룰 안내, 저장 공간 | 아이콘 필수 |
| `EmptyState` | 문장 1줄 + 버튼 1개 | 전체 | |
| `Skeleton` | 카드·행·타일 | 로딩 | 1초 이상일 때만 스피너 |

## 4. 핵심 화면 디자인 (캔버스 수록)

| 캔버스 아트보드 | 화면 ID | 핵심 결정 |
|---|---|---|
| 홈 · 클럽 홈 | SCR-101 | 클럽 색 상단 띠 + 다음 일정 카드를 겹쳐 올려 첫 화면에서 참석 버튼이 보임 |
| 일정 상세 | SCR-102 | 하단 고정 참석/불참/미정(56px), 응답 후 "+5 XP" 즉시 표시, 마감은 warning 색 |
| 기록 탭 | SCR-201 | 확인 요청 카드에 [결과 맞아요] 큰 버튼, 이의제기는 작게 |
| 랭킹 | SCR-301 | 내 순위 카드 상단 고정, 배치 중 회원은 순위 대신 "–" |
| 규칙 검색 | SCR-411 | 동의어 안내 문장, [우리 클럽] 결과 먼저 + "공식 규칙과 다르게 적용" 배지 |
| 족구 경기 입력 | SCR-202 | 편성 자동 불러오기, 세트별 −/+ 스테퍼, 로컬룰 배너, 결과 문장형 저장 버튼 |
| 골프 라운드 입력 | SCR-203 | 스크린/필드 세그먼트, 최근 코스 칩, 숫자 패드, 멀리건 체크(로컬룰) |
| 편짜기 · 수동 | SCR-205 | 자동/수동/드래프트, 팀별 평균 점수, 미배정 회원 탭→팀 선택, 평균 차이 표시, 함께 보는 사람 표시 |
| 앨범 · 업로드 | SCR-420 | 저장 공간 경고(운영진만), 업로드 진행·실패 재시도, 영상 길이 표시 |
| 클럽 홈 편집 | SCR-106 | 클럽 색 5종 + 직접, 블록 켜기/끄기·순서, 미리보기 후 게시 |

## 5. 아직 디자인하지 않은 것 (다음 반복)
- 다크 테마 화면 (토큰은 준비됨). **파일럿 동안은 라이트 고정**(2026-12-13 결정): 기기 다크 모드여도 라이트로 보인다. 다크 화면 디자인·점검 후 다시 켠다
- 온보딩·로그인·초대 랜딩 (FLOW-01), 회칙 편집·투표, 용량 플랜 결제, 레벨업 축하 모달
- 로고·앱 아이콘·종목 아이콘·배지 일러스트 (전문 디자이너 작업 권장)
- 영어(en) 레이아웃 점검
