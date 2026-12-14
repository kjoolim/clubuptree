import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "./Button";
import { LineIcon } from "./LineIcon";
import { useStackBottomNav } from "./StackBottomNavContext";
import { useTheme } from "./theme";

type Action = {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "soft" | "danger-text";
  disabled?: boolean;
  /** 고른 응답 (목업 EventDetail aria-pressed) */
  selected?: boolean;
};

type Props = {
  hint?: string;
  /** 버튼 위 결과 문장 (목업 EventDetail "참석으로 응답했어요"). success면 체크 아이콘 */
  status?: {
    text: string;
    tone: "success" | "warning" | "muted";
    /** 리프레시: +N XP는 브라스(accent) */
    xpLabel?: string;
  };
  actions: Action[];
  /** 버튼 위 선택 영역 (목업 GolfInput 멀리건 체크) */
  children?: ReactNode;
};

export function BottomActionBar({ hint, status, actions, children }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // 스택 공통 BottomNav가 아래에 있으면 안전영역은 탭 바가 담당 (중복 패딩 금지)
  const aboveTabBar = useStackBottomNav();
  const statusA11y = status
    ? status.xpLabel
      ? `${status.text} · ${status.xpLabel}`
      : status.text
    : undefined;

  return (
    <View
      accessibilityRole="summary"
      accessibilityLabel={hint}
      style={{
        paddingHorizontal: theme.space[4],
        paddingTop: theme.space[3],
        paddingBottom: aboveTabBar ? theme.space[3] : Math.max(insets.bottom, theme.space[3]),
        backgroundColor: theme.colors.surface,
        borderTopWidth: 1,
        borderTopColor: theme.colors.line,
        gap: theme.space[2],
      }}
    >
      {hint ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{hint}</Text>
      ) : null}
      {status ? (
        <View
          accessibilityRole="text"
          accessibilityLabel={statusA11y}
          accessibilityLiveRegion="polite"
          style={{ flexDirection: "row", alignItems: "center", gap: theme.space[1] }}
        >
          {status.tone === "success" ? (
            <LineIcon name="check" color={theme.colors.success} />
          ) : null}
          <Text
            style={{
              ...(status.tone === "muted" ? theme.text.caption : theme.text.label),
              color:
                status.tone === "success"
                  ? theme.colors.success
                  : status.tone === "warning"
                    ? theme.colors.warning
                    : theme.colors.inkMuted,
              flexShrink: 1,
            }}
          >
            {status.text}
            {status.xpLabel ? (
              <Text
                style={{
                  ...theme.text.label,
                  color: theme.colors.accent,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {` · ${status.xpLabel}`}
              </Text>
            ) : null}
          </Text>
        </View>
      ) : null}
      {children}
      <View style={{ flexDirection: "row", gap: theme.space[2] }}>
        {actions.map((action, index) => (
          <View key={`${action.label}-${index}`} style={{ flex: index === 0 ? 1.3 : 1 }}>
            <Button
              label={action.label}
              onPress={action.onPress}
              variant={action.variant ?? (index === 0 ? "primary" : "secondary")}
              size="lg"
              disabled={action.disabled}
              selected={action.selected}
            />
          </View>
        ))}
      </View>
    </View>
  );
}
