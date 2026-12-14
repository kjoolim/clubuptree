/**
 * SCR-508 홈 화면 추가·알림 켜기 안내 (FR-A17, FLOW-16).
 * 주 행동 1개: 설치 / 알림 켜기. [다음에]는 닫기(30일 숨김).
 * BottomSheet 기본 닫기는 배경·버튼 라벨이 겹쳐 getByRole이 깨지므로 전용 시트.
 */
import type { InstallPromptKind } from '@clubuptree/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { installPrompt } from '../../lib/platform/installPrompt';
import { pushRegistrar } from '../../lib/platform/pushRegistrar';
import { Button } from '../../ui/Button';
import { useTheme } from '../../ui/theme';
import { registerPushToken } from '../notifications/api';
import { IosInstallGuide } from './IosInstallGuide';

type Props = {
  visible: boolean;
  kind: Exclude<InstallPromptKind, 'none'>;
  onDismiss: () => void;
  onPrimaryDone: () => void;
};

export function InstallPromptSheet({ visible, kind, onDismiss, onPrimaryDone }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const title =
    kind === 'notify' ? t('install.prompt.notifyTitle') : t('install.prompt.title');

  async function onPrimary() {
    setBusy(true);
    setError(false);
    try {
      if (kind === 'android') {
        const result = await installPrompt.prompt();
        if (result === 'unavailable') {
          setError(true);
          return;
        }
        onPrimaryDone();
        return;
      }
      // notify — 사용자 탭으로만 권한 요청 (강요 금지)
      const sub = await pushRegistrar.register();
      if (!sub) {
        setError(true);
        return;
      }
      await registerPushToken({
        token: sub.endpoint,
        platform: 'web',
        web_keys: sub.keys,
        user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
      });
      onPrimaryDone();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const primaryLabel =
    kind === 'android'
      ? t('install.prompt.addHome')
      : kind === 'notify'
        ? t('install.prompt.enableNotify')
        : null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onDismiss}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('install.prompt.dismissScrim')}
          onPress={onDismiss}
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: theme.colors.ink,
            opacity: 0.4,
          }}
        />
        <View
          accessibilityViewIsModal
          accessibilityLabel={title}
          style={{
            backgroundColor: theme.colors.surface,
            borderTopLeftRadius: theme.radius.lg,
            borderTopRightRadius: theme.radius.lg,
            padding: theme.space[4],
            paddingBottom: theme.space[4] + insets.bottom,
            gap: theme.space[3],
          }}
        >
          <Text accessibilityRole="header" style={{ ...theme.text.heading, color: theme.colors.ink }}>
            {title}
          </Text>

          {kind === 'ios' ? <IosInstallGuide embedded /> : null}

          {kind === 'android' ? (
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {t('install.prompt.androidBody')}
            </Text>
          ) : null}

          {kind === 'notify' ? (
            <View style={{ gap: theme.space[2] }}>
              <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
                {t('install.prompt.notifyBody')}
              </Text>
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t('install.prompt.notifyHint')}
              </Text>
            </View>
          ) : null}

          {kind === 'ios' ? (
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t('install.prompt.notifyHint')}
            </Text>
          ) : null}

          {error ? (
            <Text
              accessibilityRole="alert"
              style={{ ...theme.text.body, color: theme.colors.danger }}
            >
              {t('install.prompt.error')}
            </Text>
          ) : null}

          {primaryLabel ? (
            <Button
              label={primaryLabel}
              variant="primary"
              size="lg"
              loading={busy}
              onPress={() => void onPrimary()}
              accessibilityLabel={primaryLabel}
            />
          ) : null}

          <Button
            label={t('install.prompt.later')}
            variant="secondary"
            onPress={onDismiss}
            accessibilityLabel={t('install.prompt.later')}
          />
        </View>
      </View>
    </Modal>
  );
}
