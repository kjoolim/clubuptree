import {
  buildMealShareCardModel,
  buildMealShareText,
  buildSettlementResultShareText,
  buildSponsorNoticeText,
  filterMealShareItems,
  formatMealHeadcountLine,
  mealShareItems,
} from '../mealShareCard';

const mealLabels = {
  subtitle: '식사 인원 요약',
  sectionHeading: '항목별 인원',
  members: (n: number) => `회원 ${n}명`,
  guests: (n: number) => `게스트 ${n}명`,
  totalHeads: (n: number) => `합 ${n}명`,
  headsInline: (m: number, g: number, t: number) =>
    `회원 ${m}명 + 게스트 ${g}명 = ${t}명`,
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

  it('고른 항목만 남긴다', () => {
    const lunchId = 'a1090000-0000-4000-8000-000000000021';
    const dinnerId = 'a1090000-0000-4000-8000-000000000022';
    const filtered = filterMealShareItems(
      [
        {
          id: lunchId,
          title: '점심',
          kind: 'lunch',
          memberCount: 10,
          guestCount: 0,
        },
        {
          id: dinnerId,
          title: '저녁',
          kind: 'dinner',
          memberCount: 8,
          guestCount: 2,
        },
      ],
      [dinnerId],
    );
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.title).toBe('저녁');
  });

  it('인원 줄을 저녁 · 일시 · 식당 / 회원+게스트=합 형식으로 만든다', () => {
    const line = formatMealHeadcountLine(
      {
        title: '저녁',
        kind: 'dinner',
        memberCount: 14,
        guestCount: 2,
        whenLabel: '12/20 18:30',
        placeName: '○○식당',
      },
      mealLabels,
    );
    expect(line).toBe('저녁 · 12/20 18:30 · ○○식당 / 회원 14명 + 게스트 2명 = 16명');
  });

  it('공유 글에 회원·게스트 수를 넣는다', () => {
    const text = buildMealShareText(
      '굿샷',
      '12월 월례회',
      [
        {
          title: '저녁',
          kind: 'dinner',
          memberCount: 8,
          guestCount: 2,
          whenLabel: '12/15 19:00',
          placeName: '한우마을',
        },
      ],
      mealLabels,
    );
    expect(text).toContain('굿샷');
    expect(text).toContain('저녁 · 12/15 19:00 · 한우마을');
    expect(text).toContain('회원 8명 + 게스트 2명 = 10명');
  });

  it('카드 모델에 인원 요약을 넣는다', () => {
    const model = buildMealShareCardModel(
      '굿샷',
      '12월 월례회',
      [{ title: '저녁', kind: 'dinner', memberCount: 8, guestCount: 2 }],
      mealLabels,
    );
    expect(model.sections[0]?.rows[0]?.value).toContain('회원 8명');
  });

  it('찬조 공지 글에 찬조자·금액·항목을 넣는다', () => {
    const text = buildSponsorNoticeText(
      {
        clubName: '굿샷',
        eventTitle: '12월 월례회',
        itemTitle: '저녁',
        sponsorName: '김찬조',
        amountLabel: '100,000원',
      },
      {
        title: '찬조 안내',
        subtitle: '이번 식사 찬조',
        item: (n) => `항목 ${n}`,
        sponsor: (n) => `찬조 ${n}`,
        amount: (a) => `금액 ${a}`,
        footer: '클럽업트리',
      },
    );
    expect(text).toContain('김찬조');
    expect(text).toContain('100,000원');
    expect(text).toContain('저녁');
  });

  it('정산 결과 요약은 기본으로 개인 목록을 빼다', () => {
    const text = buildSettlementResultShareText(
      {
        clubName: '굿샷',
        eventTitle: '12월 월례회',
        itemTitle: '저녁',
        perPersonLabel: '12,000원',
        collectorName: '김운영',
        totalLabel: '48,000원',
        includePersonalList: false,
        personalLines: [{ name: '정현우', amountLabel: '12,000원' }],
      },
      {
        title: '정산 결과',
        subtitle: '요약',
        perPerson: (a) => `1인당 ${a}`,
        collector: (n) => `수금 ${n}`,
        total: (a) => `총액 ${a}`,
        personalHeading: '개인 금액',
        footer: '클럽업트리',
      },
    );
    expect(text).toContain('1인당 12,000원');
    expect(text).toContain('수금 김운영');
    expect(text).not.toContain('정현우');
  });
});
