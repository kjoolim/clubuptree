# ClubUpTree (클럽업트리) 개발 로드맵

> 동호회 운영 OS + 검증된 경기기록·랭킹 + 성장형 아이템을 하나로 묶은 생활체육 클럽 앱
> 1차 목표: 한국 런칭 + 파일럿 2곳 (위시티 자이 굿샷 골프 동호회, 위시티 족구 동호회)
> 확장 목표: 다국어·다통화로 해외에서도 쓸 수 있는 구조

## 출시 형태
- **1차 파일럿: 웹앱(PWA)** — 같은 Expo 코드의 웹 빌드, 카톡 링크로 설치 없이 사용
- **2차: iOS·Android 네이티브** — 파일럿 검증 후 같은 코드로 스토어 출시 (PRD 4.3, 백로그 M10)

## 작업 흐름

```
[Claude] 명세·설계·디자인 → docs/*.md, design/*  
      ↓ (repo에 커밋)
[Cursor] docs를 컨텍스트로 구현 (AGENTS.md / .cursor/rules 참조)
      ↓
[Codex] 테스트 계획서 기반 테스트 작성·실행·리그레션
      ↓
파일럿 동호회 베타 → 피드백 → 다음 스프린트
```

## 단계별 산출물

| 단계 | 산출물 | 상태 |
|---|---|---|
| 1. 제품 정의 | `01_PRD.md` (비전, 범위, 기능 요구사항, 종목 규칙, KPI) | ✅ v0.4 |
| 2. 사용자 흐름·정보구조 | `02_IA_USER_FLOWS.md` (화면 목록, 탭 구조, 핵심 플로우, 웹 페이지 목록) | ✅ v0.2 |
| 3. 기술 설계 | `03_ARCHITECTURE.md`, `04_DATA_MODEL.md` (Supabase 스키마, RLS, 레이팅 알고리즘), `05_API.md` | ✅ v0.1 |
| 4. UI/UX 디자인 | `06_DESIGN_SYSTEM.md` (토큰·컴포넌트), 핵심 화면 10개 목업 | ✅ v0.1 |
| 5. 개발 지시서 | `AGENTS.md`, `.cursor/rules/*.mdc`, `07_BACKLOG.md` (Cursor용 작업 단위 티켓) | ✅ v0.1 |
| 6. 테스트 | `08_TEST_PLAN.md` (Codex용 단위·통합·E2E 시나리오, 레이팅 계산 검증 케이스) | ✅ v0.1 |
| 7. 파일럿 운영 | `09_PILOT_PLAYBOOK.md` (동호회 온보딩, 카톡방 전환 안내문) | ✅ v0.1 |

## 기술 스택 (확정)

- 앱: Expo (React Native) + TypeScript, Expo Router
- 백엔드: Supabase (Postgres, Auth, Realtime, Edge Functions, Storage)
- 푸시: Expo Notifications
- 다국어: i18next (ko 기본, en 동시 지원)
- 테스트: Jest + React Native Testing Library, Maestro(E2E), pgTAP 또는 SQL 테스트(RLS·레이팅 함수)

## 일정 가이드 (예상)

| 주차 | 내용 |
|---|---|
| 1주 | 1~4단계 문서 완성 |
| 2~5주 | MVP 개발 (Cursor) + 테스트 (Codex) |
| 6주 | 파일럿 2개 동호회 베타 (웹앱 링크 배포) |
| 7~10주 | 피드백 반영, 웹앱 정식 공개, 전환 조건 충족 시 네이티브 스토어 출시 |
