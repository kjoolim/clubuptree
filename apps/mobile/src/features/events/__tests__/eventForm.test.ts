import {
  buildEventInput,
  emptyForm,
  formFromEvent,
  nextActionAfterSave,
  withGolfVenue,
  withKind,
  withPlace,
  withStartTime,
  type EventForm,
} from '../eventForm';
import { emptyRepeat } from '../repeatForm';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const MEMBER = 'b2222222-2222-4222-8222-222222222222';
const TZ = 'Asia/Seoul';
// 2026-12-10 09:30 KST
const NOW = new Date('2026-12-10T00:30:00.000Z');

function form(patch: Partial<EventForm> = {}): EventForm {
  return {
    ...emptyForm(NOW, TZ),
    title: '12월 월례회',
    startDate: '2026-12-19',
    startTime: '07:00',
    endTime: '12:30',
    teeTime: '07:00',
    ...patch,
  };
}

const opts = { clubId: CLUB, sport: 'golf' as const, timeZone: TZ, now: NOW };

describe('eventForm (T-020a)', () => {
  it('빈 폼: 다음 정각 시작, 끝 = 시작+3시간, 마감 = 전날 오후 6시, 티타임 = 시작', () => {
    const f = emptyForm(NOW, TZ);
    expect(f).toMatchObject({
      startDate: '2026-12-10',
      startTime: '10:00',
      endTime: '13:00',
      deadlinePreset: 'dayBefore18',
      teeTime: '10:00',
      kind: 'regular',
    });
  });

  it('자정을 넘는 기본 끝 시간은 비워 둔다', () => {
    expect(emptyForm(new Date('2026-12-10T12:30:00.000Z'), TZ).endTime).toBe('');
  });

  it('시작 시간을 바꾸면 기본값인 끝·티타임이 따라간다', () => {
    const f = withStartTime(emptyForm(NOW, TZ), '07:00');
    expect(f).toMatchObject({ startTime: '07:00', endTime: '10:00', teeTime: '07:00' });
  });

  it('직접 고친 끝·티타임은 시작을 바꿔도 그대로다', () => {
    const f = withStartTime({ ...emptyForm(NOW, TZ), endTime: '15:30', teeTime: '10:12' }, '08:00');
    expect(f).toMatchObject({ startTime: '08:00', endTime: '15:30', teeTime: '10:12' });
  });

  it('월례회를 Asia/Seoul 기준으로 UTC 입력으로 바꾼다', () => {
    const r = buildEventInput(
      form({
        kind: 'tournament',
        placeName: '자이 CC',
        placeUrl: 'https://map.naver.com/p/1',
        capacity: '24',
        roundKind: 'field',
        courseName: '동·서 코스',
        teeTime: '07:12',
        facilitatorIds: [MEMBER],
      }),
      opts,
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.input).toMatchObject({
      club_id: CLUB,
      kind: 'tournament',
      starts_at: '2026-12-18T22:00:00.000Z',
      ends_at: '2026-12-19T03:30:00.000Z',
      rsvp_deadline: '2026-12-18T09:00:00.000Z',
      place_url: 'https://map.naver.com/p/1',
      capacity: 24,
      round_kind: 'field',
      course_name: '동·서 코스',
      tee_time: '2026-12-18T22:12:00.000Z',
      facilitator_ids: [MEMBER],
    });
    expect(r.input.id).toBeUndefined();
  });

  it('응답 마감 빠른 선택: 당일 오전 9시', () => {
    const r = buildEventInput(form({ startTime: '19:00', endTime: '', deadlinePreset: 'sameDay09' }), opts);
    if (!r.ok) throw new Error(r.error);
    expect(r.input.rsvp_deadline).toBe('2026-12-19T00:00:00.000Z');
  });

  it('응답 마감 직접 선택, 비우면 마감 없음', () => {
    const custom = buildEventInput(
      form({ deadlinePreset: 'custom', deadlineDate: '2026-12-17', deadlineTime: '21:00' }),
      opts,
    );
    if (!custom.ok) throw new Error(custom.error);
    expect(custom.input.rsvp_deadline).toBe('2026-12-17T12:00:00.000Z');
    const none = buildEventInput(form({ deadlinePreset: 'custom' }), opts);
    if (!none.ok) throw new Error(none.error);
    expect(none.input.rsvp_deadline).toBeNull();
  });

  it('마감이 시작 이후면 오류', () => {
    expect(buildEventInput(form({ deadlinePreset: 'sameDay09' }), opts)).toEqual({
      ok: false,
      error: 'deadline',
    });
    expect(
      buildEventInput(
        form({ deadlinePreset: 'custom', deadlineDate: '2026-12-19', deadlineTime: '08:00' }),
        opts,
      ),
    ).toEqual({ ok: false, error: 'deadline' });
  });

  it('새 일정의 마감이 이미 지났으면 오류(수정은 허용)', () => {
    const tomorrow = form({ startDate: '2026-12-10', startTime: '20:00', endTime: '' });
    expect(buildEventInput(tomorrow, opts)).toEqual({ ok: false, error: 'deadlinePast' });
    expect(
      buildEventInput(tomorrow, { ...opts, id: 'e1111111-1111-4111-8111-111111111111' }).ok,
    ).toBe(true);
  });

  it('족구 클럽은 골프 라운드 정보를 보내지 않는다', () => {
    const r = buildEventInput(form({ roundKind: 'field', courseName: 'x' }), {
      ...opts,
      sport: 'jokgu',
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.input).toMatchObject({ round_kind: null, course_name: null, tee_time: null });
  });

  it('반복은 create_series로 따로 보내므로 단일 일정 입력에는 recurrence가 없다', () => {
    const repeat = { ...emptyRepeat, freq: 'monthly' as const };
    const create = buildEventInput(form({ repeat }), opts);
    if (!create.ok) throw new Error(create.error);
    expect(create.input).not.toHaveProperty('recurrence');
    const edit = buildEventInput(form({ repeat }), {
      ...opts,
      id: 'e1111111-1111-4111-8111-111111111111',
    });
    if (!edit.ok) throw new Error(edit.error);
    expect(edit.input.id).toBe('e1111111-1111-4111-8111-111111111111');
  });

  it('수정 폼은 반복을 비워 둔다', () => {
    const f = formFromEvent(
      {
        id: 'e1111111-1111-4111-8111-111111111111',
        club_id: CLUB,
        kind: 'regular',
        title: 't',
        starts_at: '2026-12-18T22:00:00.000Z',
        ends_at: null,
        place_id: null,
        place_name: null,
        place_url: null,
        capacity: null,
        rsvp_deadline: null,
        round_kind: null,
        course_name: null,
        tee_time: null,
        series_id: null,
        overridden: [],
        cancelled_at: null,
        facilitator_ids: [],
      },
      TZ,
    );
    expect(f.repeat).toEqual(emptyRepeat);
  });

  it.each([
    [{ title: '  ' }, 'title'],
    [{ startDate: '' }, 'start'],
    [{ startTime: '' }, 'start'],
    [{ endTime: '06:00' }, 'endTime'],
    [{ deadlinePreset: 'custom', deadlineDate: '2026-12-17', deadlineTime: '' }, 'deadline'],
    [{ placeUrl: 'map.naver.com' }, 'placeUrl'],
    [{ capacity: '0' }, 'capacity'],
    [{ capacity: '1.5' }, 'capacity'],
  ] as const)('잘못된 입력 %o → %s 오류', (patch, error) => {
    expect(buildEventInput(form(patch as Partial<EventForm>), opts)).toEqual({ ok: false, error });
  });

  it('비운 항목은 null로 보낸다', () => {
    const r = buildEventInput(
      form({ endTime: '', capacity: '', placeName: ' ', placeUrl: '', teeTime: '' }),
      opts,
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.input).toMatchObject({
      ends_at: null,
      capacity: null,
      place_name: null,
      place_url: null,
      tee_time: null,
    });
  });

  it('저장된 일정을 폼으로 되돌리고 마감 빠른 선택을 알아본다', () => {
    const base = {
      id: 'e1111111-1111-4111-8111-111111111111',
      club_id: CLUB,
      kind: 'tournament' as const,
      title: '월례회',
      starts_at: '2026-12-18T22:00:00.000Z',
      ends_at: '2026-12-19T03:00:00.000Z',
      place_id: null,
      place_name: null,
      place_url: null,
      capacity: null,
      rsvp_deadline: '2026-12-18T09:00:00.000Z',
      round_kind: 'screen' as const,
      course_name: '골프존',
      tee_time: '2026-12-18T22:10:00.000Z',
      series_id: null,
      overridden: [],
      cancelled_at: null,
      facilitator_ids: [MEMBER],
    };
    expect(formFromEvent(base, TZ)).toMatchObject({
      kind: 'tournament',
      startDate: '2026-12-19',
      startTime: '07:00',
      endTime: '12:00',
      deadlinePreset: 'dayBefore18',
      capacity: '',
      roundKind: 'screen',
      courseName: '골프존',
      teeTime: '07:10',
      facilitatorIds: [MEMBER],
    });
    expect(
      formFromEvent({ ...base, rsvp_deadline: '2026-12-17T11:00:00.000Z' }, TZ),
    ).toMatchObject({ deadlinePreset: 'custom', deadlineDate: '2026-12-17', deadlineTime: '20:00' });
    expect(formFromEvent({ ...base, rsvp_deadline: null }, TZ)).toMatchObject({
      deadlinePreset: 'custom',
      deadlineDate: '',
      deadlineTime: '',
    });
  });

  it('저장 후 다음 행동: 골프는 조편성, 족구는 편짜기, 친목은 없음', () => {
    expect(nextActionAfterSave('tournament', 'golf')).toBe('groups');
    expect(nextActionAfterSave('regular', 'jokgu')).toBe('teams');
    expect(nextActionAfterSave('social', 'golf')).toBeNull();
  });
});

describe('월례회·장소 기본값 (SCR-403)', () => {
  it('월례회를 고르면 반복이 매월·1년으로 채워진다', () => {
    const f = withKind(emptyForm(NOW, TZ), 'tournament');
    expect(f.kind).toBe('tournament');
    expect(f.repeat).toMatchObject({ freq: 'monthly', end: 'year', monthly: 'nthWeekday' });
  });

  it('이미 반복을 고른 뒤에는 월례회로 바꿔도 반복을 덮지 않는다', () => {
    const weekly = {
      ...emptyForm(NOW, TZ),
      repeat: { ...emptyRepeat, freq: 'weekly' as const, byDay: [6 as const] },
    };
    expect(withKind(weekly, 'tournament').repeat.freq).toBe('weekly');
  });

  it('골프장이 연결된 장소를 고르면 코스·라운드 종류를 채운다', () => {
    const f = withPlace(emptyForm(NOW, TZ), {
      id: 'p1',
      name: '솔빛CC',
      map_url: 'https://map.example/sol',
      course_labels: ['OUT', 'IN'],
      golf_venue_id: 'v1',
    });
    expect(f).toMatchObject({
      placeId: 'p1',
      placeName: '솔빛CC',
      placeUrl: 'https://map.example/sol',
      courseName: '솔빛CC · OUT/IN',
      roundKind: 'field',
    });
  });

  it('코스 이름이 이미 있으면 장소의 코스로 덮지 않는다', () => {
    const f = withPlace(
      { ...emptyForm(NOW, TZ), courseName: '직접 적은 코스', roundKind: 'screen' },
      {
        id: 'p1',
        name: '솔빛CC',
        map_url: null,
        course_labels: ['OUT', 'IN'],
        golf_venue_id: 'v1',
      },
    );
    expect(f.courseName).toBe('직접 적은 코스');
    expect(f.roundKind).toBe('screen');
  });
});

describe('골프장 고르기 → 일정 (FR-B28 ④, SCR-438a)', () => {
  const venue = { kind: 'field' as const, name: '솔빛레이크CC', mapUrl: 'https://map.kakao.com/?q=sol' };

  it('코스 이름 복사본·라운드 종류를 넣고, 장소가 비어 있으면 골프장 이름·지도 링크도 채운다', () => {
    const f = withGolfVenue(emptyForm(NOW, TZ), venue, '솔빛레이크CC · 레이크/밸리');
    expect(f).toMatchObject({
      courseName: '솔빛레이크CC · 레이크/밸리',
      roundKind: 'field',
      placeId: null,
      placeName: '솔빛레이크CC',
      placeUrl: 'https://map.kakao.com/?q=sol',
    });
  });

  it('저장 장소를 골랐거나 장소 이름을 이미 썼으면 장소는 그대로', () => {
    const saved = { ...emptyForm(NOW, TZ), placeId: 'p1', placeName: '레이크우드CC', placeUrl: '' };
    expect(withGolfVenue(saved, venue, '솔빛레이크CC')).toMatchObject({
      placeId: 'p1',
      placeName: '레이크우드CC',
      placeUrl: '',
    });
    const typed = { ...emptyForm(NOW, TZ), placeName: '동네 골프장', placeUrl: 'https://x.y' };
    expect(withGolfVenue(typed, venue, '솔빛레이크CC')).toMatchObject({
      placeName: '동네 골프장',
      placeUrl: 'https://x.y',
    });
  });

  it('코스 이름은 80자까지', () => {
    expect(withGolfVenue(emptyForm(NOW, TZ), venue, '가'.repeat(100)).courseName).toHaveLength(80);
  });
});
