import { type HoleMark } from "@clubuptree/core";
import { Text, View } from "react-native";

import { useTheme } from "../../../ui/theme";
import { fontFamily, tabularNums } from "../../../ui/tokens";
import { markTone } from "../scorecardView";

type Props = {
  strokes: number;
  mark: HoleMark | null;
  accessibilityLabel: string;
};

const SIZE = 26;

/**
 * SCR-204 홀 마크 (refresh README §8):
 * 버디 ○ brand 선 · 이글 ◎ · 파 표시 없음 · 보기 □ accent 선 · 더블 ■ scoreDouble 면
 */
export function ScoreMark({ strokes, mark, accessibilityLabel }: Props) {
  const theme = useTheme();
  const tone = markTone(mark);
  const num = (
    <Text
      style={{
        fontFamily: fontFamily.semibold,
        fontSize: 13,
        lineHeight: 16,
        color:
          tone === "double"
            ? theme.colors.onBrand
            : tone === "birdie" || tone === "eagle"
              ? theme.colors.brandText
              : tone === "bogey"
                ? theme.colors.scoreDouble
                : theme.colors.ink,
        ...tabularNums,
      }}
    >
      {strokes}
    </Text>
  );

  if (tone === "eagle") {
    return (
      <View
        accessible
        accessibilityLabel={accessibilityLabel}
        style={{
          width: SIZE,
          height: SIZE,
          borderRadius: theme.radius.pill,
          borderWidth: 1.5,
          borderColor: theme.colors.brand,
          alignItems: "center",
          justifyContent: "center",
          // 이중 원: 바깥 링은 box-shadow 대신 패딩+안쪽 원
          backgroundColor: theme.colors.surface,
        }}
      >
        <View
          style={{
            width: SIZE - 6,
            height: SIZE - 6,
            borderRadius: theme.radius.pill,
            borderWidth: 1.5,
            borderColor: theme.colors.brand,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {num}
        </View>
      </View>
    );
  }

  if (tone === "birdie") {
    return (
      <View
        accessible
        accessibilityLabel={accessibilityLabel}
        style={{
          width: SIZE,
          height: SIZE,
          borderRadius: theme.radius.pill,
          borderWidth: 1.5,
          borderColor: theme.colors.brand,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {num}
      </View>
    );
  }

  if (tone === "bogey") {
    return (
      <View
        accessible
        accessibilityLabel={accessibilityLabel}
        style={{
          width: SIZE,
          height: SIZE,
          borderWidth: 1.5,
          borderColor: theme.colors.accent,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {num}
      </View>
    );
  }

  if (tone === "double") {
    return (
      <View
        accessible
        accessibilityLabel={accessibilityLabel}
        style={{
          width: SIZE,
          height: SIZE,
          backgroundColor: theme.colors.scoreDouble,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {num}
      </View>
    );
  }

  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel}
      style={{ width: SIZE, height: SIZE, alignItems: "center", justifyContent: "center" }}
    >
      {num}
    </View>
  );
}
