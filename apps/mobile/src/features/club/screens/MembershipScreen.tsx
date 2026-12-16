import type { Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { getSupabase } from '../../../lib/supabase/client';
import { Badge } from '../../../ui/Badge';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { ListRow } from '../../../ui/ListRow';
import { ScrollScreen } from '../../../ui/ScrollScreen';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../clubStore';
import { leaveClub, transferOwnership, unblockMember } from '../membershipApi';
import { listClubMembers } from '../membersApi';

type Blocked = { user_id: string; label: string };

export function MembershipScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { user } = useAuth();
  const { activeClubId, clubs } = useClubStore();
  const me = clubs.find((c) => c.id === activeClubId);
  const [others, setOthers] = useState<Awaited<ReturnType<typeof listClubMembers>>>([]);
  const [blocked, setBlocked] = useState<Blocked[]>([]);
  const [error, setError] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    const rows = await listClubMembers(activeClubId);
    setOthers(rows.filter((row) => row.user_id !== user?.id && row.role !== 'owner'));
    const { data, error: err } = await getSupabase()
      .from('club_members')
      .select('user_id,display_name,rejoin_blocked')
      .eq('club_id', activeClubId)
      .eq('rejoin_blocked', true);
    if (err) throw err;
    setBlocked(
      (data ?? []).map((row) => ({
        user_id: row.user_id as string,
        label: (row.display_name as string | null) ?? t('club.membership.blockedMember'),
      })),
    );
  }, [activeClubId, t, user?.id]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  async function transfer(userId: string) {
    if (!activeClubId) return;
    setError(false);
    try {
      await transferOwnership(activeClubId, userId);
      setMessage(t('club.membership.transferred'));
      await reload();
    } catch {
      setError(true);
    }
  }

  async function leave() {
    if (!activeClubId) return;
    setError(false);
    try {
      await leaveClub(activeClubId);
      setMessage(t('club.membership.left'));
    } catch {
      setError(true);
    }
  }

  async function unblock(userId: string) {
    if (!activeClubId) return;
    setError(false);
    try {
      await unblockMember(activeClubId, userId);
      setMessage(t('club.membership.unblocked'));
      await reload();
    } catch {
      setError(true);
    }
  }

  return (
    <ScrollScreen
      title={t('club.membership.title')}
      backLabel={t('me.back')}
      fallbackHref={'/club' as Href}
      contentContainerStyle={{ gap: theme.space[3] }}
    >
      {error ? <Banner tone="danger" message={t('club.membership.error')} /> : null}
      {message ? <Banner tone="info" message={message} /> : null}

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('club.membership.transfer')}</Text>
      {others.map((row) => (
        <View key={row.user_id} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <ListRow
              title={row.name}
              subtitle={`${row.role} · ${t('club.membership.active')}`}
              value={me?.role === 'owner' ? t('club.membership.makeOwner') : undefined}
              onPress={me?.role === 'owner' ? () => void transfer(row.user_id) : undefined}
              accessibilityLabel={
                row.is_placeholder
                  ? `${row.name}, ${t('roster.badgeNotJoined')}`
                  : row.name
              }
            />
          </View>
          {row.is_placeholder ? <Badge label={t('roster.badgeNotJoined')} variant="warning-soft" /> : null}
        </View>
      ))}
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('club.membership.transferHint')}</Text>

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('club.membership.leave')}</Text>
      <Button
        label={t('club.membership.leaveClub')}
        variant="danger-text"
        onPress={() => void leave()}
        accessibilityLabel={t('club.membership.leaveClub')}
      />
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('club.membership.leaveHint')}</Text>

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('club.membership.blocked')}</Text>
      {blocked.map((row) => (
        <ListRow
          key={row.user_id}
          title={row.label}
          subtitle={t('club.membership.blockedStatus')}
          value={t('club.membership.unblock')}
          onPress={() => void unblock(row.user_id)}
        />
      ))}
    </ScrollScreen>
  );
}
