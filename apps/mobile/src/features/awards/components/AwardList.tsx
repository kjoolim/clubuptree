import { useTranslation } from "react-i18next";

import { RankList } from "../../../ui/RankList";
import type { EventAward } from "../api";

/** 확정된 시상: 시상 이름·상품 → 수상자 */
export function AwardList({ awards }: { awards: EventAward[] }) {
  const { t } = useTranslation();
  return (
    <RankList
      accessibilityLabel={t("tournament.share.section.awards")}
      rows={awards.map((a) => ({
        key: `${a.award_type_id}:${a.user_id}`,
        name: a.award_name,
        meta: a.prize ?? undefined,
        value: a.user_name,
        accessibilityLabel: a.prize
          ? t("tournament.share.awardWithPrize", {
              award: a.award_name,
              name: a.user_name,
              prize: a.prize,
            })
          : t("tournament.share.award", { award: a.award_name, name: a.user_name }),
      }))}
    />
  );
}
