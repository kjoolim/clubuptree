import { router, type Href } from "expo-router";
import type { ReactNode } from "react";
import { ScrollView, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ScreenHeader } from "./ScreenHeader";
import { useStackBottomNav } from "./StackBottomNavContext";
import { useTheme } from "./theme";

type Props = {
  title: string;
  /** 없으면 뒤로 버튼 숨김 (SCR-005a 시작 진입) */
  backLabel?: string;
  /** 앞 화면이 없을 때(새로고침·직접 진입) 갈 곳. backLabel이 있을 때만 씀 */
  fallbackHref?: Href;
  trailing?: { label: string; onPress: () => void; accessibilityLabel?: string };
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** 스크롤 밖 하단 고정 영역 */
  footer?: ReactNode;
  children: ReactNode;
};

/**
 * 세부 화면 틀: 고정 ScreenHeader(뒤로) + 본문만 스크롤 (T-007b ②·④, 목업 ClubSettings·Me).
 * 화면 전체를 ScrollView로 감싸면 웹에서 헤더가 본문과 함께 밀려 올라간다.
 */
export function ScrollScreen({
  title,
  backLabel,
  fallbackHref,
  trailing,
  contentContainerStyle,
  footer,
  children,
}: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const aboveTabBar = useStackBottomNav();

  function goBack() {
    if (router.canGoBack()) router.back();
    else if (fallbackHref) router.replace(fallbackHref);
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: insets.top }}>
      <ScreenHeader
        title={title}
        leading={
          backLabel
            ? { kind: "back", label: backLabel, onPress: goBack }
            : null
        }
        trailing={trailing}
      />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          {
            padding: theme.space[4],
            // 탭 바가 레이아웃 형제으로 공간을 쓰므로 안전영역 하단은 중복하지 않음
            paddingBottom: theme.space[8] + (footer || aboveTabBar ? 0 : insets.bottom),
            gap: theme.space[4],
          },
          contentContainerStyle,
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}
