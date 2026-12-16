import { useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { Badge } from '../../../ui/Badge';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { ScrollScreen } from '../../../ui/ScrollScreen';
import { useTheme } from '../../../ui/theme';
import {
  getMemberPrivate,
  type MemberPrivate,
} from '../../roster/api';
import { MemberPrivateEditSheet } from '../../roster/components/MemberPrivateEditSheet';
import {
  rosterPrivateListFieldsFrom,
  rosterRowMeta,
  type RosterPrivateListFields,
} from '../../roster/rosterView';
import { useClubStore } from '../clubStore';
import { listClubMembers, setMemberRole, type ClubMember } from '../membersApi';
import { removeMember } from '../membershipApi';
import { setDisplayName } from '../useMemberName';

/** SCR-427 회원 상세(운영진): 표시 이름·역할·강퇴·개인 항목 (T-017a, FR-A03·A14·A15·A21) */
export function MemberDetailScreen() {
  const { t } = useTranslation();
  const tr = (key: string, opts?: Record<string, unknown>) => t(key, opts ?? {});
  const theme = useTheme();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ userId: string }>();
  const userId = typeof params.userId === 'string' ? params.userId : '';
  const { activeClubId, clubs } = useClubStore();
  const me = clubs.find((c) => c.id === activeClubId);
  const isAdmin = me?.role === 'owner' || me?.role === 'admin';
  const isOwner = me?.role === 'owner';

  const [member, setMember] = useState<ClubMember | null>(null);
  const [displayName, setDisplayNameInput] = useState('');
  const [reason, setReason] = useState('');
  const [blockRejoin, setBlockRejoin] = useState(false);
  const [error, setError] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [privateOpen, setPrivateOpen] = useState(false);
  const [privateInitial, setPrivateInitial] = useState<MemberPrivate | null>(null);
  const [privateSummary, setPrivateSummary] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!activeClubId || !userId) return;
    const rows = await listClubMembers(activeClubId);
    const row = rows.find((r) => r.user_id === userId) ?? null;
    setMember(row);
    if (row) setDisplayNameInput(row.name);
    const priv = await getMemberPrivate(activeClubId, userId);
    setPrivateInitial(priv);
    const summary = rosterRowMeta(rosterPrivateListFieldsFrom(priv), (key, opts) =>
      t(key, opts ?? {}),
    );
    setPrivateSummary(summary || null);
  }, [activeClubId, userId, t]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  async function saveName() {
    if (!activeClubId || !member) return;
    setBusy(true);
    setError(false);
    setMessage(null);
    try {
      await setDisplayName(activeClubId, member.user_id, displayName.trim());
      setMessage(t('club.manage.nameSaved'));
      await reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function toggleRole() {
    if (!activeClubId || !member || !isOwner || member.role === 'owner') return;
    const next = member.role === 'admin' ? 'member' : 'admin';
    setBusy(true);
    setError(false);
    setMessage(null);
    try {
      await setMemberRole(activeClubId, member.user_id, next);
      setMessage(t('club.manage.roleSaved'));
      await reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function kick() {
    if (!activeClubId || !member) return;
    if (!reason.trim()) {
      setError(true);
      return;
    }
    setBusy(true);
    setError(false);
    setMessage(null);
    try {
      await removeMember(activeClubId, member.user_id, reason.trim(), blockRejoin);
      setMember(null);
      setMessage(t('club.manage.removed'));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (!isAdmin) {
    return (
      <ScrollScreen
        title={t('club.manage.detailTitle')}
        backLabel={t('me.back')}
        fallbackHref={'/club/members/manage' as Href}
      >
        <Banner tone="danger" message={t('club.manage.forbidden')} />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen
      title={t('club.manage.detailTitle')}
      backLabel={t('me.back')}
      fallbackHref={'/club/members/manage' as Href}
      contentContainerStyle={{ gap: theme.space[3] }}
    >
      {error ? <Banner tone="danger" message={t('club.manage.error')} /> : null}
      {message ? <Banner tone="info" message={message} /> : null}

      {!member ? (
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t('club.manage.memberGone')}
        </Text>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2], flexWrap: 'wrap' }}>
            <Text accessibilityRole="header" style={{ ...theme.text.title, color: theme.colors.ink }}>
              {member.name}
            </Text>
            {member.is_placeholder ? (
              <Badge label={t('roster.badgeNotJoined')} variant="warning-soft" />
            ) : null}
          </View>
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {`${t(`me.clubs.role.${member.role}`)} · Lv.${member.level}`}
          </Text>

          <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
            {t('club.manage.displayName')}
          </Text>
          <TextInput
            value={displayName}
            onChangeText={setDisplayNameInput}
            maxLength={20}
            accessibilityLabel={t('club.manage.displayName')}
            style={{
              borderWidth: 1,
              borderColor: theme.colors.lineStrong,
              backgroundColor: theme.colors.surface,
              color: theme.colors.ink,
              ...theme.text.body,
              minHeight: theme.size.touchMin,
              borderRadius: theme.radius.md,
              paddingHorizontal: theme.space[3],
            }}
          />
          <Button
            label={t('club.manage.saveName')}
            onPress={() => void saveName()}
            loading={busy}
            disabled={!displayName.trim()}
            accessibilityLabel={t('club.manage.saveName')}
          />

          <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
            {t('roster.edit.section')}
          </Text>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {privateSummary ?? t('roster.edit.summaryEmpty')}
          </Text>
          <Button
            label={t('roster.edit.open')}
            variant="secondary"
            disabled={busy}
            onPress={() => setPrivateOpen(true)}
            accessibilityLabel={t('roster.edit.openA11y', { name: member.name })}
          />

          {isOwner && member.role !== 'owner' && member.user_id !== user?.id ? (
            <>
              <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
                {t('club.manage.roleSection')}
              </Text>
              <Button
                label={
                  member.role === 'admin'
                    ? t('club.manage.makeMember')
                    : t('club.manage.makeAdmin')
                }
                variant="secondary"
                disabled={busy}
                onPress={() => void toggleRole()}
                accessibilityLabel={
                  member.role === 'admin'
                    ? t('club.manage.makeMember')
                    : t('club.manage.makeAdmin')
                }
              />
            </>
          ) : null}

          {member.role !== 'owner' && member.user_id !== user?.id ? (
            <>
              <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
                {t('club.manage.removeSection')}
              </Text>
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t('club.manage.removeHint')}
              </Text>
              <TextInput
                value={reason}
                onChangeText={setReason}
                maxLength={200}
                multiline
                accessibilityLabel={t('club.manage.removeReason')}
                placeholder={t('club.manage.removeReasonPlaceholder')}
                placeholderTextColor={theme.colors.inkMuted}
                style={{
                  borderWidth: 1,
                  borderColor: theme.colors.lineStrong,
                  backgroundColor: theme.colors.surface,
                  color: theme.colors.ink,
                  ...theme.text.body,
                  minHeight: theme.size.buttonLg,
                  borderRadius: theme.radius.md,
                  paddingHorizontal: theme.space[3],
                  paddingVertical: theme.space[2],
                  textAlignVertical: 'top',
                }}
              />
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: blockRejoin }}
                accessibilityLabel={t('club.manage.blockRejoin')}
                onPress={() => setBlockRejoin((v) => !v)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.space[2],
                  minHeight: theme.size.touchMin,
                }}
              >
                <View
                  style={{
                    width: theme.space[4],
                    height: theme.space[4],
                    borderRadius: theme.radius.sm,
                    borderWidth: 1,
                    borderColor: theme.colors.lineStrong,
                    backgroundColor: blockRejoin ? theme.colors.brand : theme.colors.surface,
                  }}
                />
                <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>
                  {t('club.manage.blockRejoin')}
                </Text>
              </Pressable>
              <Button
                label={t('club.manage.remove')}
                variant="danger-outline"
                disabled={busy || !reason.trim()}
                onPress={() => void kick()}
                accessibilityLabel={t('club.manage.removeA11y', { name: member.name })}
              />
            </>
          ) : null}
        </>
      )}

      {activeClubId && member ? (
        <MemberPrivateEditSheet
          visible={privateOpen}
          clubId={activeClubId}
          sport={me?.sport}
          member={{ user_id: member.user_id, name: member.name }}
          initial={privateInitial}
          onClose={() => setPrivateOpen(false)}
          onLocalUpdate={(_userId: string, fields: RosterPrivateListFields) => {
            setPrivateInitial((prev) => ({
              tags: prev?.tags ?? [],
              memo: prev?.memo ?? null,
              birth_year: fields.birth_year,
              gender: fields.gender,
              joined_year: fields.joined_year,
            }));
            const summary = rosterRowMeta(fields, tr);
            setPrivateSummary(summary || null);
          }}
          onSaved={() => {
            setMessage(t('roster.edit.saved'));
          }}
        />
      ) : null}
    </ScrollScreen>
  );
}
