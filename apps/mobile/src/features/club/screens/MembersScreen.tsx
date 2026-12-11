import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';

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
      {rows.map((item) => (
        <ListRow
          key={item.user_id}
          title={item.name}
          subtitle={`${t(`me.clubs.role.${item.role}`)} · Lv.${item.level}`}
          onPress={
            isAdmin
              ? () => router.push(`/club/members/${item.user_id}` as Href)
              : undefined
          }
          accessibilityLabel={`${item.name}, ${t(`me.clubs.role.${item.role}`)}`}
        />
      ))}
    </ScrollScreen>
  );
}
