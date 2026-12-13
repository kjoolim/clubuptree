import {
  ATTENDEE_PREVIEW,
  deadlineState,
  eventShareLandingUrl,
  eventShareText,
  eventShareUrl,
  initialOf,
  pairingAction,
  placeDetailLine,
  responseStatus,
  timeRangeLabel,
  visibleAttendees,
} from '../eventDetailView';

const TZ = 'Asia/Seoul';

describe('SCR-102 일정 상세 표시 규칙 (T-021a)', () => {
  it('같은 날 같은 오후면 끝 시각의 오후를 뺀다 (목업 "오후 3:00 – 6:00")', () => {
    expect(timeRangeLabel('2026-12-12T06:00:00Z', '2026-12-12T09:00:00Z', TZ, 'ko')).toBe(
      '12월 12일 (토) 오후 3:00 – 6:00',
    );
  });

  it('오전에서 오후로 넘어가면 둘 다 적고, 끝이 없으면 시작만', () => {
    expect(timeRangeLabel('2026-12-12T01:00:00Z', '2026-12-12T05:00:00Z', TZ, 'ko')).toBe(
      '12월 12일 (토) 오전 10:00 – 오후 2:00',
    );
    expect(timeRangeLabel('2026-12-12T01:00:00Z', null, TZ, 'ko')).toBe('12월 12일 (토) 오전 10:00');
  });

  it('다음 날에 끝나면 끝 날짜도 적는다', () => {
    expect(timeRangeLabel('2026-12-12T12:00:00Z', '2026-12-12T16:00:00Z', TZ, 'ko')).toBe(
      '12월 12일 (토) 오후 9:00 – 12월 13일 (일) 오전 1:00',
    );
  });

  it('응답 마감: 없으면 null, 지나면 closed', () => {
    const at = '2026-12-11T09:00:00Z';
    expect(deadlineState(null, 0, TZ, 'ko')).toBeNull();
    expect(deadlineState(at, Date.parse(at) - 1, TZ, 'ko')).toEqual({
      label: '12월 11일 (금) 오후 6:00',
      closed: false,
    });
    expect(deadlineState(at, Date.parse(at) + 1, TZ, 'ko')?.closed).toBe(true);
  });

  it('장소 자막: 코스·티오프를 한 줄로 묶는다 (T-211)', () => {
    expect(
      placeDetailLine({
        courseName: '솔빛CC',
        teeTime: '2026-12-12T22:30:00.000Z',
        tz: TZ,
        locale: 'ko',
        courseLabel: (name) => `코스 ${name}`,
        teeLabel: (time) => `티오프 ${time}`,
      }),
    ).toBe('코스 솔빛CC · 티오프 오전 7:30');
    expect(
      placeDetailLine({
        courseName: '솔빛레이크CC · 레이크/밸리',
        teeTime: null,
        tz: TZ,
        locale: 'ko',
        courseLabel: (name) => `코스 ${name}`,
        teeLabel: (time) => `티오프 ${time}`,
      }),
    ).toBe('코스 솔빛레이크CC · 레이크 OUT · 밸리 IN');
    expect(
      placeDetailLine({
        courseName: null,
        teeTime: null,
        tz: TZ,
        locale: 'ko',
        courseLabel: (n) => n,
        teeLabel: (t) => t,
      }),
    ).toBeNull();
  });

  it('편짜기·조편성 진입: 권한자는 하기, 회원은 확정 뒤에만 보기', () => {
    expect(pairingAction({ sport: 'golf', canPair: true, sheetStatus: null })).toEqual({
      labelKey: 'events.detail.groupsMake',
      path: 'groups',
    });
    expect(pairingAction({ sport: 'jokgu', canPair: true, sheetStatus: 'final' })).toEqual({
      labelKey: 'events.detail.teamsMake',
      path: 'teams',
    });
    expect(pairingAction({ sport: 'golf', canPair: false, sheetStatus: 'editing' })).toBeNull();
    expect(pairingAction({ sport: 'golf', canPair: false, sheetStatus: 'final' })).toEqual({
      labelKey: 'events.detail.groupsMine',
      path: 'groups',
    });
    expect(pairingAction({ sport: 'jokgu', canPair: false, sheetStatus: 'final' })).toEqual({
      labelKey: 'events.detail.teamsView',
      path: 'teams',
    });
    expect(pairingAction({ sport: undefined, canPair: true, sheetStatus: 'final' })).toBeNull();
    expect(pairingAction({ sport: 'badminton', canPair: true, sheetStatus: null })).toBeNull();
  });

  it('응답 결과 문장: 응답(+XP) > 대기 순번 > 마감', () => {
    expect(responseStatus('going', null, false)).toEqual({
      key: 'events.detail.status.going',
      params: { xp: 5 },
      tone: 'success',
    });
    expect(responseStatus('not_going', null, false)).toEqual({
      key: 'events.detail.status.not_going',
      params: { xp: 5 },
      tone: 'success',
    });
    expect(responseStatus('waitlist', 3, false)).toEqual({
      key: 'events.detail.status.waitlist',
      params: { pos: 3 },
      tone: 'warning',
    });
    expect(responseStatus(undefined, null, true)).toEqual({ key: 'events.detail.status.closed', tone: 'muted' });
    expect(responseStatus(undefined, null, false)).toBeNull();
  });

  it('참석자는 12명까지 보이고 나머지는 더 보기', () => {
    const list = Array.from({ length: 15 }, (_, i) => i);
    expect(visibleAttendees(list, false)).toEqual({ shown: list.slice(0, ATTENDEE_PREVIEW), more: 3 });
    expect(visibleAttendees(list, true)).toEqual({ shown: list, more: 0 });
    expect(visibleAttendees(list.slice(0, 12), false).more).toBe(0);
  });

  it('원 안 글자는 이름 첫 글자, 공유 글은 클럽·제목·일시·장소·링크', () => {
    expect(initialOf(' 이성민')).toBe('이');
    expect(initialOf('')).toBe('?');
    expect(eventShareLandingUrl('https://site.vercel.app/', 'evt-1')).toBe(
      'https://site.vercel.app/e/evt-1',
    );
    expect(eventShareUrl('https://site.vercel.app', 'https://app.test', 'evt-1')).toBe(
      'https://site.vercel.app/e/evt-1',
    );
    expect(eventShareUrl(null, 'https://app.test/', 'evt-1')).toBe('https://app.test/event/evt-1');
    expect(
      eventShareText({
        clubName: '굿샷',
        title: '토요일 정기 모임',
        when: '12월 12일 (토) 오후 3:00 – 6:00',
        place: '족구장 A',
        url: 'https://site.vercel.app/e/1',
        rsvpLine: '참석 응답은 여기서 해 주세요',
      }),
    ).toBe(
      '[굿샷] 토요일 정기 모임\n12월 12일 (토) 오후 3:00 – 6:00\n족구장 A\n\n참석 응답은 여기서 해 주세요\nhttps://site.vercel.app/e/1',
    );
  });
});
