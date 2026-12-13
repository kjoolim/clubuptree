import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { useTheme } from "./theme";
import { fontFamily } from "./tokens";

export type RankListRow = {
  key: string;
  rank?: string;
  /** 1위만 강조색 (IMPLEMENTATION_GUIDE §5.4 · refresh) */
  highlight?: boolean;
  /** 내 행 — brandSoft 면 (리프레시 T-212) */
  mine?: boolean;
  /** 이름 첫 글자 동그라미. 없으면 그리지 않는다 */
  initial?: string;
  name: string;
  meta?: string;
  value?: string;
  /** 점수 아래 변동. success=좋아짐, warning=나빠짐, muted=변동 없음 */
  change?: { text: string; tone: "success" | "warning" | "muted" };
  accessibilityLabel: string;
  /** 있으면 줄 전체가 버튼 */
  onPress?: () => void;
  accessibilityHint?: string;
};

type Props = {
  rows: RankListRow[];
  accessibilityLabel?: string;
  /** 카드 안 상단 (리프레시 홈 Top3 섹션 라벨 + 전체 보기) */
  header?: ReactNode;
  /** true면 바깥 카드(테두리·반경) 없이 행만 */
  embedded?: boolean;
};

/** 순위 목록 카드 — 목업 Ranking 순위 목록(순위·아바타·이름·보조 줄·점수·변동) */
export function RankList({ rows, accessibilityLabel, header, embedded = false }: Props) {
  const theme = useTheme();
  const avatar = theme.size.avatarMd - theme.space[1];
  const hasRank = rows.some((r) => r.rank !== undefined);

  return (
    <View
      accessibilityRole="list"
      accessibilityLabel={accessibilityLabel}
      style={
        embedded
          ? undefined
          : {
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radius.card,
              borderWidth: 1,
              borderColor: theme.colors.line,
              paddingHorizontal: theme.space[4],
              paddingTop: header ? theme.space[4] : theme.space[1],
              paddingBottom: theme.space[1],
            }
      }
    >
      {header ? <View style={{ marginBottom: theme.space[1] }}>{header}</View> : null}
      {rows.map((row, i) => {
        const style = {
          flexDirection: "row" as const,
          alignItems: "center" as const,
          gap: theme.space[3],
          minHeight: theme.size.touchMin + theme.space[3],
          paddingVertical: theme.space[2],
          paddingHorizontal: theme.space[2],
          marginHorizontal: -theme.space[2],
          borderRadius: theme.radius.md - 2,
          backgroundColor: row.mine ? theme.colors.brandSoft : "transparent",
          // 내 행은 brandSoft 면이라 구분선을 생략 (refresh Ranking)
          borderTopWidth: i === 0 || row.mine || rows[i - 1]?.mine ? 0 : 1,
          borderTopColor: theme.colors.lineSoft,
        };
        const changeColor =
          row.change?.tone === "success"
            ? theme.colors.success
            : row.change?.tone === "warning"
              ? theme.colors.warning
              : theme.colors.lineStrong;
        const body = (
          <>
            {hasRank ? (
              <Text
                style={{
                  ...theme.text.bodyStrong,
                  fontFamily: fontFamily.bold,
                  width: theme.space[6] + theme.space[1],
                  textAlign: "center",
                  fontVariant: ["tabular-nums"],
                  // 리프레시: 1위만 브라스(accent), 나머지는 inkMuted
                  color: row.highlight ? theme.colors.accent : theme.colors.inkMuted,
                }}
              >
                {row.rank ?? "–"}
              </Text>
            ) : null}
            {row.initial ? (
              <View
                style={{
                  width: avatar,
                  height: avatar,
                  borderRadius: theme.radius.pill,
                  backgroundColor: theme.colors.surfaceAlt,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    ...theme.text.caption,
                    fontFamily: fontFamily.bold,
                    color: theme.colors.ink,
                  }}
                >
                  {row.initial}
                </Text>
              </View>
            ) : null}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
                {row.name}
              </Text>
              {row.meta ? (
                <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                  {row.meta}
                </Text>
              ) : null}
            </View>
            {row.value || row.change ? (
              <View style={{ alignItems: "flex-end" }}>
                {row.value ? (
                  <Text
                    style={{
                      ...theme.text.bodyStrong,
                      fontFamily: fontFamily.bold,
                      fontVariant: ["tabular-nums"],
                      color: theme.colors.ink,
                    }}
                  >
                    {row.value}
                  </Text>
                ) : null}
                {row.change ? (
                  <Text
                    style={{
                      ...theme.text.caption,
                      fontFamily: fontFamily.semibold,
                      fontVariant: ["tabular-nums"],
                      color: changeColor,
                    }}
                  >
                    {row.change.text}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </>
        );
        return row.onPress ? (
          <Pressable
            key={row.key}
            accessibilityRole="button"
            accessibilityLabel={row.accessibilityLabel}
            accessibilityHint={row.accessibilityHint}
            onPress={row.onPress}
            style={style}
          >
            {body}
          </Pressable>
        ) : (
          <View
            key={row.key}
            accessible
            accessibilityRole="text"
            accessibilityLabel={row.accessibilityLabel}
            style={style}
          >
            {body}
          </View>
        );
      })}
    </View>
  );
}
