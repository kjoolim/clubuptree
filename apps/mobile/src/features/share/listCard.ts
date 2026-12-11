// 순위·시상처럼 한 줄씩 쌓는 공유 이미지 카드 (FR-A12, 감사 2026-12-10 §3.3-7 T-044a).
// 줄 모양은 목업 Ranking 순위 목록(순위·이름·보조 줄·점수, 1위만 강조색)을 따른다. 크기·색은 토큰 값을 SCALE배 해서 쓴다.

import type { CardContext } from "../../lib/platform/shareImage";
import { colors, radius, space, text } from "../../ui/tokens";

export type ListCardRow = {
  rank?: string;
  /** 1위 강조 (목업 Ranking: 1위 숫자만 강조색) */
  highlight?: boolean;
  name: string;
  meta?: string;
  value?: string;
};

export type ListCardModel = {
  clubName: string;
  title: string;
  subtitle: string;
  sections: { heading: string; rows: ListCardRow[] }[];
  footer: string;
};

const BASE_WIDTH = 360;
const SCALE = 3;

const palette = colors.light;

type Font = { fontFamily: string; fontSize: number; lineHeight: number };

function font(f: Font) {
  return `${f.fontSize * SCALE}px "${f.fontFamily}", "Pretendard", sans-serif`;
}

const PAD = space[4];
const GAP = space[2];
const ROW_PAD = space[3];
const RANK_W = space[6] + space[1];

function rowHeight(row: ListCardRow) {
  return ROW_PAD * 2 + text.label.lineHeight + (row.meta ? text.caption.lineHeight : 0);
}

function headerHeight() {
  return (
    PAD +
    text.caption.lineHeight +
    space[1] +
    text.title.lineHeight +
    space[1] +
    text.caption.lineHeight
  );
}

function sectionHeight(section: ListCardModel["sections"][number]) {
  return text.label.lineHeight + GAP + section.rows.reduce((sum, r) => sum + rowHeight(r), 0);
}

function footerHeight() {
  return PAD + text.caption.lineHeight + PAD;
}

export function listCardSize(model: ListCardModel): { width: number; height: number } {
  const body = model.sections.reduce((sum, s) => sum + PAD + sectionHeight(s), 0);
  return {
    width: BASE_WIDTH * SCALE,
    height: Math.ceil((headerHeight() + body + footerHeight()) * SCALE),
  };
}

function fitText(ctx: CardContext, value: string, maxWidth: number) {
  if (ctx.measureText(value).width <= maxWidth) return value;
  let s = value;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s}…`;
}

export function drawListCard(ctx: CardContext, model: ListCardModel) {
  const { width, height } = listCardSize(model);
  const u = (v: number) => v * SCALE;
  const inner = BASE_WIDTH - PAD * 2;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  let y: number = PAD;
  ctx.font = font(text.caption);
  ctx.fillStyle = palette.brandText;
  ctx.fillText(fitText(ctx, model.clubName, u(inner)), u(PAD), u(y));
  y += text.caption.lineHeight + space[1];
  ctx.font = font(text.title);
  ctx.fillStyle = palette.ink;
  ctx.fillText(fitText(ctx, model.title, u(inner)), u(PAD), u(y));
  y += text.title.lineHeight + space[1];
  ctx.font = font(text.caption);
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText(fitText(ctx, model.subtitle, u(inner)), u(PAD), u(y));
  y = headerHeight();

  for (const section of model.sections) {
    y += PAD;
    ctx.font = font(text.label);
    ctx.fillStyle = palette.brandText;
    ctx.fillText(fitText(ctx, section.heading, u(inner)), u(PAD), u(y));
    y += text.label.lineHeight + GAP;

    const boxH = section.rows.reduce((sum, r) => sum + rowHeight(r), 0);
    ctx.beginPath();
    ctx.roundRect(u(PAD), u(y), u(inner), u(boxH), u(radius.md));
    ctx.fillStyle = palette.surface;
    ctx.fill();

    const hasRank = section.rows.some((r) => r.rank !== undefined);
    let ry = y;
    section.rows.forEach((row, i) => {
      if (i > 0) {
        ctx.fillStyle = palette.line;
        ctx.fillRect(u(PAD + ROW_PAD), u(ry), u(inner - ROW_PAD * 2), u(1));
      }
      const h = rowHeight(row);
      const left = PAD + ROW_PAD;
      const right = PAD + inner - ROW_PAD;
      const nameX = hasRank ? left + RANK_W : left;
      const nameTop = ry + ROW_PAD;

      if (hasRank && row.rank !== undefined) {
        ctx.font = font(text.bodyStrong);
        ctx.textAlign = "center";
        ctx.fillStyle = row.highlight ? palette.warning : palette.ink;
        ctx.fillText(
          row.rank,
          u(left + RANK_W / 2 - space[1]),
          u(ry + (h - text.bodyStrong.lineHeight) / 2),
        );
      }

      let valueW = 0;
      if (row.value) {
        ctx.font = font(text.bodyStrong);
        ctx.textAlign = "right";
        ctx.fillStyle = palette.ink;
        const value = fitText(ctx, row.value, u((right - nameX) / 2));
        ctx.fillText(value, u(right), u(ry + (h - text.bodyStrong.lineHeight) / 2));
        valueW = ctx.measureText(value).width;
      }

      ctx.textAlign = "left";
      const nameMax = u(right - nameX) - valueW - (valueW ? u(GAP) : 0);
      ctx.font = font(text.label);
      ctx.fillStyle = palette.ink;
      ctx.fillText(fitText(ctx, row.name, nameMax), u(nameX), u(nameTop));
      if (row.meta) {
        ctx.font = font(text.caption);
        ctx.fillStyle = palette.inkMuted;
        ctx.fillText(fitText(ctx, row.meta, nameMax), u(nameX), u(nameTop + text.label.lineHeight));
      }
      ry += h;
    });
    y += boxH;
  }

  y += PAD;
  ctx.textAlign = "left";
  ctx.font = font(text.caption);
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText(fitText(ctx, model.footer, u(inner)), u(PAD), u(y));
}
