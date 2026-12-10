import type { CardContext } from '../../../lib/platform/shareImage';
import { colors } from '../../../ui/tokens';
import { drawGroupCard, groupCardSize, type GroupCardModel } from '../groupCard';

function fakeContext() {
  const texts: { text: string; fill: string; font: string }[] = [];
  const fills: string[] = [];
  const strokes: string[] = [];
  const ctx: CardContext = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: 'alphabetic',
    textAlign: 'left',
    fillRect: () => fills.push(ctx.fillStyle),
    fillText: (text) => texts.push({ text, fill: ctx.fillStyle, font: ctx.font }),
    // 글자당 30px로 가정
    measureText: (text) => ({ width: text.length * 30 }),
    beginPath: () => undefined,
    roundRect: () => undefined,
    fill: () => fills.push(ctx.fillStyle),
    stroke: () => strokes.push(ctx.strokeStyle),
  };
  return { ctx, texts, fills, strokes };
}

function model(groupCount: number, perGroup: number): GroupCardModel {
  return {
    clubName: '위시티 자이 굿샷',
    title: '12월 정기 라운드 조편성',
    subtitle: '12월 20일 (일) · 40명 · 10조',
    captainLabel: '조장',
    groups: Array.from({ length: groupCount }, (_, g) => ({
      label: `${g + 1}조`,
      meta: '오전 7:12 · OUT',
      members: Array.from({ length: perGroup }, (_, m) => ({
        name: `회원${g * perGroup + m + 1}`,
        handicap: String(10 + m),
        captain: m === 0,
      })),
    })),
    footer: '조 평균 핸디 차 0.8 · 클럽업트리',
  };
}

describe('조편성 이미지 카드 (FR-B15, T-043a)', () => {
  it('40명(4인 10조)이 1080px 폭 한 장에 다 그려진다', () => {
    const m = model(10, 4);
    const size = groupCardSize(m);
    expect(size.width).toBe(1080);
    expect(size.height).toBeGreaterThan(1500);
    expect(size.height).toBeLessThan(4000);
    const { ctx, texts } = fakeContext();
    drawGroupCard(ctx, m);
    for (let i = 1; i <= 40; i += 1) {
      expect(texts.some((t) => t.text.startsWith(`회원${i}`))).toBe(true);
    }
    expect(texts.filter((t) => /^\d+조$/.test(t.text))).toHaveLength(10);
    expect(texts.at(-1)?.text).toBe('조 평균 핸디 차 0.8 · 클럽업트리');
  });

  it('조장은 이름 옆에 표시하고, 단톡방용이라 어떤 조·행도 강조하지 않는다', () => {
    const { ctx, texts, fills, strokes } = fakeContext();
    drawGroupCard(ctx, model(4, 3));
    expect(texts.some((t) => t.text === '회원1 · 조장')).toBe(true);
    expect(fills).not.toContain(colors.light.brandSoft);
    expect(strokes).not.toContain(colors.light.brand);
    expect(new Set(strokes)).toEqual(new Set([colors.light.line]));
    expect(fills[0]).toBe(colors.light.bg);
  });

  it('긴 이름은 칸에 맞게 줄임표로 자른다', () => {
    const m = model(2, 1);
    m.groups[0]!.members[0]!.name = '아주아주아주긴이름의회원님';
    m.groups[0]!.members[0]!.captain = false;
    const { ctx, texts } = fakeContext();
    drawGroupCard(ctx, m);
    const drawn = texts.find((t) => t.text.startsWith('아주'));
    expect(drawn?.text.endsWith('…')).toBe(true);
  });

  it('조 인원이 적으면 카드 높이도 줄어든다', () => {
    expect(groupCardSize(model(10, 2)).height).toBeLessThan(groupCardSize(model(10, 4)).height);
  });
});
