import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { BottomSheet } from '../../../ui/BottomSheet';
import { Button } from '../../../ui/Button';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import {
  updateMemberPrivate,
  type MemberGender,
  type MemberPrivate,
  type RosterMember,
} from '../api';

type Props = {
  visible: boolean;
  clubId: string;
  member: Pick<RosterMember, 'user_id' | 'name'> | null;
  initial: MemberPrivate | null;
  onClose: () => void;
  onSaved: () => void;
};

/** 운영진: 성별·출생연도·가입연도 (FR-A21, update_member_private). 미입력 되돌리기는 RPC coalesce로 불가 */
export function MemberPrivateEditSheet({
  visible,
  clubId,
  member,
  initial,
  onClose,
  onSaved,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [gender, setGender] = useState<MemberGender | ''>('');
  const [birthYear, setBirthYear] = useState('');
  const [joinedYear, setJoinedYear] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [memo, setMemo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!visible || !member) return;
    setGender(initial?.gender ?? '');
    setBirthYear(initial?.birth_year != null ? String(initial.birth_year) : '');
    setJoinedYear(initial?.joined_year != null ? String(initial.joined_year) : '');
    setTags(initial?.tags ?? []);
    setMemo(initial?.memo ?? null);
    setError(false);
  }, [visible, member, initial]);

  async function save() {
    if (!member) return;
    const birth = birthYear.trim() ? Number(birthYear.trim()) : undefined;
    const joined = joinedYear.trim() ? Number(joinedYear.trim()) : undefined;
    if (birth != null && (!Number.isInteger(birth) || birth < 1900 || birth > 2100)) {
      setError(true);
      return;
    }
    if (joined != null && (!Number.isInteger(joined) || joined < 1900 || joined > 2100)) {
      setError(true);
      return;
    }
    setBusy(true);
    setError(false);
    try {
      // tags는 항상 포함 — 0009 RPC가 생략 시 []로 덮어씀
      await updateMemberPrivate(clubId, member.user_id, {
        tags,
        memo,
        ...(gender ? { gender } : {}),
        ...(birth != null ? { birth_year: birth } : {}),
        ...(joined != null ? { joined_year: joined } : {}),
      });
      onSaved();
      onClose();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = {
    borderWidth: 1,
    borderColor: theme.colors.lineStrong,
    borderRadius: theme.radius.md,
    minHeight: theme.size.touchMin,
    paddingHorizontal: theme.space[3],
    color: theme.colors.ink,
    backgroundColor: theme.colors.surface,
    ...theme.text.body,
  } as const;

  return (
    <BottomSheet
      visible={visible && member != null}
      title={t('roster.edit.title', { name: member?.name ?? '' })}
      closeLabel={t('roster.edit.close')}
      onClose={onClose}
    >
      {member ? (
        <View style={{ gap: theme.space[3] }}>
          {error ? <Banner tone="danger" message={t('roster.edit.error')} /> : null}

          <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
            {t('roster.edit.gender')}
          </Text>
          <SegmentedControl
            value={gender}
            accessibilityLabel={t('roster.edit.gender')}
            onChange={(v) => setGender(v as MemberGender)}
            options={[
              { value: 'male', label: t('roster.gender.male') },
              { value: 'female', label: t('roster.gender.female') },
              { value: 'other', label: t('roster.gender.other') },
            ]}
          />

          <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
            {t('roster.edit.birthYear')}
          </Text>
          <TextInput
            value={birthYear}
            onChangeText={setBirthYear}
            keyboardType="number-pad"
            maxLength={4}
            placeholder={t('roster.edit.yearPlaceholder')}
            placeholderTextColor={theme.colors.inkMuted}
            accessibilityLabel={t('roster.edit.birthYear')}
            style={inputStyle}
          />

          <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
            {t('roster.edit.joinedYear')}
          </Text>
          <TextInput
            value={joinedYear}
            onChangeText={setJoinedYear}
            keyboardType="number-pad"
            maxLength={4}
            placeholder={t('roster.edit.yearPlaceholder')}
            placeholderTextColor={theme.colors.inkMuted}
            accessibilityLabel={t('roster.edit.joinedYear')}
            style={inputStyle}
          />

          <Button
            label={t('roster.edit.save')}
            onPress={() => void save()}
            loading={busy}
            size="lg"
            accessibilityLabel={t('roster.edit.save')}
          />
        </View>
      ) : null}
    </BottomSheet>
  );
}
