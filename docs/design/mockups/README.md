# 핵심 화면 목업 (10개)

원본: **ClubUpTree 핵심 화면 디자인** 캔버스 (https://claude.ai/artifact/Gbp13YwpgRzqnMmj2u4AH4)
화면 크기 390×844 (이미지는 2배 해상도 780×1688), 라이트 테마

| 화면 | 화면 ID | 이미지 | 소스 |
|---|---|---|---|
| 홈 · 클럽 홈 | SCR-101 | [png/Main.png](png/Main.png) | [source/Main.dc.html](source/Main.dc.html) |
| 일정 상세 · 참석 응답 | SCR-102 | [png/EventDetail.png](png/EventDetail.png) | [source/EventDetail.dc.html](source/EventDetail.dc.html) |
| 기록 탭 · 확인 요청함 | SCR-201 | [png/Record.png](png/Record.png) | [source/Record.dc.html](source/Record.dc.html) |
| 랭킹 | SCR-301 | [png/Ranking.png](png/Ranking.png) | [source/Ranking.dc.html](source/Ranking.dc.html) |
| 규칙 검색 | SCR-411 | [png/Rules.png](png/Rules.png) | [source/Rules.dc.html](source/Rules.dc.html) |
| 족구 경기 입력 | SCR-202 | [png/JokguInput.png](png/JokguInput.png) | [source/JokguInput.dc.html](source/JokguInput.dc.html) |
| 골프 라운드 입력 | SCR-203 | [png/GolfInput.png](png/GolfInput.png) | [source/GolfInput.dc.html](source/GolfInput.dc.html) |
| 편짜기 · 수동 | SCR-205 | [png/Teams.png](png/Teams.png) | [source/Teams.dc.html](source/Teams.dc.html) |
| 앨범 · 업로드·용량 | SCR-420 | [png/Album.png](png/Album.png) | [source/Album.dc.html](source/Album.dc.html) |
| 클럽 홈 편집 | SCR-106 | [png/HomeEdit.png](png/HomeEdit.png) | [source/HomeEdit.dc.html](source/HomeEdit.dc.html) |

한눈에 보기: [회원 화면 5개](overview-member.png) · [입력·운영진 화면 5개](overview-input-admin.png)

## 구현할 때 (Cursor)
- **이미지는 레이아웃·위계·문구의 기준**이다. 색·글자·간격 값은 이미지에서 재지 말고 `docs/design/tokens.ts`를 쓴다.
- `source/*.dc.html`은 디자인 캔버스 전용 형식(`{{값}}`, `<sc-for>`, `<sc-if>` 템플릿)이라 브라우저에서 그대로 열리지 않는다. 구조·문구·접근성 라벨 참고용으로만 읽는다. 코드로 복사하지 않는다.
- 화면에 있는 회원 이름·점수·날짜는 예시 데이터다.
- 사진은 자리표시다. 다크 테마·영어 화면은 아직 그리지 않았다(06_DESIGN_SYSTEM 5장).
- 이미지는 캔버스 소스를 렌더링한 것으로, 디자인 앱의 글꼴 대신 Noto Sans KR로 그려졌다. 실제 앱 글꼴은 Pretendard다.
