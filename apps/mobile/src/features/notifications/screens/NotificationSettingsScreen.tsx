import type { Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { pushEntryFor } from '../../../lib/platform/browserContext';
import { getBrowserContext, openInExternalBrowser } from '../../../lib/platform/browserEnv';
import { pushRegistrar } from '../../../lib/platform/pushRegistrar';
import {
  getVapidPublicKey,
  isVapidPublicKeyConfigured,
} from '../../../lib/platform/vapidPublicKey';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { Toggle } from '../../../ui/Toggle';
import { ScrollScreen } from '../../../ui/ScrollScreen';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { IosInstallGuide } from '../../install/IosInstallGuide';
import {
  countPushSubscribers,
  getNotificationPrefs,
  registerPushToken,
  updateNotificationPrefs,
} from '../api';

const TOGGLE_KEYS = [
  'event.created',
  'event.deadline',
  'event.waitlist_promoted',
  'event.rsvp_set_by_admin',
  'notice.created',
  'match.confirm_request',
  'dues.reminder',
  'bm.called',
  'bm.recall',
  'bm.overtime',
  'bm.edited',
  'level.up',
  'badge.earned',
  'rules.changed',
  'team.revealed',
  'bylaws.vote_opened',
  'bylaws.amended',
  'storage.threshold',
  'media.reported',
] as const;

export function NotificationSettingsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId } = useClubStore();
  const [disabled, setDisabled] = useState<string[]>([]);
  const [quietStart, setQuietStart] = useState(22);
  const [quietEnd, setQuietEnd] = useState(8);
  const [subscribers, setSubscribers] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [pushOn, setPushOn] = useState(false);
  const pushConfigurable = isVapidPublicKeyConfigured();
  const [pushEntry] = useState(() => pushEntryFor(getBrowserContext()));

  useEffect(() => {
    if (!pushConfigurable) {
      // Side effect: surface misconfig in the console once on mount.
      getVapidPublicKey();
    }
  }, [pushConfigurable]);

  useEffect(() => {
    void getNotificationPrefs()
      .then((p) => {
        setDisabled(p.disabled_keys);
        setQuietStart(p.quiet_start);
        setQuietEnd(p.quiet_end);
      })
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    if (!activeClubId) return;
    void countPushSubscribers(activeClubId)
      .then(setSubscribers)
      .catch(() => setSubscribers(null));
  }, [activeClubId]);

  async function toggleKey(key: string, enabled: boolean) {
    const next = enabled ? disabled.filter((k) => k !== key) : [...new Set([...disabled, key])];
    setDisabled(next);
    try {
      await updateNotificationPrefs({ disabled_keys: next });
    } catch {
      setError(true);
    }
  }

  async function togglePush(next: boolean) {
    setError(false);
    try {
      if (next) {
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
        setPushOn(true);
      } else {
        await pushRegistrar.unregister();
        setPushOn(false);
      }
    } catch {
      setError(true);
    }
  }

  return (
    <ScrollScreen
      title={t('notifications.settings.title')}
      backLabel={t('me.back')}
      fallbackHref={'/notifications' as Href}
      contentContainerStyle={{ gap: theme.space[3] }}
    >
      {error ? <Banner tone="danger" message={t('notifications.settings.error')} /> : null}

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('notifications.settings.push')}</Text>
      {pushEntry === 'iosInstall' ? <IosInstallGuide /> : null}
      {pushEntry === 'openExternal' ? (
        <>
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
            {t('install.kakao.pushBlocked')}
          </Text>
          <Button label={t('install.kakao.open')} variant="secondary" onPress={openInExternalBrowser} />
        </>
      ) : null}
      {pushEntry === 'toggle' ? (
        <Toggle
          value={pushOn}
          disabled={!pushConfigurable}
          onValueChange={(v) => void togglePush(v)}
          accessibilityLabel={t('notifications.settings.push')}
        />
      ) : null}
      {pushEntry === 'toggle' && !pushConfigurable ? (
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
          {t('notifications.settings.pushUnavailable')}
        </Text>
      ) : null}

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('notifications.settings.keys')}</Text>
      {TOGGLE_KEYS.map((key) => (
        <View key={key} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space[3] }}>
          <Text style={{ flex: 1, fontFamily: fontFamily.regular, color: theme.colors.ink }}>
            {t(`notifications.keys.${key}`)}
          </Text>
          <Toggle
            value={!disabled.includes(key)}
            onValueChange={(v) => void toggleKey(key, v)}
            accessibilityLabel={t(`notifications.keys.${key}`)}
          />
        </View>
      ))}

      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
        {t('notifications.settings.quiet', { start: quietStart, end: quietEnd })}
      </Text>
      <Button
        label={t('notifications.settings.saveQuiet')}
        variant="secondary"
        onPress={() => void updateNotificationPrefs({ quiet_start: quietStart, quiet_end: quietEnd }).catch(() => setError(true))}
        accessibilityLabel={t('notifications.settings.saveQuiet')}
      />

      {subscribers !== null ? (
        <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
          {t('notifications.settings.subscribers', { count: subscribers })}
        </Text>
      ) : null}

      {/* unregister helper for tests / cleanup */}
      <Button
        label={t('notifications.settings.unregister')}
        variant="soft"
        onPress={() =>
          void (async () => {
            try {
              await pushRegistrar.unregister();
              setPushOn(false);
            } catch {
              setError(true);
            }
          })()
        }
        accessibilityLabel={t('notifications.settings.unregister')}
      />
    </ScrollScreen>
  );
}
