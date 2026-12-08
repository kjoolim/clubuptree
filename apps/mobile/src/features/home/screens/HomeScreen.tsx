import { Text, View } from "react-native";

import { t } from "../../../lib/i18n";
import { useTheme } from "../../../ui/theme";

/** SCR-101 클럽 홈 — 빈 화면 (T-002) */
export function HomeScreen() {
  const theme = useTheme();

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.colors.bg,
        padding: theme.space[4],
        justifyContent: "center",
      }}
    >
      <Text style={{ ...theme.text.body, color: theme.colors.inkMuted, textAlign: "center" }}>
        {t("screens.home.empty")}
      </Text>
    </View>
  );
}
