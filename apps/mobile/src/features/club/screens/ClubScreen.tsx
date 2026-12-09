import { useRouter, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Button } from '../../../ui/Button';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../clubStore';

export function ClubScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { activeClubId, clubs } = useClubStore();
  const active = clubs.find((c) => c.id === activeClubId);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4], gap: theme.space[3], justifyContent: 'center' }}>
      <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {active?.name ?? t('screens.club.empty')}
      </Text>
      <Button label={t('club.switch.title')} onPress={() => router.push('/club/switch' as Href)} accessibilityLabel={t('club.switch.title')} />
      <Button label={t('club.members.title')} onPress={() => router.push('/club/members' as Href)} accessibilityLabel={t('club.members.title')} />
      <Button
        label={t('club.displayName.title')}
        onPress={() => router.push('/club/display-name' as Href)}
        variant="secondary"
        accessibilityLabel={t('club.displayName.title')}
      />
      {activeClubId ? (
        <Button
          label={t('invites.title')}
          onPress={() =>
            router.push(
              `/club/invites?clubId=${activeClubId}&clubName=${encodeURIComponent(active?.name ?? '')}&memberCount=0` as Href,
            )
          }
          variant="secondary"
          accessibilityLabel={t('invites.title')}
        />
      ) : null}
      <Button
        label={t('events.editor.title')}
        onPress={() => router.push('/event/new' as Href)}
        variant="secondary"
        accessibilityLabel={t('events.editor.title')}
      />
      <Button
        label={t('club.membership.title')}
        onPress={() => router.push('/club/membership' as Href)}
        variant="secondary"
        accessibilityLabel={t('club.membership.title')}
      />
      <Button
        label={t('club.settings.title')}
        onPress={() => router.push('/club/settings' as Href)}
        variant="soft"
        accessibilityLabel={t('club.settings.title')}
      />
      <Button
        label={t('roster.title')}
        onPress={() => router.push('/club/roster' as Href)}
        variant="secondary"
        accessibilityLabel={t('roster.title')}
      />
    </View>
  );
}
