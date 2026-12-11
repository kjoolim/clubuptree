import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';

import { getSupabase } from '../../../lib/supabase/client';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { ListRow } from '../../../ui/ListRow';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../clubStore';
import { GolfStartSettings } from '../components/GolfStartSettings';

type Settings = {
  join_mode: string;
  invite_policy: string;
  require_real_name: boolean;
  visibility: string;
  operation_mode: string;
  readonly_share: string;
  auto_confirm_hours: number;
  team_making_policy: string;
};

export function ClubSettingsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId } = useClubStore();
  const isGolf = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId)?.sport === 'golf');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const onGolfError = useCallback(() => setError(true), []);

  useEffect(() => {
    if (!activeClubId) return;
    void getSupabase()
      .from('club_settings')
      .select(
        'join_mode,invite_policy,require_real_name,visibility,operation_mode,readonly_share,auto_confirm_hours,team_making_policy',
      )
      .eq('club_id', activeClubId)
      .single()
      .then(({ data, error: err }) => {
        if (err || !data) setError(true);
        else setSettings(data as Settings);
      });
  }, [activeClubId]);

  async function patch(next: Partial<Settings>) {
    if (!activeClubId) return;
    setBusy(true);
    try {
      const { data, error: err } = await getSupabase().rpc('update_club_settings', {
        p_club_id: activeClubId,
        p_patch: next,
      });
      if (err) throw err;
      setSettings(data as Settings);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (!settings) {
    return (
      <View style={{ flex: 1, padding: theme.space[4], backgroundColor: theme.colors.bg }}>
        {error ? <Banner tone="danger" message={t('club.settings.error')} /> : null}
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4], backgroundColor: theme.colors.bg }}>
      <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {t('club.settings.title')}
      </Text>
      {error ? <Banner tone="danger" message={t('club.settings.error')} /> : null}

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('club.settings.operationMode')}</Text>
      <SegmentedControl
        options={[
          { value: 'invite', label: t('club.create.modeInvite') },
          { value: 'roster', label: t('club.create.modeRoster') },
        ]}
        value={settings.operation_mode}
        onChange={(v) => void patch({ operation_mode: v })}
        accessibilityLabel={t('club.settings.operationMode')}
      />

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('club.settings.readonlyShare')}</Text>
      <SegmentedControl
        options={[
          { value: 'none', label: t('club.settings.shareNone') },
          { value: 'cards', label: t('club.settings.shareCards') },
          { value: 'link', label: t('club.settings.shareLink') },
        ]}
        value={settings.readonly_share}
        onChange={(v) => void patch({ readonly_share: v })}
        accessibilityLabel={t('club.settings.readonlyShare')}
      />

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('club.settings.joinMode')}</Text>
      <SegmentedControl
        options={[
          { value: 'auto', label: t('club.settings.joinAuto') },
          { value: 'approval', label: t('club.settings.joinApproval') },
        ]}
        value={settings.join_mode}
        onChange={(v) => void patch({ join_mode: v })}
        accessibilityLabel={t('club.settings.joinMode')}
      />

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('club.settings.invitePolicy')}</Text>
      <SegmentedControl
        options={[
          { value: 'admins_only', label: t('club.settings.inviteAdmins') },
          { value: 'all_members', label: t('club.settings.inviteAll') },
        ]}
        value={settings.invite_policy}
        onChange={(v) => void patch({ invite_policy: v })}
        accessibilityLabel={t('club.settings.invitePolicy')}
      />

      <ListRow
        title={t('club.settings.visibility')}
        subtitle={t('club.settings.visibilityP2')}
        value={t(`club.settings.visibilityValue.${settings.visibility === 'public' ? 'public' : 'private'}`)}
      />

      <ListRow
        title={t('club.settings.places')}
        subtitle={t('club.settings.placesHint')}
        onPress={() => router.push('/club/places' as Href)}
      />
      <ListRow
        title={t('club.settings.series')}
        subtitle={t('club.settings.seriesHint')}
        onPress={() => router.push('/club/series' as Href)}
      />

      {isGolf && activeClubId ? <GolfStartSettings clubId={activeClubId} onError={onGolfError} /> : null}

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('club.settings.shortcuts')}</Text>
      <Button label={t('club.settings.shortcutTitles')} disabled variant="secondary" accessibilityLabel={t('club.settings.shortcutTitles')} />
      <Button label={t('club.settings.shortcutHandicap')} disabled variant="secondary" accessibilityLabel={t('club.settings.shortcutHandicap')} />
      <Button label={t('club.settings.shortcutAwards')} disabled variant="secondary" accessibilityLabel={t('club.settings.shortcutAwards')} />
      <Button label={t('club.settings.shortcutSponsorship')} disabled variant="secondary" accessibilityLabel={t('club.settings.shortcutSponsorship')} />
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
        {busy ? '…' : t('club.settings.shortcutHint')}
      </Text>
    </ScrollView>
  );
}
