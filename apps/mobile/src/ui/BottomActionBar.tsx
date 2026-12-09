import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "./Button";
import { useTheme } from "./theme";

type Action = {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "soft" | "danger-text";
  disabled?: boolean;
};

type Props = {
  hint?: string;
  actions: Action[];
};

export function BottomActionBar({ hint, actions }: Props) {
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
      <View style={{ flexDirection: "row", gap: theme.space[2] }}>
        {actions.map((action, index) => (
          <View key={`${action.label}-${index}`} style={{ flex: 1 }}>
            <Button
              label={action.label}
              onPress={action.onPress}
              variant={action.variant ?? (index === 0 ? "primary" : "secondary")}
              size="lg"
              disabled={action.disabled}
            />
          </View>
        ))}
      </View>
    </View>
  );
}
