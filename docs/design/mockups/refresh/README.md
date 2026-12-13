# 화면 리프레시 — 아이보리 & 포레스트 (2026-12-13 채택)

원본 캔버스: **ClubUpTree 화면 리프레시** (https://claude.ai/artifact/XSzhmtKH7zXBMG5Azn5Q3k)
화면 크기 390×844 (스코어카드만 390×900), 라이트 테마. 대표 결정: 이 시안을 적용한다.

| 화면 | 화면 ID | 이미지 | 소스 |
|---|---|---|---|
| 클럽 홈 | SCR-101 | [png/Main.png](png/Main.png) | [source/Main.dc.html](source/Main.dc.html) |
| 일정 상세 | SCR-102 | [png/EventDetail.png](png/EventDetail.png) | [source/EventDetail.dc.html](source/EventDetail.dc.html) |
| 골프 경기 상세 · 스코어카드 | SCR-204 (T-048a) | [png/Scorecard.png](png/Scorecard.png) | [source/Scorecard.dc.html](source/Scorecard.dc.html) |
| 랭킹 | SCR-301 | [png/Ranking.png](png/Ranking.png) | [source/Ranking.dc.html](source/Ranking.dc.html) |
| 클럽 선택 | SCR-005a | [png/ClubSelect.png](png/ClubSelect.png) | [source/ClubSelect.dc.html](source/ClubSelect.dc.html) |

한눈에 보기: [overview.png](overview.png)

## 무엇이 바뀌나 (뼈대·문구·영역 순서는 그대로)
1. **바탕 아이보리, 카드 흰색 + 1px 헤어라인**(`line`). 그림자는 화면의 주인공 카드 1개에만(`shadow.float` 약하게).
2. **포레스트 그린(`brand`)은 화면당 주요 행동 1개**. 홈은 "다음 일정" 카드 전체를 brand 면으로 칠하고 그 안의 [참석]을 아이보리 버튼으로.
3. **브라스(`accent`)는 성장·영예에만**: 레벨 링·레벨 배지·1위 순위 숫자·XP 문구·공지 배지 테두리. 다른 곳에 쓰지 않는다.
4. **섹션 라벨**: 12px, 자간 0.14em, `inkMuted`, 대문자형(예: `NEXT ROUND`, `2026 시즌 · 필드 핸디`). 카드 제목 대신 쓴다.
5. **숫자**: 고정폭 숫자(`fontVariant: ['tabular-nums']`), 굵게. 큰 숫자(타수·순위·참석 수)는 `score`/`display` 크기.
6. **목록 행**: 카드 안 행 구분은 `line`보다 옅은 #EFEBE2 1px(새 토큰 `lineSoft` 추가 가능), 행 높이 52 이상.
7. **내 순위 카드(랭킹)**: `ink` 면(짙은 녹흑) + 아이보리 글자 + 브라스 레벨 링. 랭킹 화면에서만.
8. **골프 스코어카드 마크**: 버디 ○(brand 선) · 이글 ◎ · 파 표시 없음 · 보기 □(accent 선) · 더블 이상 ■(진한 갈색 #5C4A2A 면 + 흰 숫자). 범례를 표 아래에 둔다. 색과 모양을 함께.
9. **클럽 선택**: 클럽마다 색 사각 엠블럼(클럽 테마 색), 마지막에 쓴 클럽은 brand 1.5px 테두리 + "최근" 배지, 아래 줄에 다음 일정 + 확인할 것 배지(미응답=warning-soft, 가입 신청=accent-soft).

## 토큰 (light) — `docs/design/tokens.ts`에 반영됨
| 토큰 | 이전 | 새 값 | 비고 |
|---|---|---|---|
| bg | #f6f8f6 | **#f7f5f0** | 아이보리 |
| surfaceAlt | #eaf2ec | **#f2eee5** | 표 머리·세그먼트 바탕 |
| inkMuted | #56645d | **#5f675f** | 흰 5.85:1, 아이보리 5.37:1 |
| line | #d5ddd8 | **#e6e1d6** | 헤어라인 |
| lineStrong | #7e8e85 | **#7a8079** | 컨트롤 테두리 흰 4.05:1 |
| brand / brandText | #1e7a4c / #17663f | **#1f5c45** | 흰 위 7.85:1 |
| brandSoft | #ddf0e4 | **#e7f1ea** | brand 글자 6.79:1 |
| accent / onAccent | #f2b01e / #16211c | **#87672c / #ffffff** | 브라스. 흰 글자 5.24:1 (캔버스의 #9A7536은 대비 부족이라 토큰 값이 이긴다) |
| success | #2e7d32 | **#1f7a55** | |
| warning | #a65400 | **#9a3f1c** | 마감·미응답 |
| warningSoft / onWarningSoft | #fff1d6 / #7a4300 | **#f8eae2 / #7a2f12** | |
| danger | #c62828 | **#b4372a** | |

- 다크 값은 이번에 바꾸지 않는다(파일럿 동안 라이트 고정).
- 글자 크기 토큰(body 17 등)은 **유지**한다. 캔버스는 웹 폰트(Noto Sans KR·Inter)와 15px로 그렸지만 앱은 Pretendard·기존 크기 그대로, 위계(굵기·색·여백)만 맞춘다. 40~60대 가독성 우선.
- 반경: 주인공 카드 22, 일반 카드 18, 버튼 14 → 기존 `radius.lg(24)·md(14)`에 `radius.card = 18` 하나 추가 허용.
