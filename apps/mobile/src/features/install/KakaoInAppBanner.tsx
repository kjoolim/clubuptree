import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { getBrowserContext, openInExternalBrowser } from '../../lib/platform/browserEnv';
import { Button } from '../../ui/Button';
import { useTheme } from '../../ui/theme';

async function copyCurrentUrl(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const url = window.location.href;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // fall through
  }
  return false;
}

/** SCR-509 / FLOW-16: KakaoTalk in-app browser notice. Opens externally only on tap (FR-A17). */
export function KakaoInAppBanner() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [visible, setVisible] = useState(() => getBrowserContext().kakaoInApp);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    };
  }, []);

  if (!visible) return null;

  return (
    <View
      accessibilityRole="alert"
      accessibilityLabel={t('install.kakao.message')}
      style={{
        gap: theme.space[2],
        padding: theme.space[3],
        backgroundColor: theme.colors.warningSoft,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.line,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space[2] }}>
        <View style={{ flex: 1, gap: theme.space[1] }}>
          <Text style={{ ...theme.text.body, color: theme.colors.onWarningSoft }}>
            {t('install.kakao.message')}
          </Text>
          <Text style={{ ...theme.text.caption, color: theme.colors.onWarningSoft }}>
            {t('install.kakao.howTo')}
          </Text>
        </View>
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
      {/* 주 행동 1개: 외부 브라우저로 열기. URL 복사는 보조. */}
      <Button
        label={t('install.kakao.open')}
        variant="secondary"
        onPress={openInExternalBrowser}
        accessibilityLabel={t('install.kakao.open')}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('install.kakao.copyUrl')}
        onPress={() => {
          void copyCurrentUrl().then((ok) => {
            if (!ok) return;
            setCopied(true);
            if (copiedTimer.current) clearTimeout(copiedTimer.current);
            copiedTimer.current = setTimeout(() => setCopied(false), 2000);
          });
        }}
        style={{
          minHeight: theme.size.touchMin,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ ...theme.text.label, color: theme.colors.onWarningSoft }}>
          {copied ? t('install.kakao.copied') : t('install.kakao.copyUrl')}
        </Text>
      </Pressable>
    </View>
  );
}
