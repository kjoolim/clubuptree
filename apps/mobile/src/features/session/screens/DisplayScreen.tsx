import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Animated,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { getSiteUrl } from '../../../lib/env';
import { Badge } from '../../../ui/Badge';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { Skeleton } from '../../../ui/Skeleton';
import { colors, fontFamily, radius, space, text as textTokens } from '../../../ui/tokens';
import QRCode from 'react-native-qrcode-svg';

import { checkIn, courtFinish, courtStart } from '../api';
import { fetchDisplaySnapshot } from '../displayApi';
import {
  buildDisplayView,
  formatClock,
  type DisplayCourtCard,
  type DisplayViewModel,
} from '../displayView';

/** 목업 BadmintonDisplay 톤 — tokens만 사용 (light.ink / dark.surfaceAlt / accent) */
const D = {
  bg: colors.light.ink,
  card: colors.dark.surfaceAlt,
  ink: colors.dark.ink,
  muted: colors.dark.inkMuted,
  accent: colors.light.accent,
  onAccent: colors.light.onAccent,
};

const POLL_MS = 5_000;

/** SCR-613 큰 화면 · 입구 태블릿 (FR-I11) */
export function DisplayScreen({ token }: { token: string }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const [view, setView] = useState<DisplayViewModel | null>(null);
  const [gone, setGone] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const blink = useRef(new Animated.Value(1)).current;

  const refresh = useCallback(async () => {
    try {
      const snap = await fetchDisplaySnapshot(token);
      setView(buildDisplayView(snap, Date.now()));
      setGone(false);
      setLoadError(false);
    } catch (e) {
      if (e instanceof Error && e.name === 'GONE') {
        setGone(true);
        setView(null);
        return;
      }
      setLoadError(true);
    }
  }, [token]);

  useEffect(() => {
    void refresh();
    const poll = setInterval(() => void refresh(), POLL_MS);
    const clock = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [refresh]);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(blink, { toValue: 0.35, duration: 600, useNativeDriver: true }),
        Animated.timing(blink, { toValue: 1, duration: 600, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [blink]);

  async function onCheckIn(userId: string) {
    if (!view) return;
    setActionError(null);
    try {
      await checkIn(view.sessionId, userId);
      await refresh();
    } catch {
      setActionError(t('session.display.kioskError'));
    }
  }

  async function onCourtPress(court: DisplayCourtCard) {
    if (!view?.kioskEnabled || !user || !court.gameId) return;
    setActionError(null);
    try {
      if (court.kind === 'called') {
        await courtStart(court.gameId);
      } else if (court.kind === 'playing' || court.kind === 'overtime') {
        const scores =
          court.scoreT1 != null && court.scoreT2 != null
            ? [{ t1: court.scoreT1, t2: court.scoreT2 }]
            : [{ t1: 0, t2: 0 }];
        await courtFinish(court.gameId, view.sessionId, scores);
      }
      await refresh();
    } catch {
      setActionError(t('session.display.kioskError'));
    }
  }

  if (gone) {
    return (
      <View
        style={{ flex: 1, backgroundColor: D.bg, alignItems: 'center', justifyContent: 'center', padding: space[6] }}
        accessibilityRole="summary"
        accessibilityLabel={t('session.display.gone')}
      >
        <Text style={{ ...textTokens.title, color: D.ink, fontFamily: fontFamily.bold }}>
          {t('session.display.gone')}
        </Text>
      </View>
    );
  }

  if (!view) {
    return (
      <View style={{ flex: 1, backgroundColor: D.bg, padding: space[6], gap: space[3] }}>
        {loadError ? (
          <>
            <Banner tone="danger" message={t('session.display.loadError')} />
            <Button label={t('session.display.retry')} onPress={() => void refresh()} />
          </>
        ) : (
          <Skeleton height={space[8] * 8} />
        )}
      </View>
    );
  }

  const qrValue = `${getSiteUrl()}${view.checkInPath}`;
  const landscape = width >= 900;
  const kioskInteractive = view.kioskEnabled && Boolean(user);

  return (
    <View
      style={{ flex: 1, backgroundColor: D.bg, padding: space[6] }}
      accessibilityRole="summary"
      accessibilityLabel={t('session.display.a11y', { title: view.title })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[4], marginBottom: space[4] }}>
        <Text
          style={{
            fontSize: 26,
            lineHeight: 32,
            fontFamily: fontFamily.bold,
            color: D.ink,
            flexShrink: 1,
          }}
        >
          {view.title}
        </Text>
        <Text style={{ ...textTokens.body, color: D.muted, flexShrink: 0 }}>
          {t('session.display.meta', {
            count: view.meta.checkedIn,
            format: view.meta.formatLabel || t('session.display.formatFallback'),
          })}
        </Text>
        <Text
          style={{
            marginLeft: 'auto',
            fontSize: 26,
            fontFamily: fontFamily.bold,
            color: D.ink,
            fontVariant: ['tabular-nums'],
          }}
          accessibilityLabel={t('session.display.clock', { time: formatClock(nowMs) })}
        >
          {formatClock(nowMs)}
        </Text>
      </View>

      {actionError ? <Banner tone="danger" message={actionError} /> : null}
      {view.kioskEnabled && !user ? (
        <Banner tone="warning" message={t('session.display.kioskLoginHint')} />
      ) : null}

      <View style={{ flex: 1, flexDirection: landscape ? 'row' : 'column', gap: space[4] }}>
        <View
          style={{
            flex: landscape ? 3 : undefined,
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: space[3],
          }}
        >
          {view.courts.map((c) => (
            <CourtTile
              key={c.no}
              court={c}
              blink={blink}
              interactive={kioskInteractive}
              onPress={() => void onCourtPress(c)}
              labels={{
                courtLabel: t('session.display.courtLabel', { label: c.label }),
                enterPlease: t('session.display.enterPlease'),
                overtime:
                  c.elapsedMin != null
                    ? t('session.display.overtime', { n: c.elapsedMin })
                    : '',
                minutes:
                  c.elapsedMin != null
                    ? t('session.display.minutes', { n: c.elapsedMin })
                    : '',
                blocked: t('session.display.blocked'),
                courtEmpty: t('session.display.courtEmpty'),
                kioskStart: t('session.display.kioskStart', { label: c.label }),
                kioskFinish: t('session.display.kioskFinish', { label: c.label }),
              }}
            />
          ))}
        </View>

        <View style={{ flex: landscape ? 2 : undefined, gap: space[3], minWidth: landscape ? 280 : undefined }}>
          <View
            style={{
              flex: 1,
              backgroundColor: D.card,
              borderRadius: radius.lg,
              padding: space[4],
              minHeight: space[8] * 4,
            }}
          >
            <Text style={{ ...textTokens.bodyStrong, color: D.ink, marginBottom: space[2] }}>
              {t('session.display.next')}
            </Text>
            {view.nextLines.length === 0 && view.soloWaiting === 0 ? (
              <Text style={{ ...textTokens.body, color: D.muted }}>{t('session.display.nextEmpty')}</Text>
            ) : (
              <View style={{ gap: space[1] }}>
                {view.nextLines.map((n) => (
                  <Text key={n.rank} style={{ ...textTokens.body, color: D.ink, lineHeight: 28 }}>
                    <Text style={{ color: D.accent, fontFamily: fontFamily.bold }}>{n.rank}</Text>
                    {`  ${n.label}`}
                  </Text>
                ))}
                {view.soloWaiting > 0 ? (
                  <Text style={{ ...textTokens.body, color: D.ink, lineHeight: 28 }}>
                    <Text style={{ color: D.accent, fontFamily: fontFamily.bold }}>
                      {view.nextLines.length + 1}
                    </Text>
                    {`  ${t('session.display.soloWaiting', { count: view.soloWaiting })}`}
                  </Text>
                ) : null}
              </View>
            )}
          </View>

          <View
            style={{
              backgroundColor: colors.light.surface,
              borderRadius: radius.lg,
              padding: space[4],
              flexDirection: 'row',
              alignItems: 'center',
              gap: space[4],
            }}
          >
            <View
              accessibilityRole="image"
              accessibilityLabel={t('session.display.qr')}
              style={{
                width: space[8] * 3,
                height: space[8] * 3,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.light.surface,
              }}
            >
              <QRCode
                value={qrValue}
                size={space[8] * 3}
                color={colors.light.ink}
                backgroundColor={colors.light.surface}
                ecl="M"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ ...textTokens.bodyStrong, color: colors.light.ink }}>
                {t('session.display.qrTitle')}
              </Text>
              <Text style={{ ...textTokens.body, color: colors.light.inkMuted }}>
                {t('session.display.qrHint')}
              </Text>
            </View>
          </View>

          {kioskInteractive && view.checkInList.length > 0 ? (
            <View
              style={{
                backgroundColor: D.card,
                borderRadius: radius.lg,
                padding: space[3],
                maxHeight: space[8] * 5,
              }}
            >
              <Text style={{ ...textTokens.bodyStrong, color: D.ink, marginBottom: space[2] }}>
                {t('session.display.kioskCheckIn')}
              </Text>
              <ScrollView>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
                  {view.checkInList.map((p) => (
                    <Pressable
                      key={p.user_id}
                      accessibilityRole="button"
                      accessibilityLabel={
                        p.is_placeholder
                          ? `${t('session.display.kioskCheckInName', { name: p.name })}, ${t('roster.badgeNotJoined')}`
                          : t('session.display.kioskCheckInName', { name: p.name })
                      }
                      onPress={() => void onCheckIn(p.user_id)}
                      style={{
                        minHeight: 48,
                        paddingHorizontal: space[3],
                        justifyContent: 'center',
                        borderRadius: radius.md,
                        backgroundColor: colors.dark.brandSoft,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: space[2],
                      }}
                    >
                      <Text style={{ ...textTokens.bodyStrong, color: D.ink }}>{p.name}</Text>
                      {p.is_placeholder ? (
                        <Badge label={t('roster.badgeNotJoined')} variant="warning-soft" />
                      ) : null}
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function CourtTile({
  court,
  blink,
  interactive,
  onPress,
  labels,
}: {
  court: DisplayCourtCard;
  blink: Animated.Value;
  interactive: boolean;
  onPress: () => void;
  labels: {
    courtLabel: string;
    enterPlease: string;
    overtime: string;
    minutes: string;
    blocked: string;
    courtEmpty: string;
    kioskStart: string;
    kioskFinish: string;
  };
}) {
  const called = court.kind === 'called';
  const overtime = court.kind === 'overtime';
  const bg = called ? D.accent : D.card;
  const fg = called ? D.onAccent : D.ink;
  const muted = called ? D.onAccent : D.muted;

  const headerRight = (() => {
    if (called) return labels.enterPlease;
    if (overtime && court.elapsedMin != null) return labels.overtime;
    if (court.elapsedMin != null) return labels.minutes;
    if (court.blocked) return labels.blocked;
    return '';
  })();

  const tile = (
    <Animated.View
      style={{
        minHeight: space[8] * 3,
        backgroundColor: bg,
        borderRadius: radius.lg,
        padding: space[4],
        opacity: called ? blink : 1,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ ...textTokens.bodyStrong, color: fg, fontSize: 20 }}>{labels.courtLabel}</Text>
        {headerRight ? (
          <Text
            style={{
              ...textTokens.body,
              color: overtime ? D.accent : muted,
              fontFamily: overtime || called ? fontFamily.bold : fontFamily.regular,
            }}
          >
            {headerRight}
          </Text>
        ) : null}
      </View>

      {court.kind === 'empty' ? (
        <Text style={{ ...textTokens.body, color: muted, marginTop: space[3] }}>
          {labels.courtEmpty}
        </Text>
      ) : (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: space[3],
            gap: space[3],
          }}
        >
          <Text
            style={{
              flex: 1,
              fontSize: called ? 26 : 22,
              lineHeight: called ? 36 : 32,
              color: fg,
              fontFamily: called ? fontFamily.bold : fontFamily.regular,
            }}
          >
            {court.namesLine1}
            {'\n'}
            {court.namesLine2}
          </Text>
          {!called && court.scoreT1 != null && court.scoreT2 != null ? (
            <Text
              style={{
                fontSize: 56,
                lineHeight: 60,
                fontFamily: fontFamily.bold,
                color: fg,
                textAlign: 'right',
                fontVariant: ['tabular-nums'],
              }}
            >
              {court.scoreT1}
              {'\n'}
              {court.scoreT2}
            </Text>
          ) : null}
        </View>
      )}
    </Animated.View>
  );

  const wrapStyle = { flexGrow: 1, flexBasis: '47%' as const, minWidth: 240 };

  if (!interactive || court.kind === 'empty' || !court.gameId) {
    return <View style={wrapStyle}>{tile}</View>;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={called ? labels.kioskStart : labels.kioskFinish}
      onPress={onPress}
      style={wrapStyle}
    >
      {tile}
    </Pressable>
  );
}
