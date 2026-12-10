// 골프 조편성 공유 이미지 카드 (FR-B15 "카톡 공유 카드", 감사 2026-12-10 §2.5). 40명(4인 10조)이 한 장에 들어간다.
// 크기·색은 토큰 값을 SCALE배 해서 쓴다.

import type { CardContext } from '../../lib/platform/shareImage';
import { colors, fontFamily, radius, space, text } from '../../ui/tokens';

export type GroupCardMember = {
  name: string;
  handicap: string;
  captain: boolean;
  mine: boolean;
};

export type GroupCardModel = {
  clubName: string;
  title: string;
  subtitle: string;
  captainLabel: string;
  groups: { label: string; meta: string; members: GroupCardMember[] }[];
  footer: string;
};

/** 화면 기준 폭(목업 390 기준 카드 영역)과 출력 배율 → 1080px */
const BASE_WIDTH = 360;
const SCALE = 3;
const COLUMNS = 2;

const palette = colors.light;

type Font = { fontFamily: string; fontSize: number; lineHeight: number };

function font(f: Font) {
  return `${f.fontSize * SCALE}px "${f.fontFamily}", "Pretendard", sans-serif`;
}

const PAD = space[4];
const GAP = space[2];
const BOX_PAD = space[3];
const ROW_GAP = space[1];
const MEMBER_H = text.caption.lineHeight + ROW_GAP;
const COL_W = (BASE_WIDTH - PAD * 2 - GAP * (COLUMNS - 1)) / COLUMNS;

function maxMembers(model: GroupCardModel) {
  return Math.max(1, ...model.groups.map((g) => g.members.length));
}

function boxHeight(model: GroupCardModel) {
  return (
    BOX_PAD * 2 + text.label.lineHeight + text.caption.lineHeight + ROW_GAP * 2 + maxMembers(model) * MEMBER_H
  );
}

function headerHeight() {
  return PAD + text.caption.lineHeight + ROW_GAP + text.title.lineHeight + ROW_GAP + text.caption.lineHeight + PAD;
}

export function groupCardSize(model: GroupCardModel): { width: number; height: number } {
  const rows = Math.ceil(model.groups.length / COLUMNS);
  const grid = rows * boxHeight(model) + Math.max(0, rows - 1) * GAP;
  const footer = PAD + text.caption.lineHeight + PAD;
  return { width: BASE_WIDTH * SCALE, height: Math.ceil((headerHeight() + grid + footer) * SCALE) };
}

function fitText(ctx: CardContext, value: string, maxWidth: number) {
  if (ctx.measureText(value).width <= maxWidth) return value;
  let s = value;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s}…`;
}

export function drawGroupCard(ctx: CardContext, model: GroupCardModel) {
  const { width, height } = groupCardSize(model);
  const u = (v: number) => v * SCALE;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  let y: number = PAD;
  ctx.font = font(text.caption);
  ctx.fillStyle = palette.brandText;
  ctx.fillText(fitText(ctx, model.clubName, u(BASE_WIDTH - PAD * 2)), u(PAD), u(y));
  y += text.caption.lineHeight + ROW_GAP;
  ctx.font = font(text.title);
  ctx.fillStyle = palette.ink;
  ctx.fillText(fitText(ctx, model.title, u(BASE_WIDTH - PAD * 2)), u(PAD), u(y));
  y += text.title.lineHeight + ROW_GAP;
  ctx.font = font(text.caption);
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText(fitText(ctx, model.subtitle, u(BASE_WIDTH - PAD * 2)), u(PAD), u(y));
  y = headerHeight();

  const bh = boxHeight(model);
  model.groups.forEach((g, i) => {
    const col = i % COLUMNS;
    const row = Math.floor(i / COLUMNS);
    const x = PAD + col * (COL_W + GAP);
    const top = y + row * (bh + GAP);
    const hasMine = g.members.some((m) => m.mine);

    ctx.beginPath();
    ctx.roundRect(u(x), u(top), u(COL_W), u(bh), u(radius.md));
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.lineWidth = u(hasMine ? 2 : 1);
    ctx.strokeStyle = hasMine ? palette.brand : palette.line;
    ctx.stroke();

    let iy = top + BOX_PAD;
    const inner = COL_W - BOX_PAD * 2;
    ctx.font = font(text.label);
    ctx.fillStyle = palette.brandText;
    ctx.fillText(g.label, u(x + BOX_PAD), u(iy));
    iy += text.label.lineHeight + ROW_GAP;
    ctx.font = font(text.caption);
    ctx.fillStyle = palette.inkMuted;
    ctx.fillText(fitText(ctx, g.meta, u(inner)), u(x + BOX_PAD), u(iy));
    iy += text.caption.lineHeight + ROW_GAP;

    for (const m of g.members) {
      if (m.mine) {
        ctx.beginPath();
        ctx.roundRect(u(x + BOX_PAD / 2), u(iy - ROW_GAP / 2), u(COL_W - BOX_PAD), u(MEMBER_H), u(radius.sm));
        ctx.fillStyle = palette.brandSoft;
        ctx.fill();
      }
      ctx.font = font(text.caption);
      ctx.textAlign = 'right';
      ctx.fillStyle = palette.inkMuted;
      ctx.fillText(m.handicap, u(x + COL_W - BOX_PAD), u(iy));
      const hw = ctx.measureText(m.handicap).width;
      ctx.textAlign = 'left';
      const name = m.captain ? `${m.name} · ${model.captainLabel}` : m.name;
      ctx.font = font(m.captain ? { ...text.caption, fontFamily: fontFamily.semibold } : text.caption);
      ctx.fillStyle = palette.ink;
      ctx.fillText(fitText(ctx, name, u(inner) - hw - u(GAP)), u(x + BOX_PAD), u(iy));
      iy += MEMBER_H;
    }
  });

  const rows = Math.ceil(model.groups.length / COLUMNS);
  const footerY = y + rows * bh + Math.max(0, rows - 1) * GAP + PAD;
  ctx.font = font(text.caption);
  ctx.fillStyle = palette.inkMuted;
  ctx.fillText(fitText(ctx, model.footer, u(BASE_WIDTH - PAD * 2)), u(PAD), u(footerY));
}
