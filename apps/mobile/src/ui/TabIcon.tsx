import { Text, View } from "react-native";

import { LineIcon, type LineIconName } from "./LineIcon";
import { useTheme } from "./theme";
import { fontFamily } from "./tokens";

/** 목업 하단 탭 아이콘: 선택 탭은 채움 + 브랜드색, 기록 탭은 확인 요청 수 배지 (Main·Record·Ranking·Rules) */
export function TabIcon({
  name,
  focused,
  badge = 0,
}: {
  name: LineIconName;
  focused: boolean;
  badge?: number;
}) {
  const theme = useTheme();
  const badgeSize = theme.space[4] + theme.space[1] / 2;
  return (
    <View>
      <LineIcon
        name={name}
        filled={focused}
        color={focused ? theme.colors.brand : theme.colors.lineStrong}
      />
      {badge > 0 ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            position: "absolute",
            top: -theme.space[1],
            left: theme.space[4],
            minWidth: badgeSize,
            height: badgeSize,
            paddingHorizontal: theme.space[1],
            borderRadius: theme.radius.pill,
            backgroundColor: theme.colors.danger,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              ...theme.text.tabLabel,
              fontFamily: fontFamily.bold,
              color: theme.colors.onBrand,
            }}
          >
            {badge}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
