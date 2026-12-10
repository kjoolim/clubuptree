import {
  atTimeOfDay,
  buildEventInput,
  emptyForm,
  formFromEvent,
  nextActionAfterSave,
  parseLocalDateTime,
  type EventForm,
} from '../eventForm';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const MEMBER = 'b2222222-2222-4222-8222-222222222222';

function form(patch: Partial<EventForm> = {}): EventForm {
  return {
    ...emptyForm(new Date(2026, 11, 10, 9, 30)),
    title: '12월 월례회',
    starts: '2026-12-19T07:00',
    ...patch,
  };
}

describe('eventForm (T-020a)', () => {
  it('빈 폼은 다음 정각 시작·2시간 뒤 종료·정기 모임이다', () => {
    const f = emptyForm(new Date(2026, 11, 10, 9, 30));
    expect(f.starts).toBe('2026-12-10T10:00');
    expect(f.endsTime).toBe('12:00');
    expect(f.kind).toBe('regular');
  });

  it('자정을 넘는 기본 종료는 비워 둔다', () => {
    expect(emptyForm(new Date(2026, 11, 10, 22, 30)).endsTime).toBe('');
  });

  it('월례회를 모든 항목과 함께 입력으로 바꾼다', () => {
    const r = buildEventInput(
      form({
        kind: 'tournament',
        endsTime: '12:30',
        deadline: '2026-12-18T20:00',
        placeName: '자이 CC',
        placeUrl: 'https://map.naver.com/p/1',
        capacity: '24',
        roundKind: 'field',
        courseName: '동·서 코스',
        teeTime: '07:12',
        facilitatorIds: [MEMBER],
      }),
      { clubId: CLUB, sport: 'golf' },
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.input).toMatchObject({
      club_id: CLUB,
      kind: 'tournament',
      starts_at: new Date(2026, 11, 19, 7, 0).toISOString(),
      ends_at: new Date(2026, 11, 19, 12, 30).toISOString(),
      rsvp_deadline: new Date(2026, 11, 18, 20, 0).toISOString(),
      place_url: 'https://map.naver.com/p/1',
      capacity: 24,
      round_kind: 'field',
      course_name: '동·서 코스',
      tee_time: new Date(2026, 11, 19, 7, 12).toISOString(),
      facilitator_ids: [MEMBER],
      recurrence: null,
    });
    expect(r.input.id).toBeUndefined();
  });

  it('족구 클럽은 골프 라운드 정보를 보내지 않는다', () => {
    const r = buildEventInput(form({ roundKind: 'field', courseName: 'x', teeTime: '07:00' }), {
      clubId: CLUB,
      sport: 'jokgu',
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.input).toMatchObject({ round_kind: null, course_name: null, tee_time: null });
  });

  it('매주 반복은 시작 요일로 RRULE을 만들고, 수정에서는 보내지 않는다', () => {
    const create = buildEventInput(form({ weekly: true }), { clubId: CLUB, sport: 'golf' });
    if (!create.ok) throw new Error(create.error);
    expect(create.input.recurrence).toBe('FREQ=WEEKLY;BYDAY=SA');
    const edit = buildEventInput(form({ weekly: true }), {
      clubId: CLUB,
      sport: 'golf',
      id: 'e1111111-1111-4111-8111-111111111111',
    });
    if (!edit.ok) throw new Error(edit.error);
    expect(edit.input.recurrence).toBeNull();
    expect(edit.input.id).toBe('e1111111-1111-4111-8111-111111111111');
  });

  it.each([
    [{ title: '  ' }, 'title'],
    [{ starts: '2026/12/19 07:00' }, 'starts'],
    [{ endsTime: '06:00' }, 'endsTime'],
    [{ endsTime: '25:00' }, 'endsTime'],
    [{ deadline: '2026-12-19T08:00' }, 'deadline'],
    [{ placeUrl: 'map.naver.com' }, 'placeUrl'],
    [{ capacity: '0' }, 'capacity'],
    [{ capacity: '1.5' }, 'capacity'],
    [{ teeTime: '7시' }, 'teeTime'],
  ] as const)('잘못된 입력 %o → %s 오류', (patch, error) => {
    expect(buildEventInput(form(patch), { clubId: CLUB, sport: 'golf' })).toEqual({
      ok: false,
      error,
    });
  });

  it('비운 항목은 null로 보낸다', () => {
    const r = buildEventInput(
      form({ endsTime: '', capacity: '', deadline: '', placeName: ' ', placeUrl: '' }),
      { clubId: CLUB, sport: 'golf' },
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.input).toMatchObject({
      ends_at: null,
      capacity: null,
      rsvp_deadline: null,
      place_name: null,
      place_url: null,
      tee_time: null,
    });
  });

  it('저장된 일정을 폼으로 되돌린다', () => {
    const starts = new Date(2026, 11, 19, 7, 0);
    const f = formFromEvent({
      id: 'e1111111-1111-4111-8111-111111111111',
      club_id: CLUB,
      kind: 'tournament',
      title: '월례회',
      starts_at: starts.toISOString(),
      ends_at: new Date(2026, 11, 19, 12, 0).toISOString(),
      place_name: null,
      place_url: null,
      capacity: null,
      rsvp_deadline: new Date(2026, 11, 18, 20, 0).toISOString(),
      round_kind: 'screen',
      course_name: '골프존',
      tee_time: new Date(2026, 11, 19, 7, 10).toISOString(),
      facilitator_ids: [MEMBER],
    });
    expect(f).toMatchObject({
      kind: 'tournament',
      starts: '2026-12-19T07:00',
      endsTime: '12:00',
      deadline: '2026-12-18T20:00',
      capacity: '',
      roundKind: 'screen',
      courseName: '골프존',
      teeTime: '07:10',
      facilitatorIds: [MEMBER],
    });
  });

  it('저장 후 다음 행동: 골프는 조편성, 족구는 편짜기, 친목은 없음', () => {
    expect(nextActionAfterSave('tournament', 'golf')).toBe('groups');
    expect(nextActionAfterSave('regular', 'jokgu')).toBe('teams');
    expect(nextActionAfterSave('social', 'golf')).toBeNull();
  });

  it('시각 파서 경계값', () => {
    expect(parseLocalDateTime('2026-13-40T99:99')).toBeNull();
    expect(atTimeOfDay(new Date(2026, 0, 1), '23:59')?.getMinutes()).toBe(59);
    expect(atTimeOfDay(new Date(2026, 0, 1), '24:00')).toBeNull();
  });
});
