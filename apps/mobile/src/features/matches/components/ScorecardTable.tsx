import { type HoleMark } from "@clubuptree/core";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import {
  cellLabel,
  markTone,
  playerScorecard,
  summaryLine,
  type ScorecardPlayer,
} from "../scorecardView";

type Props = {
  holes: 9 | 18;
  holePars: number[] | null;
  players: ScorecardPlayer[];
};

/** SCR-204: OUT·IN 세로 배치 스코어카드 (가로 스크롤 없음, 390 기준) */
export function ScorecardTable({ holes, holePars, players }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  if (!players.length) return null;

  const cards = players.map((p) => ({
    ...p,
    card: playerScorecard(p.holeScores, holePars),
  }));
  const first = cards[0]!.card;
  const blocks = first.in ? [first.out, first.in] : [first.out];

  const ink = theme.colors.ink;
  const muted = theme.colors.inkMuted;
  const cellW = holes === 18 ? 28 : 32;

  function markColor(mark: HoleMark | null): string {
    switch (markTone(mark)) {
      case "eagle":
        return theme.colors.brandText;
      case "birdie":
        return theme.colors.success;
      case "bogey":
        return theme.colors.warning;
      case "double":
        return theme.colors.danger;
      default:
        return ink;
    }
  }

  function Block({
    label,
    holeIndexes,
  }: {
    label: "OUT" | "IN";
    holeIndexes: number[];
  }) {
    return (
      <View
        accessibilityRole="summary"
        accessibilityLabel={t(`match.scorecard.block.${label}`)}
        style={{ gap: theme.space[1] }}
      >
        <Text style={{ fontFamily: fontFamily.semibold, color: muted, fontSize: theme.text.caption.fontSize }}>
          {t(`match.scorecard.block.${label}`)}
        </Text>
        <View style={{ flexDirection: "row", gap: 2 }}>
          <View style={{ width: 56 }}>
            <Text style={{ fontFamily: fontFamily.semibold, color: muted, fontSize: 11 }}>
              {t("match.scorecard.hole")}
            </Text>
            <Text style={{ fontFamily: fontFamily.semibold, color: muted, fontSize: 11 }}>
              {t("match.scorecard.par")}
            </Text>
            {cards.map((p) => (
              <Text
                key={p.userId}
                numberOfLines={1}
                style={{ fontFamily: fontFamily.semibold, color: ink, fontSize: 12, marginTop: 4 }}
              >
                {p.name}
              </Text>
            ))}
          </View>
          <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 2 }}>
            {holeIndexes.map((hi) => {
              const holeNo = hi + 1;
              const par = holePars?.[hi] ?? null;
              return (
                <View key={holeNo} style={{ width: cellW, alignItems: "center" }}>
                  <Text style={{ fontFamily: fontFamily.semibold, color: muted, fontSize: 11 }}>
                    {holeNo}
                  </Text>
                  <Text style={{ fontFamily: fontFamily.regular, color: muted, fontSize: 11 }}>
                    {par ?? "–"}
                  </Text>
                  {cards.map((p) => {
                    const cell = p.card.holes[hi]!;
                    return (
                      <Text
                        key={p.userId}
                        accessibilityLabel={t("match.scorecard.cellA11y", {
                          name: p.name,
                          hole: holeNo,
                          strokes: cell.strokes,
                          mark: cellLabel(cell.strokes, cell.mark),
                        })}
                        style={{
                          fontFamily: fontFamily.semibold,
                          color: markColor(cell.mark),
                          fontSize: 12,
                          marginTop: 4,
                        }}
                      >
                        {cellLabel(cell.strokes, cell.mark)}
                      </Text>
                    );
                  })}
                </View>
              );
            })}
            <View style={{ width: cellW + 4, alignItems: "center" }}>
              <Text style={{ fontFamily: fontFamily.semibold, color: muted, fontSize: 11 }}>
                {label}
              </Text>
              <Text style={{ fontFamily: fontFamily.regular, color: muted, fontSize: 11 }}>
                {holePars
                  ? holeIndexes.reduce((a, i) => a + (holePars[i] ?? 0), 0)
                  : "–"}
              </Text>
              {cards.map((p) => {
                const block = label === "OUT" ? p.card.out : p.card.in!;
                return (
                  <Text
                    key={p.userId}
                    style={{
                      fontFamily: fontFamily.bold,
                      color: ink,
                      fontSize: 12,
                      marginTop: 4,
                    }}
                  >
                    {block.strokes}
                  </Text>
                );
              })}
            </View>
          </View>
        </View>
      </View>
    );
  }

  const meSummary = summaryLine(cards[0]!.holeScores, holePars);

  return (
    <View style={{ gap: theme.space[3] }}>
      {blocks.map((b) => (
        <Block
          key={b.label}
          label={b.label}
          holeIndexes={
            b.label === "OUT"
              ? Array.from({ length: Math.min(9, holes) }, (_, i) => i)
              : Array.from({ length: holes - 9 }, (_, i) => i + 9)
          }
        />
      ))}
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontFamily: fontFamily.semibold, color: ink }}>
          {t("match.scorecard.tot")}
        </Text>
        <View style={{ gap: theme.space[1] }}>
          {cards.map((p) => (
            <Text key={p.userId} style={{ fontFamily: fontFamily.bold, color: ink, textAlign: "right" }}>
              {p.name} {p.card.tot.strokes}
              {p.card.tot.vsPar != null
                ? ` (${p.card.tot.vsPar > 0 ? "+" : ""}${p.card.tot.vsPar})`
                : ""}
            </Text>
          ))}
        </View>
      </View>
      {meSummary ? (
        <Text
          accessibilityRole="summary"
          style={{ fontFamily: fontFamily.regular, color: muted, fontSize: theme.text.caption.fontSize }}
        >
          {t("match.scorecard.summary", {
            birdies: meSummary.birdies,
            pars: meSummary.pars,
            bogeys: meSummary.bogeys,
          })}
        </Text>
      ) : null}
    </View>
  );
}
