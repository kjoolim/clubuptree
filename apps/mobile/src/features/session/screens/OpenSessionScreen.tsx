import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { Button } from '../../../ui/Button';
import { Card } from '../../../ui/Card';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Skeleton } from '../../../ui/Skeleton';
import { useTheme } from '../../../ui/theme';
import { getBmSettings, type BmFormat } from '../../club/gradesApi';
import { getEventDetail } from '../../events/rsvpApi';
import { defaultCourts } from '../boardView';
import { getOpenSessionForEvent, openSession } from '../api';

/** SCR-612 게임판 열기 (FR-I03) */
export function OpenSessionScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const [title, setTitle] = useState<string | null>(null);
  const [formats, setFormats] = useState<BmFormat[]>([]);
  const [formatId, setFormatId] = useState<string | null>(null);
  const [courtCount, setCourtCount] = useState(4);
  const [kioskEnabled, setKioskEnabled] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!eventId) return;
    setLoadError(false);
    try {
      const existing = await getOpenSessionForEvent(eventId);
      if (existing) {
        router.replace(`/session/${existing.id}` as Href);
        return;
      }
      const detail = await getEventDetail(eventId);
      setTitle(detail.event.title);
      const bm = await getBmSettings(detail.event.club_id);
      setFormats(bm.bm_formats);
      setFormatId(bm.bm_formats[0]?.id ?? null);
    } catch {
      setLoadError(true);
    }
  }, [eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit() {
    if (!eventId || !formatId) return;
    const fmt = formats.find((f) => f.id === formatId);
    if (!fmt) return;
    setBusy(true);
    setErrorKey(null);
    try {
      const id = await openSession({
        event_id: eventId,
        courts: defaultCourts(courtCount, (no) => t('session.open.courtName', { no })),
        default_format: fmt,
        kiosk_enabled: kioskEnabled,
      });
      router.replace(`/session/${id}` as Href);
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      setErrorKey(
        name === 'FORBIDDEN'
          ? 'session.open.forbidden'
          : name === 'CONFLICT'
            ? 'session.open.conflict'
            : 'session.open.error',
      );
    } finally {
      setBusy(false);
    }
  }

  if (loadError || !title) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        <ScreenHeader
          title={t('session.open.title')}
          leading={{
            kind: 'back',
            label: t('session.open.back'),
            onPress: () => (router.canGoBack() ? router.back() : router.replace('/home' as Href)),
          }}
        />
        <View style={{ padding: theme.space[4] }}>
          {loadError ? (
            <>
              <Banner tone="danger" message={t('session.open.loadError')} />
              <Button label={t('session.open.retry')} onPress={() => void load()} />
            </>
          ) : (
            <Skeleton height={theme.size.buttonLg * 4} />
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('session.open.title')}
        leading={{
          kind: 'back',
          label: t('session.open.back'),
          onPress: () => (router.canGoBack() ? router.back() : router.replace('/home' as Href)),
        }}
      />
      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          gap: theme.space[4],
          paddingBottom: theme.space[8],
        }}
      >
        <Text style={{ ...theme.text.title, color: theme.colors.ink }}>{title}</Text>
        {errorKey ? <Banner tone="danger" message={t(errorKey)} /> : null}

        <Card>
          <Text style={{ ...theme.text.label, color: theme.colors.inkMuted }}>
            {t('session.open.courts')}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3], marginTop: theme.space[2] }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('session.open.courtsLess')}
              onPress={() => setCourtCount((n) => Math.max(1, n - 1))}
              style={{
                minWidth: theme.size.touchMin,
                minHeight: theme.size.touchMin,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: theme.radius.md,
                backgroundColor: theme.colors.surfaceAlt,
              }}
            >
              <Text style={{ ...theme.text.title, color: theme.colors.ink }}>−</Text>
            </Pressable>
            <Text
              accessibilityRole="text"
              accessibilityLabel={t('session.open.courtsValue', { count: courtCount })}
              style={{ ...theme.text.title, color: theme.colors.ink, minWidth: 48, textAlign: 'center' }}
            >
              {t('session.open.courtsValue', { count: courtCount })}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('session.open.courtsMore')}
              onPress={() => setCourtCount((n) => Math.min(20, n + 1))}
              style={{
                minWidth: theme.size.touchMin,
                minHeight: theme.size.touchMin,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: theme.radius.md,
                backgroundColor: theme.colors.surfaceAlt,
              }}
            >
              <Text style={{ ...theme.text.title, color: theme.colors.ink }}>+</Text>
            </Pressable>
          </View>
        </Card>

        <Card>
          <Text style={{ ...theme.text.label, color: theme.colors.inkMuted }}>
            {t('session.open.format')}
          </Text>
          <View style={{ gap: theme.space[2], marginTop: theme.space[2] }}>
            {formats.map((f) => {
              const selected = f.id === formatId;
              return (
                <Pressable
                  key={f.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={f.label}
                  onPress={() => setFormatId(f.id)}
                  style={{
                    minHeight: theme.size.touchMin,
                    paddingHorizontal: theme.space[3],
                    justifyContent: 'center',
                    borderRadius: theme.radius.md,
                    borderWidth: 1,
                    borderColor: selected ? theme.colors.brand : theme.colors.line,
                    backgroundColor: selected ? theme.colors.brandSoft : theme.colors.surface,
                  }}
                >
                  <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>{f.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card>
          <Text style={{ ...theme.text.label, color: theme.colors.inkMuted }}>
            {t('session.open.kiosk')}
          </Text>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted, marginTop: theme.space[1] }}>
            {t('session.open.kioskHint')}
          </Text>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: kioskEnabled }}
            accessibilityLabel={kioskEnabled ? t('session.open.kioskOff') : t('session.open.kioskOn')}
            onPress={() => setKioskEnabled((v) => !v)}
            style={{
              minHeight: theme.size.touchMin,
              marginTop: theme.space[3],
              paddingHorizontal: theme.space[3],
              justifyContent: 'center',
              borderRadius: theme.radius.md,
              borderWidth: 1,
              borderColor: kioskEnabled ? theme.colors.brand : theme.colors.line,
              backgroundColor: kioskEnabled ? theme.colors.brandSoft : theme.colors.surface,
            }}
          >
            <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
              {kioskEnabled ? t('session.open.kioskOff') : t('session.open.kioskOn')}
            </Text>
          </Pressable>
        </Card>
      </ScrollView>
      <BottomActionBar
        actions={[
          {
            label: t('session.open.submit'),
            onPress: () => void submit(),
            variant: 'primary',
            disabled: busy || !formatId,
          },
        ]}
      />
    </View>
  );
}
