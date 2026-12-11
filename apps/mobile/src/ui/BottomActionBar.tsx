import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "./Button";
import { LineIcon } from "./LineIcon";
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
  status?: { text: string; tone: "success" | "warning" | "muted" };
  actions: Action[];
  /** 버튼 위 선택 영역 (목업 GolfInput 멀리건 체크) */
  children?: ReactNode;
};

export function BottomActionBar({ hint, status, actions, children }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      accessibilityRole="summary"
      accessibilityLabel={hint}
      style={{
        paddingHorizontal: theme.space[4],
        paddingTop: theme.space[3],
        paddingBottom: Math.max(insets.bottom, theme.space[3]),
        backgroundColor: theme.colors.surface,
        borderTopWidth: 1,
        borderTopColor: theme.colors.line,
        gap: theme.space[2],
        ...theme.shadow.float,
      }}
    >
      {hint ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{hint}</Text>
      ) : null}
      {status ? (
        <View
          accessibilityRole="text"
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
              flex: 1,
            }}
          >
            {status.text}
          </Text>
        </View>
      ) : null}
      {children}
      <View style={{ flexDirection: "row", gap: theme.space[2] }}>
        {actions.map((action, index) => (
          <View key={`${action.label}-${index}`} style={{ flex: 1 }}>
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
