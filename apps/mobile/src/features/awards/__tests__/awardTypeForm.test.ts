import {
  DEFAULT_AWARD_CRITERIA,
  DEFAULT_AWARD_DEDUPE,
  criteriaDedupeToDraft,
  defaultAwardFormDraft,
  draftToCriteria,
  draftToDedupe,
  parseAwardCriteriaJson,
  parseAwardDedupeJson,
} from '../awardTypeForm';

describe('awardTypeForm (SCR-436, FR-H01·H02)', () => {
  it('기본 기준·중복 방지를 기존 스키마로 왕복한다', () => {
    const draft = defaultAwardFormDraft();
    expect(draftToCriteria('rank', draft)).toEqual(DEFAULT_AWARD_CRITERIA);
    expect(draftToDedupe(draft)).toEqual(DEFAULT_AWARD_DEDUPE);
  });

  it('순위·기록·수동 기준을 기존 키로 저장한다', () => {
    const rank = criteriaDedupeToDraft({ metric: 'gross', rank: 2 }, { max_per_event: 1 });
    expect(draftToCriteria('rank', rank)).toEqual({ metric: 'gross', rank: 2 });

    const stat = criteriaDedupeToDraft({ stat: 'birdies', order: 'desc' }, {});
    expect(draftToCriteria('stat', stat)).toEqual({ stat: 'birdies', order: 'desc' });

    expect(draftToCriteria('manual', defaultAwardFormDraft())).toEqual({});
  });

  it('중복 방지 인원·기간·묶음·연간 횟수를 기존 키로 저장한다', () => {
    const draft = criteriaDedupeToDraft(
      DEFAULT_AWARD_CRITERIA,
      {
        max_per_event: 1,
        same_award_cooldown: { unit: 'months', value: 6 },
        group_once_per_event: true,
        max_per_year: 2,
      },
    );
    expect(draftToDedupe(draft)).toEqual({
      max_per_event: 1,
      same_award_cooldown: { unit: 'months', value: 6 },
      group_once_per_event: true,
      max_per_year: 2,
    });
  });

  it('순위가 없거나 재수상 기간 숫자가 없으면 거부한다', () => {
    const draft = defaultAwardFormDraft();
    expect(() => draftToCriteria('rank', { ...draft, rank: '' })).toThrow();
    expect(() =>
      draftToDedupe({ ...draft, cooldownOn: true, cooldownUnit: 'months', cooldownValue: '' }),
    ).toThrow();
  });

  it('JSON은 기존 스키마만 통과시킨다', () => {
    expect(parseAwardCriteriaJson('rank', '{"metric":"net","rank":1}')).toEqual({
      metric: 'net',
      rank: 1,
    });
    expect(parseAwardDedupeJson('{"max_per_event":1}')).toEqual({ max_per_event: 1 });
    expect(() => parseAwardCriteriaJson('rank', '{"metric":"scratch","rank":1}')).toThrow();
    expect(() => parseAwardDedupeJson('{')).toThrow();
  });
});
