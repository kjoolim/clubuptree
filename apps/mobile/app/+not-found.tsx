import { Link, Stack } from "expo-router";
import { Text, View } from "react-native";

import { t } from "../src/lib/i18n";
import { useTheme } from "../src/ui/theme";

export default function NotFoundScreen() {
  const theme = useTheme();

  return (
    <>
      <Stack.Screen options={{ title: t("notFound.title"), headerShown: true }} />
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          padding: theme.space[4],
          backgroundColor: theme.colors.bg,
        }}
      >
        <Text style={{ ...theme.text.heading, color: theme.colors.ink, marginBottom: theme.space[4] }}>
          {t("notFound.title")}
        </Text>
        <Link href="/home" style={{ ...theme.text.label, color: theme.colors.brandText }}>
          {t("notFound.goHome")}
        </Link>
      </View>
    </>
  );
}
