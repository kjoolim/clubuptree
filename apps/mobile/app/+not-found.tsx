import { Link, Stack } from 'expo-router';
import { Text, View } from 'react-native';

import { t } from '../src/lib/i18n';
import { useTheme } from '../src/ui/theme';

export default function NotFoundScreen() {
  const theme = useTheme();

  return (
    <>
      <Stack.Screen options={{ title: t('notFound.title'), headerShown: true }} />
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.colors.bg,
          padding: theme.space[4],
        }}
      >
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t('notFound.title')}
        </Text>
        <Link href="/(tabs)/home" style={{ marginTop: theme.space[3] }}>
          <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>
            {t('notFound.goHome')}
          </Text>
        </Link>
      </View>
    </>
  );
}
