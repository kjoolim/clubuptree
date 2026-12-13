import { useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { getSiteUrl } from '../../../lib/env';
import { shareText } from '../../../lib/platform/shareImage';
import { Banner } from '../../../ui/Banner';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { Card } from '../../../ui/Card';
import { ScrollScreen } from '../../../ui/ScrollScreen';
import { useTheme } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { createRosterLink, listRosterMembers, rosterAdd, type RosterMember } from '../api';

/** SCR-431 명부 관리 · 계정 연결 링크 보내기 (T-019a, FR-A21·A22) */
export function RosterScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const me = clubs.find((c) => c.id === activeClubId);
  const isAdmin = me?.role === 'owner' || me?.role === 'admin';
  const clubName = me?.name ?? '';

  const [name, setName] = useState('');
  const [paste, setPaste] = useState('');
  const [members, setMembers] = useState<RosterMember[]>([]);
  const [busy, setBusy] = useState(false);
  const [linkBusyId, setLinkBusyId] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [infoKey, setInfoKey] = useState<string | null>(null);
  const [okCount, setOkCount] = useState(0);

  const reload = useCallback(async () => {
    if (!activeClubId || !isAdmin) return;
    const rows = await listRosterMembers(activeClubId);
    setMembers(rows);
  }, [activeClubId, isAdmin]);

  useFocusEffect(
    useCallback(() => {
      if (!activeClubId || !isAdmin) return;
      let alive = true;
      setErrorKey(null);
      void reload().catch(() => {
        if (alive) setErrorKey('roster.loadError');
      });
      return () => {
        alive = false;
      };
    }, [activeClubId, isAdmin, reload]),
  );

  async function addOne() {
    if (!activeClubId || !name.trim()) return;
    setBusy(true);
    setErrorKey(null);
    setInfoKey(null);
    try {
      const rows = await rosterAdd(activeClubId, [{ display_name: name.trim() }]);
      setOkCount(rows.length);
      setName('');
      await reload();
    } catch {
      setErrorKey('roster.error');
    } finally {
      setBusy(false);
    }
  }

  async function addPaste() {
    if (!activeClubId) return;
    const rows = paste
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((display_name) => ({ display_name: display_name.slice(0, 20) }));
    if (rows.length === 0) return;
    setBusy(true);
    setErrorKey(null);
    setInfoKey(null);
    try {
      const created = await rosterAdd(activeClubId, rows);
      setOkCount(created.length);
      setPaste('');
      await reload();
    } catch {
      setErrorKey('roster.error');
    } finally {
      setBusy(false);
    }
  }

  async function shareLink(member: RosterMember) {
    if (!activeClubId) return;
    setLinkBusyId(member.user_id);
    setErrorKey(null);
    setInfoKey(null);
    try {
      const created = await createRosterLink(activeClubId, member.user_id);
      // 미소유 도메인 하드코딩 금지 — 웹앱 공개 URL (T-013 리뷰 / T-026)
      const origin =
        typeof window !== 'undefined' && window.location?.origin
          ? window.location.origin
          : getSiteUrl().replace(/\/$/, '');
      const title = t('roster.shareTitle', { club: clubName });
      const url = `${origin}${created.url}`;
      const text = `${t('roster.shareBody', { name: member.name })}\n${url}`;
      const result = await shareText(title, text);
      setInfoKey(
        result === 'copied'
          ? 'roster.linkCopied'
          : result === 'shared'
            ? 'roster.linkShared'
            : 'roster.linkFailed',
      );
    } catch {
      setErrorKey('roster.linkError');
    } finally {
      setLinkBusyId(null);
    }
  }

  if (!isAdmin) {
    return (
      <ScrollScreen
        title={t('roster.title')}
        backLabel={t('me.back')}
        fallbackHref={'/club' as Href}
      >
        <Banner tone="danger" message={t('roster.forbidden')} />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen
      title={t('roster.title')}
      backLabel={t('me.back')}
      fallbackHref={'/club' as Href}
      contentContainerStyle={{ gap: theme.space[3] }}
    >
      {errorKey ? <Banner tone="danger" message={t(errorKey)} /> : null}
      {infoKey ? <Banner tone="info" message={t(infoKey)} /> : null}
      {okCount > 0 ? <Banner tone="info" message={t('roster.added', { count: okCount })} /> : null}

      <Text accessibilityRole="header" style={{ ...theme.text.label, color: theme.colors.inkMuted }}>
        {t('roster.listSection', { count: members.length })}
      </Text>

      {members.length === 0 ? (
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t('roster.empty')}
        </Text>
      ) : (
        members.map((row) => {
          const busyLink = linkBusyId === row.user_id;
          const meta = [
            row.birth_year != null ? String(row.birth_year) : null,
            row.gender ? t(`roster.gender.${row.gender}`) : null,
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <Card
              key={row.user_id}
              accessibilityLabel={t('roster.rowA11y', { name: row.name })}
            >
              <View style={{ gap: theme.space[3] }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.space[2],
                    flexWrap: 'wrap',
                  }}
                >
                  <Text style={{ ...theme.text.heading, color: theme.colors.ink, flex: 1 }}>
                    {row.name}
                  </Text>
                  <Badge label={t('roster.badge')} />
                </View>
                {meta ? (
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{meta}</Text>
                ) : null}
                <Button
                  label={t('roster.sendLink')}
                  variant="secondary"
                  loading={busyLink}
                  disabled={busyLink || busy}
                  onPress={() => void shareLink(row)}
                  accessibilityLabel={t('roster.sendLinkA11y', { name: row.name })}
                />
              </View>
            </Card>
          );
        })
      )}

      <Text accessibilityRole="header" style={{ ...theme.text.label, color: theme.colors.inkMuted }}>
        {t('roster.addSection')}
      </Text>

      <TextInput
        value={name}
        onChangeText={setName}
        placeholder={t('roster.namePlaceholder')}
        accessibilityLabel={t('roster.namePlaceholder')}
        placeholderTextColor={theme.colors.inkMuted}
        style={{
          borderWidth: 1,
          borderColor: theme.colors.lineStrong,
          borderRadius: theme.radius.md,
          minHeight: theme.size.touchMin,
          paddingHorizontal: theme.space[3],
          color: theme.colors.ink,
          backgroundColor: theme.colors.surface,
          ...theme.text.body,
        }}
      />
      <Button
        label={t('roster.addOne')}
        onPress={() => void addOne()}
        loading={busy}
        accessibilityLabel={t('roster.addOne')}
      />
      <TextInput
        value={paste}
        onChangeText={setPaste}
        multiline
        placeholder={t('roster.pastePlaceholder')}
        accessibilityLabel={t('roster.pastePlaceholder')}
        placeholderTextColor={theme.colors.inkMuted}
        style={{
          borderWidth: 1,
          borderColor: theme.colors.lineStrong,
          borderRadius: theme.radius.md,
          minHeight: 120,
          padding: theme.space[3],
          color: theme.colors.ink,
          backgroundColor: theme.colors.surface,
          ...theme.text.body,
          textAlignVertical: 'top',
        }}
      />
      <Button
        label={t('roster.addPaste')}
        onPress={() => void addPaste()}
        loading={busy}
        variant="secondary"
        accessibilityLabel={t('roster.addPaste')}
      />
    </ScrollScreen>
  );
}
