import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { getBrowserContext, openInExternalBrowser } from '../../lib/platform/browserEnv';
import { Button } from '../../ui/Button';
import { useTheme } from '../../ui/theme';

/** SCR-509 / FLOW-16: KakaoTalk in-app browser notice. Opens externally only on tap (FR-A17). */
export function KakaoInAppBanner() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [visible, setVisible] = useState(() => getBrowserContext().kakaoInApp);

  if (!visible) return null;

  return (
    <View
      accessibilityRole="alert"
      style={{
        gap: theme.space[2],
        padding: theme.space[3],
        backgroundColor: theme.colors.warningSoft,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.line,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space[2] }}>
        <Text style={{ ...theme.text.body, color: theme.colors.onWarningSoft, flex: 1 }}>
          {t('install.kakao.message')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('install.kakao.dismissLabel')}
          onPress={() => setVisible(false)}
          hitSlop={theme.space[2]}
          style={{
            minWidth: theme.size.touchMin,
            minHeight: theme.size.touchMin,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ ...theme.text.label, color: theme.colors.onWarningSoft }}>
            {t('install.kakao.dismiss')}
          </Text>
        </Pressable>
      </View>
      <Button label={t('install.kakao.open')} variant="secondary" onPress={openInExternalBrowser} />
    </View>
  );
}
