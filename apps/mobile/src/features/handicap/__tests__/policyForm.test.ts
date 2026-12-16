import {
  DEFAULT_HANDICAP_RULES,
  draftsToRules,
  emptyRuleDraft,
  parseHandicapRulesJson,
  rulesToDrafts,
} from '../policyForm';

describe('policyForm (SCR-435, FR-B16)', () => {
  it('기본 규칙을 기존 스키마로 왕복한다', () => {
    const drafts = rulesToDrafts(DEFAULT_HANDICAP_RULES);
    expect(draftsToRules(drafts)).toEqual(DEFAULT_HANDICAP_RULES);
  });

  it('나이·성별·태그 조건을 기존 when 키로 저장한다', () => {
    const drafts = rulesToDrafts([
      {
        id: 'mix',
        label: '시니어 여성',
        when: { age_gte: 60, age_lt: 70, gender: 'female', tag: '시니어' },
        adjust: { op: 'add', value: 3 },
      },
    ]);
    expect(draftsToRules(drafts)).toEqual([
      {
        id: 'mix',
        label: '시니어 여성',
        when: { age_gte: 60, age_lt: 70, gender: 'female', tag: '시니어' },
        adjust: { op: 'add', value: 3 },
      },
    ]);
  });

  it('조건이 없거나 타수가 숫자가 아니면 거부한다', () => {
    const empty = emptyRuleDraft([]);
    expect(() => draftsToRules([{ ...empty, label: '빈 조건', value: '2' }])).toThrow();
    expect(() =>
      draftsToRules([{ ...empty, label: '숫자 아님', ageGte: '60', value: '둘' }]),
    ).toThrow();
  });

  it('JSON은 기존 스키마만 통과시킨다', () => {
    expect(parseHandicapRulesJson(JSON.stringify(DEFAULT_HANDICAP_RULES))).toEqual(
      DEFAULT_HANDICAP_RULES,
    );
    expect(() => parseHandicapRulesJson('{')).toThrow();
    expect(() =>
      parseHandicapRulesJson(JSON.stringify([{ id: 'x', label: 'x', when: {}, adjust: { op: 'add', value: 1 } }])),
    ).toThrow();
  });
});
