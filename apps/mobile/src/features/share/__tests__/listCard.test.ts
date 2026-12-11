import type { CardContext } from "../../../lib/platform/shareImage";
import { colors } from "../../../ui/tokens";
import { drawListCard, listCardSize, type ListCardModel } from "../listCard";

function fakeContext() {
  const texts: { text: string; fill: string }[] = [];
  const ctx: CardContext = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "alphabetic",
    textAlign: "left",
    fillRect: () => undefined,
    fillText: (text) => texts.push({ text, fill: ctx.fillStyle }),
    // 글자당 30px로 가정
    measureText: (text) => ({ width: text.length * 30 }),
    beginPath: () => undefined,
    roundRect: () => undefined,
    fill: () => undefined,
    stroke: () => undefined,
  };
  return { ctx, texts };
}

function model(players: number, awards = 0): ListCardModel {
  const sections = [
    {
      heading: "그로스 순위",
      rows: Array.from({ length: players }, (_, i) => ({
        rank: String(i + 1),
        highlight: i === 0,
        name: `회원${i + 1}`,
        meta: `네트 ${70 + i}`,
        value: String(80 + i),
      })),
    },
  ];
  if (awards)
    sections.push({
      heading: "시상",
      rows: Array.from({ length: awards }, (_, i) => ({
        name: `시상${i + 1}`,
        meta: "트로피",
        value: `회원${i + 1}`,
      })) as never,
    });
  return {
    clubName: "위시티 자이 굿샷",
    title: "11월 월례회 결과",
    subtitle: "11월 16일 (일) · 12명",
    sections,
    footer: "클럽업트리",
  };
}

describe("listCard (T-044a 결과·시상 이미지 카드)", () => {
  it("폭은 1080px이고 줄과 섹션이 늘면 높이가 늘어난다", () => {
    const small = listCardSize(model(4));
    const big = listCardSize(model(40));
    const withAwards = listCardSize(model(40, 3));
    expect(small.width).toBe(1080);
    expect(big.height).toBeGreaterThan(small.height);
    expect(withAwards.height).toBeGreaterThan(big.height);
  });

  it("1위 순위만 강조색으로 그리고, 머리말·섹션·바닥글을 모두 그린다", () => {
    const { ctx, texts } = fakeContext();
    drawListCard(ctx, model(3, 1));
    const rank = (r: string) => texts.find((x) => x.text === r)!;
    expect(rank("1").fill).toBe(colors.light.warning);
    expect(rank("2").fill).toBe(colors.light.ink);
    const all = texts.map((x) => x.text);
    expect(all).toEqual(
      expect.arrayContaining([
        "위시티 자이 굿샷",
        "11월 월례회 결과",
        "그로스 순위",
        "시상",
        "시상1",
        "트로피",
        "클럽업트리",
      ]),
    );
  });

  it("긴 이름은 말줄임으로 자른다", () => {
    const { ctx, texts } = fakeContext();
    const m = model(1);
    m.sections[0]!.rows[0]!.name = "아주".repeat(20);
    drawListCard(ctx, m);
    expect(texts.some((x) => x.text.endsWith("…"))).toBe(true);
  });
});
