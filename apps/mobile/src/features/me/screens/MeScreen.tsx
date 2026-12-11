import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, useRouter, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../../lib/auth/AuthContext';
import { getAppEnv } from '../../../lib/env';
import { Badge } from '../../../ui/Badge';
import { Banner } from '../../../ui/Banner';
import { BottomSheet } from '../../../ui/BottomSheet';
import { Button } from '../../../ui/Button';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Skeleton } from '../../../ui/Skeleton';
import { useTheme } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { listMyClubs } from '../../club/membersApi';
import { logout } from '../logout';
import {
  DEFAULT_DISPLAY_PREFS,
  loadDisplayPrefs,
  saveDisplayPrefs,
  TEXT_SIZES,
  THEME_MODES,
  type DisplayPrefs,
} from '../preferences';

const APP_VERSION = '0.1';
const PROVIDERS = ['kakao', 'google', 'apple', 'email'] as const;
type Provider = (typeof PROVIDERS)[number];

type Sheet = 'nickname' | 'themeMode' | 'textSize' | 'logout' | 'delete' | null;

function providerOf(meta: Record<string, unknown> | undefined): Provider | null {
  const value = meta?.provider;
  return PROVIDERS.find((p) => p === value) ?? null;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[2] }}>
      <Text
        accessibilityRole="header"
        style={{ ...theme.text.caption, fontFamily: theme.text.label.fontFamily, color: theme.colors.inkMuted }}
      >
        {title}
      </Text>
      <View
        style={{
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radius.md,
          borderWidth: 1,
          borderColor: theme.colors.line,
          paddingHorizontal: theme.space[4],
        }}
      >
        {children}
      </View>
    </View>
  );
}

function Row({
  title,
  badge,
  value,
  chevron = true,
  muted = false,
  last = false,
  onPress,
  accessibilityLabel,
}: {
  title: string;
  badge?: string;
  value?: string;
  chevron?: boolean;
  muted?: boolean;
  last?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [title, badge, value].filter(Boolean).join(', ')}
      onPress={onPress}
      style={{
        minHeight: theme.size.touchMin + theme.space[1],
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: theme.colors.line,
      }}
    >
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
        <Text
          numberOfLines={1}
          style={{ ...theme.text.body, color: muted ? theme.colors.inkMuted : theme.colors.ink, flexShrink: 1 }}
        >
          {title}
        </Text>
        {badge ? <Badge label={badge} variant="brand-soft" /> : null}
      </View>
      {value || chevron ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {[value, chevron ? '›' : null].filter(Boolean).join(' ')}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** SCR-502 내 정보 — 목업 Me (T-010b, FR-A00, SCR-505·506 진입) */
export function MeScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { ready, session, user, profile, signOut, saveProfileSetup } = useAuth();
  const { activeClubId, setActiveClubId, clubs: storeClubs, setClubs } = useClubStore();

  const [sheet, setSheet] = useState<Sheet>(null);
  const [nickname, setNickname] = useState('');
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<DisplayPrefs>(DEFAULT_DISPLAY_PREFS);
  const [prefsError, setPrefsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [logoutError, setLogoutError] = useState(false);

  const clubsQuery = useQuery({
    queryKey: ['me', 'clubs', user?.id],
    queryFn: listMyClubs,
    enabled: Boolean(user?.id),
  });
  const clubs = clubsQuery.data ?? [];

  useEffect(() => {
    void loadDisplayPrefs().then(setPrefs);
  }, []);

  useEffect(() => {
    if (!clubsQuery.data || storeClubs.length > 0) return;
    setClubs(
      clubsQuery.data.map((c) => ({ id: c.id, name: c.name, sport: c.sport, role: c.role, level: c.level })),
    );
  }, [clubsQuery.data, setClubs, storeClubs.length]);

  if (ready && !session) return <Redirect href={'/login' as Href} />;

  const name = profile?.nickname ?? '';
  const provider = providerOf(user?.app_metadata as Record<string, unknown> | undefined);
  const activeLevel = clubs.find((c) => c.id === activeClubId)?.level;
  const level = activeLevel ?? (clubs.length ? Math.max(...clubs.map((c) => c.level)) : null);
  const meta = [
    level !== null ? t('me.profile.level', { level }) : null,
    provider ? t(`me.profile.provider.${provider}`) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/home' as Href);
  }

  function openNickname() {
    setNickname(name);
    setNicknameError(null);
    setSheet('nickname');
  }

  async function saveNickname() {
    const next = nickname.trim();
    if (next.length < 1 || next.length > 20) {
      setNicknameError(t('me.profile.nicknameInvalid'));
      return;
    }
    setBusy(true);
    try {
      await saveProfileSetup({ nickname: next, locale: profile?.locale ?? 'ko' });
      setSheet(null);
      setNotice(t('me.profile.saved'));
    } catch {
      setNicknameError(t('me.profile.saveError'));
    } finally {
      setBusy(false);
    }
  }

  async function pickPref(patch: Partial<DisplayPrefs>) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setSheet(null);
    setPrefsError(false);
    try {
      await saveDisplayPrefs(next);
      setNotice(t('me.settings.savedNote'));
    } catch {
      setPrefsError(true);
    }
  }

  async function confirmLogout() {
    setBusy(true);
    setLogoutError(false);
    try {
      await logout({ signOut, queryClient });
      setSheet(null);
      router.replace('/login' as Href);
    } catch {
      setLogoutError(true);
    } finally {
      setBusy(false);
    }
  }

  function openClubProfile(clubId: string) {
    setActiveClubId(clubId);
    router.push('/club/display-name' as Href);
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: insets.top }}>
      <ScreenHeader title={t('me.title')} leading={{ kind: 'back', label: t('me.back'), onPress: goBack }} />
      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          paddingBottom: theme.space[8] + insets.bottom,
          gap: theme.space[4],
        }}
      >
        {notice ? <Banner tone="info" message={notice} /> : null}
        {prefsError ? <Banner tone="danger" message={t('me.settings.saveError')} /> : null}

        <View
          accessibilityLabel={[name, meta].filter(Boolean).join(', ')}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space[3],
            padding: theme.space[4],
            backgroundColor: theme.colors.surface,
            borderRadius: theme.radius.md,
            borderWidth: 1,
            borderColor: theme.colors.line,
          }}
        >
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              width: theme.size.buttonLg,
              height: theme.size.buttonLg,
              borderRadius: theme.radius.pill,
              backgroundColor: theme.colors.brandSoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ ...theme.text.heading, fontFamily: theme.text.title.fontFamily, color: theme.colors.brandText }}>
              {name.slice(0, 1) || t('topBar.profileInitial')}
            </Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ ...theme.text.heading, fontFamily: theme.text.title.fontFamily, color: theme.colors.ink }}>
              {name}
            </Text>
            {meta ? (
              <Text numberOfLines={1} style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {meta}
              </Text>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('me.profile.editNickname')}
            onPress={openNickname}
            style={{ minHeight: theme.size.touchMin, justifyContent: 'center' }}
          >
            <Text style={{ ...theme.text.label, fontFamily: theme.text.title.fontFamily, color: theme.colors.brandText }}>
              {t('me.profile.editNickname')}
            </Text>
          </Pressable>
        </View>

        <Section title={t('me.clubs.title')}>
          {clubsQuery.isLoading ? (
            <View style={{ paddingVertical: theme.space[3], gap: theme.space[3] }}>
              <Skeleton height={theme.space[6]} />
              <Skeleton height={theme.space[6]} />
            </View>
          ) : clubsQuery.isError ? (
            <View style={{ paddingVertical: theme.space[3], gap: theme.space[2] }}>
              <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>{t('me.clubs.error')}</Text>
              <Button label={t('me.clubs.retry')} variant="secondary" onPress={() => void clubsQuery.refetch()} />
            </View>
          ) : clubs.length === 0 ? (
            <View style={{ paddingVertical: theme.space[3], gap: theme.space[2] }}>
              <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>{t('me.clubs.empty')}</Text>
              <Button label={t('me.clubs.emptyCta')} variant="soft" onPress={() => router.push('/start' as Href)} />
            </View>
          ) : (
            clubs.map((club, i) => {
              const role = t(`me.clubs.role.${club.role}`);
              return (
                <Row
                  key={club.id}
                  title={club.name}
                  badge={role}
                  value={t('me.clubs.profile')}
                  last={i === clubs.length - 1}
                  onPress={() => openClubProfile(club.id)}
                  accessibilityLabel={t('me.clubs.profileA11y', { name: club.name, role })}
                />
              );
            })
          )}
        </Section>

        <Section title={t('me.settings.title')}>
          <Row
            title={t('me.settings.notifications')}
            onPress={() => router.push('/notifications/settings' as Href)}
          />
          <Row
            title={t('me.settings.themeMode')}
            value={t(`me.settings.themeModes.${prefs.themeMode}`)}
            onPress={() => setSheet('themeMode')}
          />
          <Row
            title={t('me.settings.textSize')}
            value={t(`me.settings.textSizes.${prefs.textSize}`)}
            last
            onPress={() => setSheet('textSize')}
          />
        </Section>

        <Section title={t('me.account.title')}>
          <Row
            title={t('me.account.logout')}
            chevron={false}
            onPress={() => {
              setLogoutError(false);
              setSheet('logout');
            }}
          />
          <Row title={t('me.account.delete')} muted last onPress={() => setSheet('delete')} />
        </Section>

        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted, textAlign: 'center' }}>
          {[
            t('me.footer.version', { version: APP_VERSION, env: getAppEnv() === 'production' ? 'prod' : 'dev' }),
            t('me.footer.terms'),
            t('me.footer.privacy'),
          ].join(' · ')}
        </Text>
      </ScrollView>

      <BottomSheet
        visible={sheet === 'nickname'}
        title={t('me.profile.editNickname')}
        closeLabel={t('me.settings.close')}
        onClose={() => setSheet(null)}
      >
        {nicknameError ? <Banner tone="danger" message={nicknameError} /> : null}
        <TextInput
          value={nickname}
          onChangeText={setNickname}
          maxLength={20}
          autoFocus
          accessibilityLabel={t('me.profile.nicknameLabel')}
          style={{
            ...theme.text.body,
            minHeight: theme.size.touchMin,
            borderWidth: 1,
            borderColor: theme.colors.lineStrong,
            borderRadius: theme.radius.sm,
            paddingHorizontal: theme.space[3],
            color: theme.colors.ink,
            backgroundColor: theme.colors.surface,
          }}
        />
        <Button label={t('me.profile.save')} loading={busy} onPress={() => void saveNickname()} />
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'themeMode'}
        title={t('me.settings.themeMode')}
        closeLabel={t('me.settings.close')}
        onClose={() => setSheet(null)}
      >
        {THEME_MODES.map((mode) => (
          <Button
            key={mode}
            label={t(`me.settings.themeModes.${mode}`)}
            variant={prefs.themeMode === mode ? 'soft' : 'secondary'}
            selected={prefs.themeMode === mode}
            onPress={() => void pickPref({ themeMode: mode })}
          />
        ))}
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'textSize'}
        title={t('me.settings.textSize')}
        closeLabel={t('me.settings.close')}
        onClose={() => setSheet(null)}
      >
        {TEXT_SIZES.map((size) => (
          <Button
            key={size}
            label={t(`me.settings.textSizes.${size}`)}
            variant={prefs.textSize === size ? 'soft' : 'secondary'}
            selected={prefs.textSize === size}
            onPress={() => void pickPref({ textSize: size })}
          />
        ))}
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'logout'}
        title={t('me.account.logoutConfirmTitle')}
        closeLabel={t('me.account.logoutCancel')}
        onClose={() => setSheet(null)}
      >
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>{t('me.account.logoutConfirmBody')}</Text>
        {logoutError ? <Banner tone="danger" message={t('me.account.logoutError')} /> : null}
        <Button label={t('me.account.logoutConfirm')} loading={busy} onPress={() => void confirmLogout()} />
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'delete'}
        title={t('me.account.deleteSoonTitle')}
        closeLabel={t('me.account.close')}
        onClose={() => setSheet(null)}
      >
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>{t('me.account.deleteSoonBody')}</Text>
      </BottomSheet>
    </View>
  );
}
