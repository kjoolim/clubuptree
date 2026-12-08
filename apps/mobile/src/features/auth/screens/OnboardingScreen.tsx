import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Button } from '../../../ui/Button';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';

const SLIDES = ['auth.onboarding.slide1', 'auth.onboarding.slide2', 'auth.onboarding.slide3'] as const;

export function OnboardingScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const slideKey = SLIDES[index] ?? SLIDES[0];

  function finish() {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('clubuptree:onboardingDone', '1');
    }
    router.replace('/login' as Href);
  }

  function next() {
    if (index >= SLIDES.length - 1) {
      finish();
      return;
    }
    setIndex((v) => v + 1);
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
          lineHeight: theme.text.title.lineHeight,
          color: theme.colors.ink,
          marginBottom: theme.space[4],
        }}
      >
        {t('auth.onboarding.title')}
      </Text>
      <Text
        style={{
          fontFamily: fontFamily.regular,
          fontSize: theme.text.body.fontSize,
          lineHeight: theme.text.body.lineHeight,
          color: theme.colors.inkMuted,
          marginBottom: theme.space[8],
          minHeight: 80,
        }}
      >
        {t(slideKey)}
      </Text>
      <View style={{ gap: theme.space[3] }}>
        <Button
          label={index >= SLIDES.length - 1 ? t('auth.onboarding.start') : t('auth.onboarding.next')}
          onPress={next}
          size="lg"
          accessibilityLabel={
            index >= SLIDES.length - 1 ? t('auth.onboarding.start') : t('auth.onboarding.next')
          }
        />
        <Button
          label={t('auth.onboarding.skip')}
          onPress={finish}
          variant="secondary"
          accessibilityLabel={t('auth.onboarding.skip')}
        />
      </View>
    </View>
  );
}
