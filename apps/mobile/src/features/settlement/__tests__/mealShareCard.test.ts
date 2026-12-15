import {
  buildMealShareCardModel,
  buildMealShareText,
  mealShareItems,
} from '../mealShareCard';

const labels = {
  subtitle: '식사 인원 요약',
  sectionHeading: '항목별 인원',
  members: (n: number) => `회원 ${n}명`,
  guests: (n: number) => `게스트 ${n}명`,
  totalHeads: (n: number) => `합 ${n}명`,
  footer: '클럽업트리',
  kindLabel: (k: string) =>
    ({ round: '라운드', lunch: '점심', dinner: '저녁', other: '기타' }[k] ?? k),
};

describe('mealShareCard (CLU-186 PR6)', () => {
  it('라운드를 빼고 점심·저녁만 공유한다', () => {
    const items = mealShareItems([
      { title: '라운드', kind: 'round', memberCount: 12, guestCount: 0 },
      { title: '저녁', kind: 'dinner', memberCount: 8, guestCount: 2 },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]?.title).toBe('저녁');
  });

  it('공유 글에 회원·게스트 수를 넣는다', () => {
    const text = buildMealShareText(
      '굿샷',
      '12월 월례회',
      [
        { title: '저녁', kind: 'dinner', memberCount: 8, guestCount: 2 },
        { title: '점심', kind: 'lunch', memberCount: 5, guestCount: 0 },
      ],
      labels,
    );
    expect(text).toContain('굿샷');
    expect(text).toContain('저녁');
    expect(text).toContain('회원 8명');
    expect(text).toContain('게스트 2명');
    expect(text).toContain('점심');
  });

  it('카드 모델 줄에 인원 요약을 넣는다', () => {
    const model = buildMealShareCardModel(
      '굿샷',
      '12월 월례회',
      [{ title: '저녁', kind: 'dinner', memberCount: 8, guestCount: 2 }],
      labels,
    );
    expect(model.sections[0]?.rows[0]).toMatchObject({
      name: '저녁',
      value: '회원 8명 · 게스트 2명',
    });
  });
});
