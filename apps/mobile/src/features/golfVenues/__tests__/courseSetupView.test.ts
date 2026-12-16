import {
  canSaveCourseSetup,
  courseSetupParTotal,
  courseSetupSavePayload,
  initCourseSetupDraft,
  setHoleHandicap,
  setHolePar,
} from '../courseSetupView';

describe('courseSetupView (CLU-203)', () => {
  it('파가 없으면 기본 파4로 초안을 만든다', () => {
    const draft = initCourseSetupDraft({ holes: 9, holePars: null, source: null });
    expect(draft.holes).toBe(9);
    expect(draft.holePars).toEqual([4, 4, 4, 4, 4, 4, 4, 4, 4]);
    expect(draft.source).toBe('master_unverified');
    expect(courseSetupParTotal(draft)).toBe(36);
  });

  it('파·핸디를 바꾸고 저장 페이로드를 만든다', () => {
    let draft = initCourseSetupDraft({
      holes: 9,
      holePars: [4, 4, 4, 4, 4, 4, 4, 4, 4],
      source: 'master_verified',
    });
    draft = setHolePar(draft, 0, 3);
    draft = setHolePar(draft, 2, 6);
    draft = setHoleHandicap(draft, 0, 5);
    expect(canSaveCourseSetup(draft)).toBe(false); // 핸디 일부만
    draft = setHoleHandicap(draft, 1, 1);
    draft = setHoleHandicap(draft, 2, 2);
    draft = setHoleHandicap(draft, 3, 3);
    draft = setHoleHandicap(draft, 4, 4);
    draft = setHoleHandicap(draft, 5, 6);
    draft = setHoleHandicap(draft, 6, 7);
    draft = setHoleHandicap(draft, 7, 8);
    draft = setHoleHandicap(draft, 8, 9);
    expect(canSaveCourseSetup(draft)).toBe(true);
    expect(courseSetupSavePayload(draft)).toEqual({
      holePars: [3, 4, 6, 4, 4, 4, 4, 4, 4],
      holeHandicaps: [5, 1, 2, 3, 4, 6, 7, 8, 9],
      par: 37,
    });
  });

  it('핸디를 전부 비우면 null로 저장한다', () => {
    const draft = initCourseSetupDraft({
      holes: 9,
      holePars: [3, 4, 5, 4, 3, 4, 5, 4, 4],
      holeHandicaps: null,
      source: 'club_override',
    });
    expect(draft.source).toBe('club_override');
    expect(canSaveCourseSetup(draft)).toBe(true);
    expect(courseSetupSavePayload(draft).holeHandicaps).toBeNull();
  });
});
