/**
 * 식당·찬조·정산 결과 카톡 공유 글·카드 (CLU-186 §9·PR6).
 * 기존 ShareActions / Web Share · 미지원 시 복사. 마이그레이션 없음.
 */
import type { ListCardModel } from '../share/listCard';

export type MealShareItem = {
  /** 항목 카드·선택 공유용 (없으면 title로 구분) */
  id?: string;
  title: string;
  kind: 'round' | 'lunch' | 'dinner' | 'other';
  memberCount: number;
  guestCount: number;
  /** 예: 12/20 18:30 */
  whenLabel?: string | null;
  placeName?: string | null;
};

export type MealShareLabels = {
  subtitle: string;
  sectionHeading: string;
  members: (n: number) => string;
  guests: (n: number) => string;
  totalHeads: (n: number) => string;
  /** 회원 N명 + 게스트 M명 = T명 */
  headsInline: (members: number, guests: number, total: number) => string;
  footer: string;
  kindLabel: (kind: MealShareItem['kind']) => string;
};

/** 식당·식사 항목만 (라운드 제외) */
export function mealShareItems(items: MealShareItem[]): MealShareItem[] {
  return items.filter((i) => i.kind !== 'round');
}

/** 고른 항목만 (id가 없으면 title 매칭) */
export function filterMealShareItems(
  items: MealShareItem[],
  selectedIds: string[],
): MealShareItem[] {
  if (selectedIds.length === 0) return [];
  const set = new Set(selectedIds);
  return mealShareItems(items).filter((i) => (i.id ? set.has(i.id) : set.has(i.title)));
}

/** `저녁 · 12/20 18:30 · ○○식당 / 회원 14명 + 게스트 2명 = 16명` */
export function formatMealHeadcountLine(
  item: MealShareItem,
  labels: Pick<MealShareLabels, 'kindLabel' | 'headsInline'>,
): string {
  const heads = item.memberCount + item.guestCount;
  const left = [labels.kindLabel(item.kind)];
  if (item.whenLabel) left.push(item.whenLabel);
  if (item.placeName) left.push(item.placeName);
  return `${left.join(' · ')} / ${labels.headsInline(item.memberCount, item.guestCount, heads)}`;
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
    ...rows.map((i) => formatMealHeadcountLine(i, labels)),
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
        rows: rows.map((i) => {
          const metaBits = [i.whenLabel, i.placeName].filter(Boolean);
          return {
            name: formatMealHeadcountLine(i, labels),
            meta: metaBits.length ? metaBits.join(' · ') : labels.kindLabel(i.kind),
            value: labels.headsInline(
              i.memberCount,
              i.guestCount,
              i.memberCount + i.guestCount,
            ),
          };
        }),
      },
    ],
    footer: labels.footer,
  };
}

/** 찬조 공지 카드 */
export type SponsorNoticeInput = {
  clubName: string;
  eventTitle: string;
  itemTitle: string;
  sponsorName: string;
  amountLabel: string;
};

export type SponsorNoticeLabels = {
  title: string;
  subtitle: string;
  item: (name: string) => string;
  sponsor: (name: string) => string;
  amount: (amount: string) => string;
  footer: string;
};

export function buildSponsorNoticeText(
  input: SponsorNoticeInput,
  labels: SponsorNoticeLabels,
): string {
  return [
    input.clubName,
    input.eventTitle,
    labels.title,
    '',
    labels.item(input.itemTitle),
    labels.sponsor(input.sponsorName),
    labels.amount(input.amountLabel),
    '',
    labels.footer,
  ].join('\n');
}

export function buildSponsorNoticeCardModel(
  input: SponsorNoticeInput,
  labels: SponsorNoticeLabels,
): ListCardModel {
  return {
    clubName: input.clubName,
    title: labels.title,
    subtitle: labels.subtitle,
    sections: [
      {
        heading: input.eventTitle,
        rows: [
          { name: labels.item(input.itemTitle), value: input.itemTitle },
          { name: labels.sponsor(input.sponsorName), value: input.sponsorName },
          { name: labels.amount(input.amountLabel), value: input.amountLabel },
        ],
      },
    ],
    footer: labels.footer,
  };
}

/** 정산 결과 요약 (개인 금액 목록은 옵션) */
export type SettlementResultShareInput = {
  clubName: string;
  eventTitle: string;
  itemTitle: string;
  perPersonLabel: string;
  collectorName: string;
  totalLabel: string;
  /** includePersonalList=true일 때만 */
  personalLines?: { name: string; amountLabel: string }[];
  includePersonalList?: boolean;
};

export type SettlementResultShareLabels = {
  title: string;
  subtitle: string;
  perPerson: (amount: string) => string;
  collector: (name: string) => string;
  total: (amount: string) => string;
  personalHeading: string;
  footer: string;
};

export function buildSettlementResultShareText(
  input: SettlementResultShareInput,
  labels: SettlementResultShareLabels,
): string {
  const lines = [
    input.clubName,
    input.eventTitle,
    labels.title,
    input.itemTitle,
    '',
    labels.perPerson(input.perPersonLabel),
    labels.collector(input.collectorName),
    labels.total(input.totalLabel),
  ];
  if (input.includePersonalList && input.personalLines?.length) {
    lines.push('', labels.personalHeading);
    for (const row of input.personalLines) {
      lines.push(`· ${row.name} ${row.amountLabel}`);
    }
  }
  lines.push('', labels.footer);
  return lines.join('\n');
}

export function buildSettlementResultShareCardModel(
  input: SettlementResultShareInput,
  labels: SettlementResultShareLabels,
): ListCardModel {
  const rows = [
    { name: labels.perPerson(input.perPersonLabel), value: input.perPersonLabel },
    { name: labels.collector(input.collectorName), value: input.collectorName },
    { name: labels.total(input.totalLabel), value: input.totalLabel },
  ];
  const sections: ListCardModel['sections'] = [
    { heading: input.itemTitle, rows },
  ];
  if (input.includePersonalList && input.personalLines?.length) {
    sections.push({
      heading: labels.personalHeading,
      rows: input.personalLines.map((r) => ({
        name: r.name,
        value: r.amountLabel,
      })),
    });
  }
  return {
    clubName: input.clubName,
    title: labels.title,
    subtitle: labels.subtitle,
    sections,
    footer: labels.footer,
  };
}
