import { Text, View } from "react-native";

import { useTheme } from "./theme";
import { fontFamily } from "./tokens";

export type RankListRow = {
  key: string;
  rank?: string;
  /** 1위만 강조색 (IMPLEMENTATION_GUIDE §5.4) */
  highlight?: boolean;
  /** 이름 첫 글자 동그라미. 없으면 그리지 않는다 */
  initial?: string;
  name: string;
  meta?: string;
  value?: string;
  accessibilityLabel: string;
};

type Props = {
  rows: RankListRow[];
  accessibilityLabel?: string;
};

/** 순위 목록 카드 — 목업 Ranking 순위 목록(순위·아바타·이름·보조 줄·점수) */
export function RankList({ rows, accessibilityLabel }: Props) {
  const theme = useTheme();
  const avatar = theme.size.avatarMd - theme.space[1];
  const hasRank = rows.some((r) => r.rank !== undefined);

  return (
    <View
      accessibilityRole="list"
      accessibilityLabel={accessibilityLabel}
      style={{
        backgroundColor: theme.colors.surface,
        borderRadius: theme.radius.md,
        paddingHorizontal: theme.space[4],
      }}
    >
      {rows.map((row, i) => (
        <View
          key={row.key}
          accessible
          accessibilityRole="text"
          accessibilityLabel={row.accessibilityLabel}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: theme.space[3],
            minHeight: theme.size.touchMin + theme.space[3],
            paddingVertical: theme.space[2],
            borderTopWidth: i === 0 ? 0 : 1,
            borderTopColor: theme.colors.line,
          }}
        >
          {hasRank ? (
            <Text
              style={{
                ...theme.text.bodyStrong,
                fontFamily: fontFamily.bold,
                width: theme.space[6] + theme.space[1],
                textAlign: "center",
                fontVariant: ["tabular-nums"],
                color: row.highlight ? theme.colors.warning : theme.colors.ink,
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
        </View>
      ))}
    </View>
  );
}
