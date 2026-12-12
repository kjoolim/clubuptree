import { useRouter, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Button } from '../../../ui/Button';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import type { InviteBlockReason } from '../errors';

type Props = { code: string; reason: InviteBlockReason };

/** SCR-011 가입 불가 안내 (만료·폐기 / 재가입 차단) — FR-A02, A15 */
export function InviteBlockedScreen({ code, reason }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const titleKey =
    reason === 'blocked' ? 'invites.blocked.rejoinTitle' : 'invites.blocked.invalidTitle';
  const bodyKey = reason === 'blocked' ? 'invites.blocked.rejoinBody' : 'invites.blocked.invalidBody';

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.colors.bg,
        padding: theme.space[4],
        justifyContent: 'center',
        gap: theme.space[3],
      }}
    >
      <Text
        accessibilityRole="header"
        style={{
          fontFamily: fontFamily.bold,
          fontSize: theme.text.title.fontSize,
          color: theme.colors.ink,
        }}
      >
        {t(titleKey)}
      </Text>
      <Text
        style={{
          fontFamily: fontFamily.regular,
          fontSize: theme.text.body.fontSize,
          color: theme.colors.inkMuted,
          lineHeight: theme.text.body.lineHeight,
        }}
        accessibilityLabel={t(bodyKey)}
      >
        {t(bodyKey)}
      </Text>
      {code ? (
        <Text
          style={{
            fontFamily: fontFamily.regular,
            fontSize: theme.text.caption.fontSize,
            color: theme.colors.inkMuted,
          }}
        >
          {t('invites.blocked.codeHint', { code: code.toUpperCase() })}
        </Text>
      ) : null}
      <Button
        label={t('invites.blocked.home')}
        onPress={() => router.replace('/login' as Href)}
        size="lg"
        accessibilityLabel={t('invites.blocked.home')}
      />
    </View>
  );
}
