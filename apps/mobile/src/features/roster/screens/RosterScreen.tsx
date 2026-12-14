import { useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { getSiteUrl } from '../../../lib/env';
import { shareText } from '../../../lib/platform/shareImage';
import { Banner } from '../../../ui/Banner';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { Card } from '../../../ui/Card';
import { Chip } from '../../../ui/Chip';
import { ScrollScreen } from '../../../ui/ScrollScreen';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import {
  createRosterLink,
  getMemberPrivate,
  listRosterMembers,
  rosterAdd,
  type MemberGender,
  type MemberPrivate,
  type RosterMember,
} from '../api';
import { MemberPrivateEditSheet } from '../components/MemberPrivateEditSheet';
import {
  applyRosterPrivateFields,
  rosterRowMeta,
  type RosterPrivateListFields,
} from '../rosterView';

/** SCR-431 명부 관리 · 계정 연결 링크 · 개인 항목 (T-019a, FR-A21·A22) */
export function RosterScreen() {
  const { t } = useTranslation();
  const tr = (key: string, opts?: Record<string, unknown>) => t(key, opts ?? {});
  const theme = useTheme();
  const params = useLocalSearchParams<{ genderMissing?: string }>();
  const { activeClubId, clubs } = useClubStore();
  const me = clubs.find((c) => c.id === activeClubId);
  const isAdmin = me?.role === 'owner' || me?.role === 'admin';
  const clubName = me?.name ?? '';

  const [name, setName] = useState('');
  const [addGender, setAddGender] = useState<MemberGender | ''>('');
  const [paste, setPaste] = useState('');
  const [members, setMembers] = useState<RosterMember[]>([]);
  const [busy, setBusy] = useState(false);
  const [linkBusyId, setLinkBusyId] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [infoKey, setInfoKey] = useState<string | null>(null);
  const [okCount, setOkCount] = useState(0);
  const [genderMissingOnly, setGenderMissingOnly] = useState(
    () => params.genderMissing === '1' || params.genderMissing === 'true',
  );
  const [editMember, setEditMember] = useState<RosterMember | null>(null);
  const [editInitial, setEditInitial] = useState<MemberPrivate | null>(null);

  useEffect(() => {
    if (params.genderMissing === '1' || params.genderMissing === 'true') {
      setGenderMissingOnly(true);
    }
  }, [params.genderMissing]);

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

  const visibleMembers = useMemo(() => {
    if (!genderMissingOnly) return members;
    return members.filter((m) => m.gender == null);
  }, [members, genderMissingOnly]);

  async function openEdit(row: RosterMember) {
    if (!activeClubId) return;
    setErrorKey(null);
    try {
      const priv = await getMemberPrivate(activeClubId, row.user_id);
      setEditInitial({
        birth_year: priv.birth_year ?? row.birth_year ?? null,
        gender: priv.gender ?? row.gender ?? null,
        joined_year: priv.joined_year ?? row.joined_year ?? null,
        tags: priv.tags ?? [],
        memo: priv.memo ?? null,
      });
      setEditMember(row);
    } catch {
      setErrorKey('roster.edit.error');
    }
  }

  async function addOne() {
    if (!activeClubId || !name.trim()) return;
    setBusy(true);
    setErrorKey(null);
    setInfoKey(null);
    try {
      const rows = await rosterAdd(activeClubId, [
        {
          display_name: name.trim(),
          ...(addGender ? { gender: addGender } : {}),
        },
      ]);
      setOkCount(rows.length);
      setName('');
      setAddGender('');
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

      <Chip
        label={t('roster.filter.genderMissing')}
        selected={genderMissingOnly}
        onPress={() => setGenderMissingOnly((v) => !v)}
        accessibilityLabel={t('roster.filter.genderMissing')}
      />

      <Text accessibilityRole="header" style={{ ...theme.text.label, color: theme.colors.inkMuted }}>
        {t('roster.listSection', { count: visibleMembers.length })}
      </Text>

      {visibleMembers.length === 0 ? (
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {genderMissingOnly ? t('roster.filter.empty') : t('roster.empty')}
        </Text>
      ) : (
        visibleMembers.map((row) => {
          const busyLink = linkBusyId === row.user_id;
          const meta = rosterRowMeta(row, tr);
          return (
            <Card key={row.user_id} accessibilityLabel={t('roster.rowA11y', { name: row.name })}>
              <View style={{ gap: theme.space[3] }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('roster.edit.openA11y', { name: row.name })}
                  onPress={() => void openEdit(row)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.space[2],
                    flexWrap: 'wrap',
                    minHeight: theme.size.touchMin,
                  }}
                >
                  <Text style={{ ...theme.text.heading, color: theme.colors.ink, flex: 1 }}>
                    {row.name}
                  </Text>
                  <Badge label={t('roster.badge')} />
                </Pressable>
                {meta ? (
                  <Text
                    accessibilityLabel={meta}
                    style={{ ...theme.text.caption, color: theme.colors.inkMuted }}
                  >
                    {meta}
                  </Text>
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
      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
        {t('roster.edit.gender')}
      </Text>
      <SegmentedControl
        value={addGender}
        accessibilityLabel={t('roster.edit.gender')}
        onChange={(v) => setAddGender(v as MemberGender)}
        options={[
          { value: 'male', label: t('roster.gender.male') },
          { value: 'female', label: t('roster.gender.female') },
          { value: 'other', label: t('roster.gender.other') },
        ]}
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

      {activeClubId ? (
        <MemberPrivateEditSheet
          visible={editMember != null}
          clubId={activeClubId}
          sport={me?.sport}
          member={editMember}
          initial={editInitial}
          onClose={() => {
            setEditMember(null);
            setEditInitial(null);
          }}
          onLocalUpdate={(userId: string, fields: RosterPrivateListFields) => {
            setMembers((rows) =>
              rows.map((r) =>
                r.user_id === userId ? applyRosterPrivateFields(r, fields) : r,
              ),
            );
          }}
          onSaved={() => {
            setInfoKey('roster.edit.saved');
          }}
        />
      ) : null}
    </ScrollScreen>
  );
}
