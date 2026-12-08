# ClubUpTree (클럽업트리)

동호회의 기록이 자라는 나무. 생활체육 동호회(1차: 골프·족구)의 일정·출석·회비·경기기록·랭킹·성장을 한 앱에 모은다.

- 파일럿: 위시티 자이 굿샷(골프), 위시티 족구 동호회
- 스택: Expo(React Native / **PWA 웹앱 우선**, ADR-07) + Supabase + Cloudflare R2, 소개·착지는 Next.js
- 모노레포: `apps/*`, `packages/*` (pnpm workspaces)
- 작업 방식: 설계 문서(`docs/`) → Cursor 구현 → Codex 테스트

## 문서
| 문서 | 내용 |
|---|---|
| [AGENTS.md](AGENTS.md) | Cursor·Codex 공통 작업 규칙 (먼저 읽기) |
| [docs/00_ROADMAP.md](docs/00_ROADMAP.md) | 전체 단계와 진행 상태 |
| [docs/01_PRD.md](docs/01_PRD.md) | 제품 요구사항 (FR-xxx) |
| [docs/02_IA_USER_FLOWS.md](docs/02_IA_USER_FLOWS.md) | 화면 목록·사용자 흐름·웹 페이지 (SCR, FLOW, WEB) |
| [docs/03_ARCHITECTURE.md](docs/03_ARCHITECTURE.md) | 시스템 구조·스토리지·결제·배포 |
| [docs/04_DATA_MODEL.md](docs/04_DATA_MODEL.md) | DB 스키마·RLS·레이팅 공식 |
| [docs/05_API.md](docs/05_API.md) | RPC·Edge Function 명세 |
| [docs/06_DESIGN_SYSTEM.md](docs/06_DESIGN_SYSTEM.md) | 디자인 시스템·컴포넌트·화면 디자인 |
| [docs/07_BACKLOG.md](docs/07_BACKLOG.md) | 개발 티켓 (T-xxx) |
| [docs/08_TEST_PLAN.md](docs/08_TEST_PLAN.md) | 테스트 계획 (TC-xxx, Codex용) |
| [docs/09_PILOT_PLAYBOOK.md](docs/09_PILOT_PLAYBOOK.md) | 파일럿 운영 안내 (일정·안내문·FAQ·피드백) |
| [docs/design/mockups/IMPLEMENTATION_GUIDE.md](docs/design/mockups/IMPLEMENTATION_GUIDE.md) | 목업 → 코드 구현 지시서 (화면 티켓 필수) |

디자인: [화면 목업 10개](docs/design/mockups/README.md) · [디자인 시스템](docs/design/design-system/README.md) (원본은 Claude 디자인 캔버스)

![회원 화면](docs/design/mockups/overview-member.png)
