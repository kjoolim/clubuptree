import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { Badge } from "../../../ui/Badge";
import { Button } from "../../../ui/Button";
import { Toggle } from "../../../ui/Toggle";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { mealCheckRows } from "../eventRsvpRosterView";
import type { EventRsvpRosterMember } from "../rsvpApi";
import type { EventItem, EventItemRsvpRow } from "../../settlement/api";

type MealItem = Pick<EventItem, "id" | "kind" | "title">;

type Props = {
  items: MealItem[];
  rosters: Record<string, EventItemRsvpRow[]>;
  members: EventRsvpRosterMember[];
  busy?: boolean;
  onToggleGoing: (item: MealItem, row: EventItemRsvpRow, attending: boolean) => void;
  onCheckUnanswered: (item: MealItem, member: EventRsvpRosterMember) => void;
};

/** SCR-102: 운영진 식사 체크 — 참석 전원 줄 + 미응답을 참석 처리하고 체크 (CLU-210) */
export function EventMealCheckPanel({
  items,
  rosters,
  members,
  busy = false,
  onToggleGoing,
  onCheckUnanswered,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const meals = items.filter((i) => i.kind === "lunch" || i.kind === "dinner");
  if (meals.length === 0) return null;

  return (
    <View style={{ gap: theme.space[3] }} accessibilityLabel={t("events.detail.mealCheck")}>
      <Text accessibilityRole="header" style={{ ...theme.text.label, color: theme.colors.ink }}>
        {t("events.detail.mealCheck")}
      </Text>
      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
        {t("events.detail.mealCheckHint")}
      </Text>
      {meals.map((item) => {
        const going = rosters[item.id] ?? [];
        const { unanswered } = mealCheckRows(going, members);
        return (
          <View
            key={item.id}
            style={{
              gap: theme.space[2],
              paddingTop: theme.space[2],
              borderTopWidth: 1,
              borderTopColor: theme.colors.lineSoft,
            }}
          >
            <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>{item.title}</Text>
            {going.length === 0 && unanswered.length === 0 ? (
              <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
                {t("events.detail.mealCheckEmpty")}
              </Text>
            ) : null}
            {going.map((row) => {
              const a11yName = row.is_placeholder
                ? `${row.name}, ${t("roster.badgeNotJoined")}`
                : row.name;
              return (
                <View
                  key={row.user_id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: theme.space[2],
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: theme.space[2],
                      flex: 1,
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        ...theme.text.label,
                        fontFamily: fontFamily.semibold,
                        color: theme.colors.ink,
                        flexShrink: 1,
                      }}
                    >
                      {row.name}
                    </Text>
                    {row.is_placeholder ? (
                      <Badge label={t("roster.badgeNotJoined")} variant="warning-soft" />
                    ) : null}
                  </View>
                  <Toggle
                    value={row.attending}
                    disabled={busy}
                    accessibilityLabel={t("settlement.items.toggleMember", {
                      name: a11yName,
                      title: item.title,
                    })}
                    onValueChange={(next) => onToggleGoing(item, row, next)}
                  />
                </View>
              );
            })}
            {unanswered.map((m) => {
              const a11yName = m.is_placeholder
                ? `${m.name}, ${t("roster.badgeNotJoined")}`
                : m.name;
              return (
                <View
                  key={m.user_id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: theme.space[2],
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: theme.space[2],
                      flex: 1,
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        ...theme.text.label,
                        fontFamily: fontFamily.semibold,
                        color: theme.colors.ink,
                        flexShrink: 1,
                      }}
                    >
                      {m.name}
                    </Text>
                    {m.is_placeholder ? (
                      <Badge label={t("roster.badgeNotJoined")} variant="warning-soft" />
                    ) : null}
                    <Badge label={t("events.detail.unanswered")} />
                  </View>
                  <Button
                    label={t("events.detail.markGoingAndCheck")}
                    variant="soft"
                    disabled={busy}
                    accessibilityLabel={t("events.detail.markGoingAndCheckA11y", {
                      name: a11yName,
                      title: item.title,
                    })}
                    onPress={() => onCheckUnanswered(item, m)}
                  />
                </View>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}
