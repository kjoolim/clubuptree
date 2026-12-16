import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Badge } from '../../../ui/Badge';
import { Banner } from '../../../ui/Banner';
import { ListRow } from '../../../ui/ListRow';
import { ScrollScreen } from '../../../ui/ScrollScreen';
import { useTheme } from '../../../ui/theme';
import { useClubStore } from '../clubStore';
import { listClubMembers, type ClubMember } from '../membersApi';

/** SCR-406 회원 목록 (표시 이름·역할·레벨). 운영진은 줄을 눌러 SCR-427로 */
export function MembersScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const me = clubs.find((c) => c.id === activeClubId);
  const isAdmin = me?.role === 'owner' || me?.role === 'admin';
  const [rows, setRows] = useState<ClubMember[]>([]);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    setRows(await listClubMembers(activeClubId));
  }, [activeClubId]);

  useFocusEffect(
    useCallback(() => {
      if (!activeClubId) return;
      let alive = true;
      setError(false);
      void reload().catch(() => {
        if (alive) setError(true);
      });
      return () => {
        alive = false;
      };
    }, [activeClubId, reload]),
  );

  return (
    <ScrollScreen
      title={t('club.members.title')}
      backLabel={t('me.back')}
      fallbackHref={'/club' as Href}
      contentContainerStyle={{ gap: theme.space[2] }}
    >
      {error ? <Banner tone="danger" message={t('club.members.error')} /> : null}
      {isAdmin ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t('club.members.adminHint')}
        </Text>
      ) : null}
      {rows.map((item) => {
        const role = t(`me.clubs.role.${item.role}`);
        const a11y = item.is_placeholder
          ? `${item.name}, ${t('roster.badgeNotJoined')}, ${role}`
          : `${item.name}, ${role}`;
        return (
          <View key={item.user_id} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <ListRow
                title={item.name}
                subtitle={`${role} · Lv.${item.level}`}
                onPress={
                  isAdmin
                    ? () => router.push(`/club/members/${item.user_id}` as Href)
                    : undefined
                }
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
