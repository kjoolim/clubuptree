import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { Card } from "../../../ui/Card";
import { useTheme } from "../../../ui/theme";
import { fontFamily, tabularNums } from "../../../ui/tokens";
import {
  cellLabel,
  playerScorecard,
  scorecardBlockTitle,
  type ScorecardPlayer,
} from "../scorecardView";
import { ScoreMark } from "./ScoreMark";

type Props = {
  holes: 9 | 18;
  holePars: number[] | null;
  players: ScorecardPlayer[];
  /** 전반·후반 코스 이름. 있으면 '레이크 OUT' 표기 (T-055x) */
  outCourse?: string | null;
  inCourse?: string | null;
};

const NAME_W = 54;
const SUM_W = 38;
const ROW_H = 34;

/** SCR-204: OUT·IN 세로 배치 스코어카드 (리프레시, 가로 스크롤 없음, 390 기준) */
export function ScorecardTable({ holes, holePars, players, outCourse, inCourse }: Props) {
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
  const strong = theme.colors.lineStrong;

  function Block({
    label,
    holeIndexes,
  }: {
    label: "OUT" | "IN";
    holeIndexes: number[];
  }) {
    const blockTitle = scorecardBlockTitle(
      label,
      label === "OUT" ? outCourse : inCourse,
      t(`match.scorecard.block.${label}`),
    );

    return (
      <Card accessibilityLabel={blockTitle}>
        <View style={{ marginHorizontal: -theme.space[2], gap: 0 }}>
          {/* 머리: 전반(OUT)·홀 번호 · 합 — 문구는 e2e getByText("전반 (OUT)") 유지 */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: theme.colors.surfaceAlt,
              borderRadius: theme.radius.sm + 2,
              minHeight: ROW_H,
              paddingHorizontal: theme.space[1],
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                width: NAME_W,
                paddingLeft: theme.space[1],
                fontFamily: fontFamily.bold,
                fontSize: 11,
                color: theme.colors.ink,
              }}
            >
              {blockTitle}
            </Text>
            {holeIndexes.map((hi) => (
              <Text
                key={hi}
                style={{
                  flex: 1,
                  textAlign: "center",
                  fontFamily: fontFamily.semibold,
                  fontSize: 12,
                  color: theme.colors.ink,
                  ...tabularNums,
                }}
              >
                {hi + 1}
              </Text>
            ))}
            <Text
              style={{
                width: SUM_W,
                textAlign: "center",
                fontFamily: fontFamily.bold,
                fontSize: 11,
                color: theme.colors.ink,
              }}
            >
              {t("match.scorecard.sumShort")}
            </Text>
          </View>

          {/* 파 행 */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              minHeight: ROW_H,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.lineSoft,
              paddingHorizontal: theme.space[1],
            }}
          >
            <Text
              style={{
                width: NAME_W,
                paddingLeft: theme.space[1],
                fontFamily: fontFamily.regular,
                fontSize: 12,
                color: strong,
              }}
            >
              {t("match.scorecard.par")}
            </Text>
            {holeIndexes.map((hi) => (
              <Text
                key={hi}
                style={{
                  flex: 1,
                  textAlign: "center",
                  fontFamily: fontFamily.regular,
                  fontSize: 12,
                  color: strong,
                  ...tabularNums,
                }}
              >
                {holePars?.[hi] ?? "–"}
              </Text>
            ))}
            <Text
              style={{
                width: SUM_W,
                textAlign: "center",
                fontFamily: fontFamily.semibold,
                fontSize: 12,
                color: strong,
                ...tabularNums,
              }}
            >
              {holePars
                ? holeIndexes.reduce((a, i) => a + (holePars[i] ?? 0), 0)
                : "–"}
            </Text>
          </View>

          {/* 선수 행 */}
          {cards.map((p, rowIdx) => {
            const block = label === "OUT" ? p.card.out : p.card.in!;
            const last = rowIdx === cards.length - 1;
            return (
              <View
                key={p.userId}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  minHeight: ROW_H,
                  borderBottomWidth: last ? 0 : 1,
                  borderBottomColor: theme.colors.lineSoft,
                  paddingHorizontal: theme.space[1],
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    width: NAME_W,
                    paddingLeft: theme.space[1],
                    fontFamily: fontFamily.bold,
                    fontSize: 13,
                    color: ink,
                  }}
                >
                  {p.name}
                </Text>
                {holeIndexes.map((hi) => {
                  const cell = p.card.holes[hi]!;
                  const holeNo = hi + 1;
                  return (
                    <View
                      key={holeNo}
                      style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
                    >
                      <ScoreMark
                        strokes={cell.strokes}
                        mark={cell.mark}
                        accessibilityLabel={t("match.scorecard.cellA11y", {
                          name: p.name,
                          hole: holeNo,
                          strokes: cell.strokes,
                          mark: cellLabel(cell.strokes, cell.mark),
                        })}
                      />
                    </View>
                  );
                })}
                <Text
                  style={{
                    width: SUM_W,
                    textAlign: "center",
                    fontFamily: fontFamily.bold,
                    fontSize: 13,
                    color: ink,
                    ...tabularNums,
                  }}
                >
                  {block.strokes}
                </Text>
              </View>
            );
          })}
        </View>
      </Card>
    );
  }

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

      <View
        accessibilityLabel={t("match.scorecard.legend")}
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: theme.space[2] + theme.space[1],
          paddingHorizontal: theme.space[1],
        }}
      >
        {(
          [
            { key: "birdie", shape: "circle" as const },
            { key: "eagle", shape: "doubleCircle" as const },
            { key: "bogey", shape: "square" as const },
            { key: "double", shape: "doubleSquare" as const },
          ] as const
        ).map((item) => (
          <View
            key={item.key}
            style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
          >
            <LegendSwatch shape={item.shape} />
            <Text style={{ ...theme.text.tabLabel, color: muted }}>
              {t(`match.scorecard.mark.${item.key}`)}
            </Text>
          </View>
        ))}
      </View>

      <Card accessibilityLabel={t("match.scorecard.tot")}>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            marginVertical: -theme.space[1],
          }}
        >
          <Text style={{ fontFamily: fontFamily.bold, fontSize: 14, color: ink }}>
            {t("match.scorecard.tot")}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[4] }}>
            {cards.map((p) => (
              <Text
                key={p.userId}
                style={{ fontFamily: fontFamily.regular, fontSize: 14, color: ink }}
              >
                {p.name}{" "}
                <Text style={{ fontFamily: fontFamily.bold, ...tabularNums }}>
                  {p.card.tot.strokes}
                </Text>
              </Text>
            ))}
          </View>
        </View>
      </Card>
    </View>
  );
}

function LegendSwatch({
  shape,
}: {
  shape: "circle" | "doubleCircle" | "square" | "doubleSquare";
}) {
  const theme = useTheme();
  const s = 14;
  if (shape === "doubleSquare") {
    return (
      <View
        style={{
          width: s,
          height: s,
          borderWidth: 1.5,
          borderColor: theme.colors.scoreDouble,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: s - 5,
            height: s - 5,
            borderWidth: 1.5,
            borderColor: theme.colors.scoreDouble,
          }}
        />
      </View>
    );
  }
  if (shape === "square") {
    return (
      <View
        style={{
          width: s,
          height: s,
          borderWidth: 1.5,
          borderColor: theme.colors.accent,
        }}
      />
    );
  }
  if (shape === "doubleCircle") {
    return (
      <View
        style={{
          width: s,
          height: s,
          borderRadius: theme.radius.pill,
          borderWidth: 1.5,
          borderColor: theme.colors.brand,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: s - 5,
            height: s - 5,
            borderRadius: theme.radius.pill,
            borderWidth: 1.5,
            borderColor: theme.colors.brand,
          }}
        />
      </View>
    );
  }
  return (
    <View
      style={{
        width: s,
        height: s,
        borderRadius: theme.radius.pill,
        borderWidth: 1.5,
        borderColor: theme.colors.brand,
      }}
    />
  );
}
