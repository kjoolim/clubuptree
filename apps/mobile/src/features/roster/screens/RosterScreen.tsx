import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { Badge } from '../../../ui/Badge';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { rosterAdd } from '../api';

export function RosterScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId } = useClubStore();
  const [name, setName] = useState('');
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [okCount, setOkCount] = useState(0);

  async function addOne() {
    if (!activeClubId || !name.trim()) return;
    setBusy(true);
    setError(false);
    try {
      const rows = await rosterAdd(activeClubId, [{ display_name: name.trim() }]);
      setOkCount(rows.length);
      setName('');
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function addPaste() {
    if (!activeClubId) return;
    const members = paste
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((display_name) => ({ display_name: display_name.slice(0, 20) }));
    if (members.length === 0) return;
    setBusy(true);
    setError(false);
    try {
      const rows = await rosterAdd(activeClubId, members);
      setOkCount(rows.length);
      setPaste('');
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4], gap: theme.space[3] }}>
      <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {t('roster.title')}
      </Text>
      <Badge label={t('roster.badge')} />
      {error ? <Banner tone="danger" message={t('roster.error')} /> : null}
      {okCount > 0 ? <Banner tone="info" message={t('roster.added', { count: okCount })} /> : null}
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder={t('roster.namePlaceholder')}
        accessibilityLabel={t('roster.namePlaceholder')}
        style={{
          borderWidth: 1,
          borderColor: theme.colors.lineStrong,
          borderRadius: theme.radius.md,
          minHeight: theme.size.touchMin,
          paddingHorizontal: theme.space[3],
          color: theme.colors.ink,
          backgroundColor: theme.colors.surface,
          fontFamily: fontFamily.regular,
        }}
      />
      <Button label={t('roster.addOne')} onPress={() => void addOne()} loading={busy} accessibilityLabel={t('roster.addOne')} />
      <TextInput
        value={paste}
        onChangeText={setPaste}
        multiline
        placeholder={t('roster.pastePlaceholder')}
        accessibilityLabel={t('roster.pastePlaceholder')}
        style={{
          borderWidth: 1,
          borderColor: theme.colors.lineStrong,
          borderRadius: theme.radius.md,
          minHeight: 120,
          padding: theme.space[3],
          color: theme.colors.ink,
          backgroundColor: theme.colors.surface,
          fontFamily: fontFamily.regular,
          textAlignVertical: 'top',
        }}
      />
      <Button label={t('roster.addPaste')} onPress={() => void addPaste()} loading={busy} variant="secondary" accessibilityLabel={t('roster.addPaste')} />
    </View>
  );
}
