import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Badge } from '../../../ui/Badge';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { Card } from '../../../ui/Card';
import { ListRow } from '../../../ui/ListRow';
import { ScrollScreen } from '../../../ui/ScrollScreen';
import { useTheme } from '../../../ui/theme';
import { useClubStore } from '../clubStore';
import {
  approveMember,
  listClubMembers,
  listPendingMembers,
  rejectMember,
  type ClubMember,
  type PendingMember,
} from '../membersApi';
import { formatPendingRequestedAt } from '../pendingTime';

/** SCR-407 회원 관리 · 가입 승인 (T-014a / T-017a 진입). JoinInbox 전체(문의·체험)는 T-144 */
export function MemberManageScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const me = clubs.find((c) => c.id === activeClubId);
  const isAdmin = me?.role === 'owner' || me?.role === 'admin';
  const [pending, setPending] = useState<PendingMember[]>([]);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [error, setError] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const nowMs = Date.now();

  const reload = useCallback(async () => {
    if (!activeClubId || !isAdmin) return;
    const [nextPending, nextMembers] = await Promise.all([
      listPendingMembers(activeClubId),
      listClubMembers(activeClubId),
    ]);
    setPending(nextPending);
    setMembers(nextMembers);
  }, [activeClubId, isAdmin]);

  useFocusEffect(
    useCallback(() => {
      if (!activeClubId || !isAdmin) return;
      let alive = true;
      setError(false);
      void reload().catch(() => {
        if (alive) setError(true);
      });
      return () => {
        alive = false;
      };
    }, [activeClubId, isAdmin, reload]),
  );

  async function approve(userId: string) {
    if (!activeClubId) return;
    setBusyId(userId);
    setError(false);
    setMessage(null);
    try {
      await approveMember(activeClubId, userId);
      setMessage(t('club.manage.approved'));
      await reload();
    } catch {
      setError(true);
    } finally {
      setBusyId(null);
    }
  }

  async function reject(userId: string) {
    if (!activeClubId) return;
    setBusyId(userId);
    setError(false);
    setMessage(null);
    try {
      await rejectMember(activeClubId, userId);
      setMessage(t('club.manage.rejected'));
      await reload();
    } catch {
      setError(true);
    } finally {
      setBusyId(null);
    }
  }

  if (!isAdmin) {
    return (
      <ScrollScreen
        title={t('club.manage.title')}
        backLabel={t('me.back')}
        fallbackHref={'/club' as Href}
      >
        <Banner tone="danger" message={t('club.manage.forbidden')} />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen
      title={t('club.manage.title')}
      backLabel={t('me.back')}
      fallbackHref={'/club' as Href}
      contentContainerStyle={{ gap: theme.space[3] }}
    >
      {error ? <Banner tone="danger" message={t('club.manage.error')} /> : null}
      {message ? <Banner tone="info" message={message} /> : null}

      <Text
        accessibilityRole="header"
        style={{ ...theme.text.label, color: theme.colors.inkMuted }}
      >
        {t('club.manage.pendingSection', { count: pending.length })}
      </Text>

      {pending.length === 0 ? (
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t('club.manage.pendingEmpty')}
        </Text>
      ) : (
        pending.map((row) => {
          const when = formatPendingRequestedAt(
            Date.parse(row.requested_at),
            nowMs,
            (key, opts) => String(t(key, opts ?? {})),
          );
          const busy = busyId === row.user_id;
          return (
            <Card
              key={row.user_id}
              emphasized
              accessibilityLabel={t('club.manage.pendingCard', { name: row.name })}
            >
              <View style={{ gap: theme.space[3] }}>
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    gap: theme.space[2],
                  }}
                >
                  <Text style={{ ...theme.text.heading, color: theme.colors.ink, flex: 1 }}>
                    {row.name}
                  </Text>
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                    {when}
                  </Text>
                </View>
                {row.join_message ? (
                  <View style={{ gap: theme.space[1] }}>
                    <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                      {t('club.manage.joinMessage')}
                    </Text>
                    <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
                      {row.join_message}
                    </Text>
                  </View>
                ) : null}
                <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
                  <View style={{ flex: 1 }}>
                    <Button
                      label={t('club.manage.reject')}
                      variant="secondary"
                      disabled={busy}
                      onPress={() => void reject(row.user_id)}
                      accessibilityLabel={t('club.manage.rejectA11y', { name: row.name })}
                    />
                  </View>
                  <View style={{ flex: 1.4 }}>
                    <Button
                      label={t('club.manage.approve')}
                      variant="primary"
                      loading={busy}
                      disabled={busy}
                      onPress={() => void approve(row.user_id)}
                      accessibilityLabel={t('club.manage.approveA11y', { name: row.name })}
                    />
                  </View>
                </View>
              </View>
            </Card>
          );
        })
      )}

      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted, lineHeight: 22 }}>
        {t('club.manage.pendingHint')}
      </Text>

      <Text
        accessibilityRole="header"
        style={{ ...theme.text.label, color: theme.colors.inkMuted }}
      >
        {t('club.manage.membersSection', { count: members.length })}
      </Text>
      {members.map((item) => {
        const open = t('club.manage.openMember', { name: item.name });
        const a11y = item.is_placeholder ? `${open}, ${t('roster.badgeNotJoined')}` : open;
        return (
          <View key={item.user_id} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <ListRow
                title={item.name}
                subtitle={`${t(`me.clubs.role.${item.role}`)} · Lv.${item.level}`}
                onPress={() => router.push(`/club/members/${item.user_id}` as Href)}
                accessibilityLabel={a11y}
              />
            </View>
            {item.is_placeholder ? <Badge label={t('roster.badgeNotJoined')} variant="warning-soft" /> : null}
          </View>
        );
      })}
    </ScrollScreen>
  );
}
