import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { ScrollScreen } from '../../../ui/ScrollScreen';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { createClub, type ClubTemplate, type OperationMode } from '../api';
import { useClubStore } from '../clubStore';
import { selectActiveClub } from '../selectActiveClub';
import type { SportCode } from '../sport';

type Step = 'basics' | 'template' | 'ops';

function defaultTermName(): string {
  const year = new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul', year: 'numeric' });
  return `${year}년 운영진`;
}

function todayKst(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' });
}

export function CreateClubScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const [step, setStep] = useState<Step>('basics');
  const [name, setName] = useState('');
  const [sport, setSport] = useState<SportCode>('jokgu');
  const [region, setRegion] = useState('');
  const [template, setTemplate] = useState<ClubTemplate>('event_first');
  const [operationMode, setOperationMode] = useState<OperationMode>('invite');
  const [termName, setTermName] = useState(defaultTermName);
  const [termStartsOn, setTermStartsOn] = useState(todayKst);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const canBasics = useMemo(() => name.trim().length >= 2 && name.trim().length <= 30, [name]);

  async function submit(withSetup: boolean) {
    if (!canBasics) {
      setErrorKey('club.create.errors.name');
      return;
    }
    setBusy(true);
    setErrorKey(null);
    try {
      const clubId = await createClub({
        name,
        sport,
        region: region.trim() || undefined,
        template,
        setup: withSetup
          ? {
              operation_mode: operationMode,
              term_name: termName.trim() || defaultTermName(),
              term_starts_on: termStartsOn || todayKst(),
            }
          : null,
      });
      // 새 클럽을 바로 고른 상태로 홈에 가야 시작 카드(SCR-101a)가 보인다 (T-015a 기억)
      const { clubs, setClubs } = useClubStore.getState();
      setClubs([
        ...clubs.filter((c) => c.id !== clubId),
        { id: clubId, name: name.trim(), sport, role: 'owner', level: 1 },
      ]);
      if (user) await selectActiveClub(user.id, clubId);
      else useClubStore.getState().setActiveClubId(clubId);
      router.replace(`/home?clubId=${clubId}` as Href);
    } catch {
      setErrorKey('club.create.errors.failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollScreen
      title={t('club.create.title')}
      backLabel={t('me.back')}
      fallbackHref={'/start' as Href}
      contentContainerStyle={{ gap: theme.space[3] }}
    >
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
        {t(`club.create.step.${step}`)}
      </Text>

      {errorKey ? <Banner tone="danger" message={t(errorKey)} /> : null}

      {step === 'basics' ? (
        <View style={{ gap: theme.space[3] }}>
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
            {t('club.create.name')}
          </Text>
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={30}
            accessibilityLabel={t('club.create.name')}
            style={inputStyle(theme)}
          />
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
            {t('club.create.sport')}
          </Text>
          <SegmentedControl
            options={[
              { value: 'jokgu', label: t('club.create.sportJokgu') },
              { value: 'golf', label: t('club.create.sportGolf') },
              { value: 'badminton', label: t('club.create.sportBadminton') },
            ]}
            value={sport}
            onChange={(v) => setSport(v as SportCode)}
            accessibilityLabel={t('club.create.sport')}
          />
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
            {t('club.create.region')}
          </Text>
          <TextInput
            value={region}
            onChangeText={setRegion}
            accessibilityLabel={t('club.create.region')}
            style={inputStyle(theme)}
          />
          <Button
            label={t('club.create.next')}
            onPress={() => setStep('template')}
            disabled={!canBasics}
            size="lg"
            accessibilityLabel={t('club.create.next')}
          />
        </View>
      ) : null}

      {step === 'template' ? (
        <View style={{ gap: theme.space[3] }}>
          <SegmentedControl
            options={[
              { value: 'event_first', label: t('club.create.templates.event') },
              { value: 'ranking_first', label: t('club.create.templates.ranking') },
              { value: 'community_first', label: t('club.create.templates.community') },
            ]}
            value={template}
            onChange={(v) => setTemplate(v as ClubTemplate)}
            accessibilityLabel={t('club.create.template')}
          />
          <Button
            label={t('club.create.next')}
            onPress={() => setStep('ops')}
            size="lg"
            accessibilityLabel={t('club.create.next')}
          />
          <Button
            label={t('club.create.back')}
            onPress={() => setStep('basics')}
            variant="secondary"
            accessibilityLabel={t('club.create.back')}
          />
        </View>
      ) : null}

      {step === 'ops' ? (
        <View style={{ gap: theme.space[3] }}>
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
            {t('club.create.opsMode')}
          </Text>
          <SegmentedControl
            options={[
              { value: 'invite', label: t('club.create.modeInvite') },
              { value: 'roster', label: t('club.create.modeRoster') },
            ]}
            value={operationMode}
            onChange={(v) => setOperationMode(v as OperationMode)}
            accessibilityLabel={t('club.create.opsMode')}
          />
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
            {t('club.create.defaultTitles')}
          </Text>
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
            {t('club.create.termName')}
          </Text>
          <TextInput
            value={termName}
            onChangeText={setTermName}
            accessibilityLabel={t('club.create.termName')}
            style={inputStyle(theme)}
          />
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
            {t('club.create.termStarts')}
          </Text>
          <TextInput
            value={termStartsOn}
            onChangeText={setTermStartsOn}
            placeholder="YYYY-MM-DD"
            accessibilityLabel={t('club.create.termStarts')}
            style={inputStyle(theme)}
          />
          <Button
            label={t('club.create.submit')}
            onPress={() => void submit(true)}
            loading={busy}
            size="lg"
            accessibilityLabel={t('club.create.submit')}
          />
          <Button
            label={t('club.create.skipOps')}
            onPress={() => void submit(false)}
            loading={busy}
            variant="secondary"
            accessibilityLabel={t('club.create.skipOps')}
          />
          <Button
            label={t('club.create.back')}
            onPress={() => setStep('template')}
            variant="soft"
            accessibilityLabel={t('club.create.back')}
          />
        </View>
      ) : null}
    </ScrollScreen>
  );
}

function inputStyle(theme: ReturnType<typeof useTheme>) {
  return {
    borderWidth: 1,
    borderColor: theme.colors.lineStrong,
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
    fontFamily: fontFamily.regular,
    minHeight: theme.size.touchMin,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space[3],
  } as const;
}
