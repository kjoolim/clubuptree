import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { Card } from "../../../ui/Card";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import type { GolfVenue } from "../api";
import { venueRegion } from "../venueView";

export function useInputStyle() {
  const theme = useTheme();
  return {
    base: {
      borderWidth: 1,
      borderColor: theme.colors.lineStrong,
      backgroundColor: theme.colors.surface,
      color: theme.colors.ink,
      fontFamily: fontFamily.regular,
      minHeight: theme.size.touchMin,
      borderRadius: theme.radius.md,
      paddingHorizontal: theme.space[3],
    },
    invalid: { borderColor: theme.colors.danger },
  } as const;
}

export function FormField({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[1] }}>
      <Text style={{ ...theme.text.label, color: theme.colors.ink }}>{label}</Text>
      {children}
      {error ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.danger }}>{error}</Text>
      ) : hint ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{hint}</Text>
      ) : null}
    </View>
  );
}

/** 목업 CourseEdit 맨 위 카드: 이름 + "강원 원주 · 27홀 · 회원제 (공공데이터)" */
export function VenueCard({ venue }: { venue: GolfVenue }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const meta = [
    venueRegion(venue),
    venue.holes_total ? t("golfVenues.holes", { n: venue.holes_total }) : null,
    venue.ownership,
  ]
    .filter(Boolean)
    .join(" · ");
  const source = venue.verified ? t("courseEdit.publicData") : t("golfVenues.unverified");
  return (
    <Card accessibilityLabel={[venue.name, meta, source].filter(Boolean).join(", ")}>
      <Text style={{ ...theme.text.label, color: theme.colors.ink }}>{venue.name}</Text>
      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
        {meta ? `${meta} ` : ""}
        {source}
      </Text>
    </Card>
  );
}
