import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';

export function LoginScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { signInWithOAuth, requestEmailOtp, verifyEmailOtp, appleEnabled } = useAuth();
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onOAuth(provider: 'kakao' | 'google' | 'apple') {
    setErrorKey(null);
    setBusy(true);
    try {
      await signInWithOAuth(provider);
    } catch {
      setErrorKey('auth.errors.oauthFailed');
    } finally {
      setBusy(false);
    }
  }

  async function onSendOtp() {
    setErrorKey(null);
    setBusy(true);
    try {
      const result = await requestEmailOtp(email);
      if (!result.ok) {
        setErrorKey(result.messageKey);
        return;
      }
      setOtpSent(true);
    } finally {
      setBusy(false);
    }
  }

  async function onVerifyOtp() {
    setErrorKey(null);
    setBusy(true);
    try {
      const result = await verifyEmailOtp(email, otp);
      if (!result.ok) setErrorKey(result.messageKey);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={[styles.root, { backgroundColor: theme.colors.bg, padding: theme.space[4] }]}
      keyboardShouldPersistTaps="handled"
    >
      <Text
        accessibilityRole="header"
        style={{
          fontFamily: fontFamily.bold,
          fontSize: theme.text.title.fontSize,
          lineHeight: theme.text.title.lineHeight,
          color: theme.colors.ink,
          marginBottom: theme.space[2],
        }}
      >
        {t('auth.login.title')}
      </Text>
      <Text
        style={{
          fontFamily: fontFamily.regular,
          fontSize: theme.text.body.fontSize,
          lineHeight: theme.text.body.lineHeight,
          color: theme.colors.inkMuted,
          marginBottom: theme.space[6],
        }}
      >
        {t('auth.login.subtitle')}
      </Text>

      {errorKey ? (
        <View style={{ marginBottom: theme.space[4] }}>
          <Banner tone="danger" message={t(errorKey)} />
        </View>
      ) : null}

      <View style={{ gap: theme.space[3], marginBottom: theme.space[6] }}>
        <Button
          label={t('auth.login.kakao')}
          onPress={() => onOAuth('kakao')}
          loading={busy}
          accessibilityLabel={t('auth.login.kakao')}
          size="lg"
        />
        <Button
          label={t('auth.login.google')}
          onPress={() => onOAuth('google')}
          loading={busy}
          variant="secondary"
          accessibilityLabel={t('auth.login.google')}
          size="lg"
        />
        {appleEnabled ? (
          <Button
            label={t('auth.login.apple')}
            onPress={() => onOAuth('apple')}
            loading={busy}
            variant="secondary"
            accessibilityLabel={t('auth.login.apple')}
            size="lg"
          />
        ) : null}
      </View>

      <Text
        style={{
          fontFamily: fontFamily.semibold,
          fontSize: theme.text.label.fontSize,
          color: theme.colors.ink,
          marginBottom: theme.space[2],
        }}
      >
        {t('auth.login.emailSection')}
      </Text>
      <TextInput
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        placeholder={t('auth.login.emailPlaceholder')}
        accessibilityLabel={t('auth.login.emailPlaceholder')}
        style={[
          styles.input,
          {
            borderColor: theme.colors.lineStrong,
            color: theme.colors.ink,
            backgroundColor: theme.colors.surface,
            fontFamily: fontFamily.regular,
            minHeight: theme.size.touchMin,
            borderRadius: theme.radius.md,
            paddingHorizontal: theme.space[3],
            marginBottom: theme.space[3],
          },
        ]}
      />
      {!otpSent ? (
        <Button
          label={t('auth.login.sendOtp')}
          onPress={onSendOtp}
          loading={busy}
          variant="soft"
          accessibilityLabel={t('auth.login.sendOtp')}
        />
      ) : (
        <View style={{ gap: theme.space[3] }}>
          <TextInput
            value={otp}
            onChangeText={setOtp}
            keyboardType="number-pad"
            placeholder={t('auth.login.otpPlaceholder')}
            accessibilityLabel={t('auth.login.otpPlaceholder')}
            style={[
              styles.input,
              {
                borderColor: theme.colors.lineStrong,
                color: theme.colors.ink,
                backgroundColor: theme.colors.surface,
                fontFamily: fontFamily.regular,
                minHeight: theme.size.touchMin,
                borderRadius: theme.radius.md,
                paddingHorizontal: theme.space[3],
              },
            ]}
          />
          <Button
            label={t('auth.login.verifyOtp')}
            onPress={onVerifyOtp}
            loading={busy}
            accessibilityLabel={t('auth.login.verifyOtp')}
          />
        </View>
      )}

      <Text
        style={{
          marginTop: theme.space[6],
          fontFamily: fontFamily.regular,
          fontSize: theme.text.caption.fontSize,
          color: theme.colors.inkMuted,
        }}
      >
        {t('auth.login.under14')}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 1, justifyContent: 'center' },
  input: { borderWidth: 1 },
});
