import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Button } from '../../../ui/Button';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { listClubEvents } from '../../events/rsvpApi';
import { useClubStore } from '../clubStore';

export function ClubScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { activeClubId, clubs } = useClubStore();
  const active = clubs.find((c) => c.id === activeClubId);
  const [nextEvent, setNextEvent] = useState<{ id: string; title: string; starts_at: string } | null>(null);

  useEffect(() => {
    if (!activeClubId) {
      setNextEvent(null);
      return;
    }
    void listClubEvents(activeClubId)
      .then((rows) => {
        const upcoming = rows
          .filter((r) => new Date(r.starts_at).getTime() >= Date.now() - 60_000)
          .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
        setNextEvent(upcoming ? { id: upcoming.id, title: upcoming.title, starts_at: upcoming.starts_at } : null);
      })
      .catch(() => setNextEvent(null));
  }, [activeClubId]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4], gap: theme.space[3], justifyContent: 'center' }}>
      <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {active?.name ?? t('screens.club.empty')}
      </Text>

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('events.next.title')}</Text>
      {nextEvent ? (
        <View style={{ gap: theme.space[2] }}>
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.ink }}>
            {nextEvent.title}
            {'\n'}
            <Text style={{ color: theme.colors.inkMuted }}>{new Date(nextEvent.starts_at).toLocaleString()}</Text>
          </Text>
          <Button
            label={t('events.next.cta')}
            onPress={() => router.push(`/event/${nextEvent.id}` as Href)}
            accessibilityLabel={t('events.next.cta')}
          />
        </View>
      ) : (
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('events.next.empty')}</Text>
      )}

      <Button label={t('events.list.title')} onPress={() => router.push('/events' as Href)} variant="secondary" accessibilityLabel={t('events.list.title')} />
      <Button label={t('notices.list.title')} onPress={() => router.push('/notices' as Href)} variant="secondary" accessibilityLabel={t('notices.list.title')} />
      <Button label={t('dues.title')} onPress={() => router.push('/dues' as Href)} variant="secondary" accessibilityLabel={t('dues.title')} />
      <Button
        label={t('sponsorships.title')}
        onPress={() => router.push('/sponsorships' as Href)}
        variant="secondary"
        accessibilityLabel={t('sponsorships.title')}
      />
      <Button
        label={t('notifications.inbox.title')}
        onPress={() => router.push('/notifications' as Href)}
        variant="secondary"
        accessibilityLabel={t('notifications.inbox.title')}
      />
      <Button
        label={t('notifications.settings.title')}
        onPress={() => router.push('/notifications/settings' as Href)}
        variant="soft"
        accessibilityLabel={t('notifications.settings.title')}
      />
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
        label={t('handicap.policy.title')}
        onPress={() => router.push('/club/handicap-policy' as Href)}
        variant="secondary"
        accessibilityLabel={t('handicap.policy.title')}
      />
      <Button
        label={t('awards.types.title')}
        onPress={() => router.push('/club/awards' as Href)}
        variant="secondary"
        accessibilityLabel={t('awards.types.title')}
      />
      <Button
        label={t('awards.history.title')}
        onPress={() => router.push('/awards/history' as Href)}
        variant="secondary"
        accessibilityLabel={t('awards.history.title')}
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
