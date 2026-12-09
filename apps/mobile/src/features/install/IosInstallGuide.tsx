import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Card } from '../../ui/Card';
import { useTheme } from '../../ui/theme';

const STEPS = ['install.ios.step1', 'install.ios.step2', 'install.ios.step3'] as const;

/** SCR-508 / FLOW-16: iPhone Safari has no web push until the app is added to the home screen. */
export function IosInstallGuide() {
  const { t } = useTranslation();
  const theme = useTheme();

  return (
    <Card accessibilityLabel={t('install.ios.title')}>
      <View style={{ gap: theme.space[3] }}>
        <Text accessibilityRole="header" style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
          {t('install.ios.title')}
        </Text>
        {STEPS.map((key, i) => (
          <View key={key} style={{ flexDirection: 'row', gap: theme.space[3], alignItems: 'center' }}>
            <View
              style={{
                width: theme.size.avatarMd,
                height: theme.size.avatarMd,
                borderRadius: theme.radius.pill,
                backgroundColor: theme.colors.brandSoft,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>{i + 1}</Text>
            </View>
            <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>{t(key)}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}
