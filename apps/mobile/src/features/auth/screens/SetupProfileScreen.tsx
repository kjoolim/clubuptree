import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { Button } from '../../../ui/Button';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';

export function SetupProfileScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { profile, saveProfileSetup, consumeReturnTo } = useAuth();
  const [nickname, setNickname] = useState(
    profile?.nickname === '회원' ? '' : (profile?.nickname ?? ''),
  );
  const [locale, setLocaleState] = useState<'ko' | 'en'>(profile?.locale === 'en' ? 'en' : 'ko');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function onSave() {
    const trimmed = nickname.trim();
    if (trimmed.length < 1 || trimmed.length > 20) {
      setError(true);
      return;
    }
    setBusy(true);
    setError(false);
    try {
      await saveProfileSetup({ nickname: trimmed, locale });
      // 클럽 있으면 index가 마지막 클럽 홈으로 보낸다 (SCR-001)
      router.replace(consumeReturnTo('/') as Href);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.colors.bg,
        padding: theme.space[4],
        justifyContent: 'center',
      }}
    >
      <Text
        accessibilityRole="header"
        style={{
          fontFamily: fontFamily.bold,
          fontSize: theme.text.title.fontSize,
          color: theme.colors.ink,
          marginBottom: theme.space[2],
        }}
      >
        {t('auth.setup.title')}
      </Text>
      <Text
        style={{
          fontFamily: fontFamily.regular,
          fontSize: theme.text.body.fontSize,
          color: theme.colors.inkMuted,
          marginBottom: theme.space[6],
        }}
      >
        {t('auth.setup.subtitle')}
      </Text>

      <Text
        style={{
          fontFamily: fontFamily.semibold,
          fontSize: theme.text.label.fontSize,
          color: theme.colors.ink,
          marginBottom: theme.space[2],
        }}
      >
        {t('auth.setup.nickname')}
      </Text>
      <TextInput
        value={nickname}
        onChangeText={setNickname}
        maxLength={20}
        placeholder={t('auth.setup.nicknamePlaceholder')}
        accessibilityLabel={t('auth.setup.nickname')}
        style={{
          borderWidth: 1,
          borderColor: error ? theme.colors.danger : theme.colors.lineStrong,
          backgroundColor: theme.colors.surface,
          color: theme.colors.ink,
          fontFamily: fontFamily.regular,
          minHeight: theme.size.touchMin,
          borderRadius: theme.radius.md,
          paddingHorizontal: theme.space[3],
          marginBottom: theme.space[4],
        }}
      />

      <Text
        style={{
          fontFamily: fontFamily.semibold,
          fontSize: theme.text.label.fontSize,
          color: theme.colors.ink,
          marginBottom: theme.space[2],
        }}
      >
        {t('auth.setup.language')}
      </Text>
      <SegmentedControl
        options={[
          { value: 'ko', label: t('auth.setup.langKo') },
          { value: 'en', label: t('auth.setup.langEn') },
        ]}
        value={locale}
        onChange={(v) => setLocaleState(v as 'ko' | 'en')}
        accessibilityLabel={t('auth.setup.language')}
      />

      <View style={{ marginTop: theme.space[8] }}>
        <Button
          label={t('auth.setup.save')}
          onPress={onSave}
          loading={busy}
          size="lg"
          accessibilityLabel={t('auth.setup.save')}
        />
      </View>
    </View>
  );
}
