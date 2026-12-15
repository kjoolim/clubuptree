/**
 * 식당 인원 카톡 공유 글·카드 (CLU-186 §9).
 * 항목별 회원·게스트 수 요약. 마이그레이션 없음.
 */
import type { ListCardModel } from '../share/listCard';

export type MealShareItem = {
  title: string;
  kind: 'round' | 'lunch' | 'dinner' | 'other';
  memberCount: number;
  guestCount: number;
};

export type MealShareLabels = {
  subtitle: string;
  sectionHeading: string;
  members: (n: number) => string;
  guests: (n: number) => string;
  totalHeads: (n: number) => string;
  footer: string;
  kindLabel: (kind: MealShareItem['kind']) => string;
};

/** 식당·식사 항목만 (라운드 제외) */
export function mealShareItems(items: MealShareItem[]): MealShareItem[] {
  return items.filter((i) => i.kind !== 'round');
}

export function buildMealShareText(
  clubName: string,
  eventTitle: string,
  items: MealShareItem[],
  labels: MealShareLabels,
): string {
  const rows = mealShareItems(items);
  const lines = [
    clubName,
    eventTitle,
    labels.subtitle,
    '',
    ...rows.map((i) => {
      const heads = i.memberCount + i.guestCount;
      return [
        `${i.title} (${labels.kindLabel(i.kind)})`,
        `· ${labels.members(i.memberCount)}`,
        `· ${labels.guests(i.guestCount)}`,
        `· ${labels.totalHeads(heads)}`,
      ].join('\n');
    }),
  ];
  if (rows.length === 0) lines.push(labels.footer);
  return lines.join('\n').trim();
}

export function buildMealShareCardModel(
  clubName: string,
  eventTitle: string,
  items: MealShareItem[],
  labels: MealShareLabels,
): ListCardModel {
  const rows = mealShareItems(items);
  return {
    clubName,
    title: eventTitle,
    subtitle: labels.subtitle,
    sections: [
      {
        heading: labels.sectionHeading,
        rows: rows.map((i) => ({
          name: i.title,
          meta: labels.kindLabel(i.kind),
          value: `${labels.members(i.memberCount)} · ${labels.guests(i.guestCount)}`,
        })),
      },
    ],
    footer: labels.footer,
  };
}
