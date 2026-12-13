import { defaultHoleStroke } from "@clubuptree/core";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { scorecardBlockTitle } from "../scorecardView";

type Row = {
  userId: string;
  name: string;
  scores: number[];
};

type Props = {
  holes: 9 | 18;
  holePars: number[] | null;
  rows: Row[];
  onBump: (userId: string, index: number, delta: number) => void;
  outCourse?: string | null;
  inCourse?: string | null;
};

const STROKE_MIN = 1;
const STROKE_MAX = 15;

/** SCR-203: OUT/IN 스코어카드 입력 그리드 (행=나·동반자) */
export function ScorecardInputGrid({
  holes,
  holePars,
  rows,
  onBump,
  outCourse,
  inCourse,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const outCount = Math.min(9, holes);
  const blocks: { label: "OUT" | "IN"; start: number; count: number }[] = [
    { label: "OUT", start: 0, count: outCount },
  ];
  if (holes === 18) blocks.push({ label: "IN", start: 9, count: 9 });

  const step = {
    width: theme.size.touchMin,
    height: theme.size.touchMin,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.brandSoft,
  };

  return (
    <View style={{ gap: theme.space[3] }}>
      {blocks.map((b) => (
        <View
          key={b.label}
          style={{
            gap: theme.space[2],
            padding: theme.space[3],
            borderRadius: theme.radius.lg,
            backgroundColor: theme.colors.surface,
          }}
        >
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.inkMuted }}>
            {scorecardBlockTitle(
              b.label,
              b.label === "OUT" ? outCourse : inCourse,
              t(`match.scorecard.block.${b.label}`),
            )}
          </Text>
          {rows.map((row) => (
            <View key={`${b.label}-${row.userId}`} style={{ gap: theme.space[1] }}>
              <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
                {row.name}
              </Text>
              {Array.from({ length: b.count }, (_, i) => {
                const idx = b.start + i;
                const holeNo = idx + 1;
                const par = holePars?.[idx] ?? null;
                const value = row.scores[idx] ?? defaultHoleStroke(par);
                const hole = t("match.golf.hole", { n: holeNo });
                return (
                  <View
                    key={idx}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: theme.space[2],
                    }}
                  >
                    <Text style={{ flex: 1, fontFamily: fontFamily.regular, color: theme.colors.ink }}>
                      {hole}
                      {par != null ? ` · ${t("match.scorecard.parShort", { n: par })}` : ""}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("match.golf.holeMinus", { hole })}
                      disabled={value <= STROKE_MIN}
                      onPress={() => onBump(row.userId, idx, -1)}
                      style={step}
                    >
                      <Text style={{ fontFamily: fontFamily.bold, color: theme.colors.brandText }}>−</Text>
                    </Pressable>
                    <Text
                      style={{
                        minWidth: theme.space[8],
                        textAlign: "center",
                        fontFamily: fontFamily.bold,
                        color: theme.colors.ink,
                      }}
                    >
                      {value}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("match.golf.holePlus", { hole })}
                      disabled={value >= STROKE_MAX}
                      onPress={() => onBump(row.userId, idx, 1)}
                      style={step}
                    >
                      <Text style={{ fontFamily: fontFamily.bold, color: theme.colors.brandText }}>+</Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

export { STROKE_MAX, STROKE_MIN };
