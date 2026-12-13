import { useRouter, type Href } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { useAuth } from '../../../lib/auth/AuthContext';
import { ListRow } from '../../../ui/ListRow';
import { ScrollScreen } from '../../../ui/ScrollScreen';
import { useTheme } from '../../../ui/theme';
import { useClubStore } from '../clubStore';
import { listMyClubs } from '../membersApi';
import { selectActiveClub } from '../selectActiveClub';

/** SCR-406 클럽 전환 — 고른 클럽은 KeyValueStore에 기억한다 (T-015a). 새 클럽·뒤로 포함 */
export function ClubSwitchScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const { clubs, setClubs, activeClubId } = useClubStore();

  useEffect(() => {
    void listMyClubs().then((rows) => {
      setClubs(
        rows.map((r) => ({
          id: r.id,
          name: r.name,
          sport: r.sport,
          role: r.role,
          level: r.level,
        })),
      );
    });
  }, [setClubs]);

  return (
    <ScrollScreen
      title={t('club.switch.title')}
      backLabel={t('me.back')}
      fallbackHref={'/home' as Href}
      contentContainerStyle={{ gap: theme.space[2] }}
    >
      {clubs.map((item) => {
        const role = t(`me.clubs.role.${item.role}`);
        return (
          <ListRow
            key={item.id}
            title={item.name}
            subtitle={role}
            value={item.id === activeClubId ? '✓' : undefined}
            onPress={() => {
              if (!user) return;
              void selectActiveClub(user.id, item.id).then(() => {
                router.replace('/home' as Href);
              });
            }}
            accessibilityLabel={t('club.switch.pick', { name: item.name })}
          />
        );
      })}
      <ListRow
        title={t('club.switch.create')}
        onPress={() => router.push('/club/new' as Href)}
        accessibilityLabel={t('club.switch.create')}
      />
    </ScrollScreen>
  );
}
