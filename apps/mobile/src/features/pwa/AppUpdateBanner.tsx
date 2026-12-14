import { usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { isBusyUpdatePath } from '../../lib/pwa/busyPath';
import { useAppUpdate } from '../../lib/pwa/useAppUpdate';
import { Button } from '../../ui/Button';
import { useTheme } from '../../ui/theme';

/**
 * NFR-13 / TC-WEB-04 / 03 §15.4
 * 새 SW가 대기 중일 때 "새 버전이 있어요" + [새로고침]. 경기 입력 중에는 숨김.
 */
export function AppUpdateBanner() {
  const { t } = useTranslation();
  const theme = useTheme();
  const pathname = usePathname() ?? '/';
  const busy = isBusyUpdatePath(pathname);
  const { updateAvailable, applyUpdate } = useAppUpdate({ enabled: !busy });

  if (!updateAvailable) return null;

  const message = t('pwa.update.message');
  const refreshLabel = t('pwa.update.refresh');

  return (
    <View
      accessibilityRole="alert"
      accessibilityLabel={message}
      style={{
        gap: theme.space[2],
        padding: theme.space[3],
        backgroundColor: theme.colors.brandSoft,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.line,
      }}
    >
      <Text style={{ ...theme.text.body, color: theme.colors.brandText }}>{message}</Text>
      <Button
        label={refreshLabel}
        variant="primary"
        onPress={applyUpdate}
        accessibilityLabel={t('pwa.update.refreshLabel')}
      />
    </View>
  );
}
