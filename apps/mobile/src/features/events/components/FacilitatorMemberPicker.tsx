import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { getSiteUrl } from '../../../lib/env';
import { shareText } from '../../../lib/platform/shareImage';
import { Button } from '../../../ui/Button';
import { Badge } from '../../../ui/Badge';
import { Chip } from '../../../ui/Chip';
import { useTheme } from '../../../ui/theme';
import { createRosterLink } from '../../roster/api';
import {
  filterFacilitatorCandidates,
  selectableFacilitatorIds,
  toggleFacilitatorId,
} from '../facilitatorPick';

export type FacilitatorPickMember = {
  user_id: string;
  name: string;
  /** profiles.is_placeholder — 명부 자리 계정(앱 미가입) */
  is_placeholder: boolean;
};

type Props = {
  clubId: string;
  clubName: string;
  members: FacilitatorPickMember[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  query?: string;
};

/**
 * 진행자 Chip 목록 (CLU-170 A3).
 * 명부(앱 미가입)는 회색·선택 불가 + 안내 + 계정 연결 초대 링크.
 */
export function FacilitatorMemberPicker({
  clubId,
  clubName,
  members,
  selectedIds,
  onChange,
  query = '',
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [linkBusyId, setLinkBusyId] = useState<string | null>(null);
  const [linkInfo, setLinkInfo] = useState<string | null>(null);

  const visible = filterFacilitatorCandidates(members, query, selectedIds);
  const joinable = visible.filter((m) => !m.is_placeholder);
  const placeholders = visible.filter((m) => m.is_placeholder);

  function toggle(userId: string, isPlaceholder: boolean) {
    if (isPlaceholder) return;
    onChange(toggleFacilitatorId(selectedIds, userId));
  }

  async function invite(member: FacilitatorPickMember) {
    setLinkBusyId(member.user_id);
    setLinkInfo(null);
    try {
      const created = await createRosterLink(clubId, member.user_id);
      const origin =
        typeof window !== 'undefined' && window.location?.origin
          ? window.location.origin
          : getSiteUrl().replace(/\/$/, '');
      const title = t('roster.shareTitle', { club: clubName });
      const url = `${origin}${created.url}`;
      const text = `${t('roster.shareBody', { name: member.name })}\n${url}`;
      const result = await shareText(title, text);
      setLinkInfo(
        result === 'copied'
          ? t('roster.linkCopied')
          : result === 'shared'
            ? t('roster.linkShared')
            : t('roster.linkFailed'),
      );
    } catch {
      setLinkInfo(t('roster.linkError'));
    } finally {
      setLinkBusyId(null);
    }
  }

  return (
    <View style={{ gap: theme.space[3] }}>
      {joinable.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {joinable.map((m) => (
            <Chip
              key={m.user_id}
              label={m.name}
              selected={selectedIds.includes(m.user_id)}
              onPress={() => toggle(m.user_id, false)}
            />
          ))}
        </View>
      ) : null}

      {placeholders.length > 0 ? (
        <View style={{ gap: theme.space[2] }}>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t('events.facilitators.needApp')}
          </Text>
          {placeholders.map((m) => (
            <View
              key={m.user_id}
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: theme.space[2],
              }}
            >
              <Chip
                label={m.name}
                disabled
                accessibilityLabel={t('events.facilitators.placeholderA11y', { name: m.name })}
              />
              <Badge label={t('roster.badgeNotJoined')} variant="warning-soft" />
              <Button
                label={
                  linkBusyId === m.user_id
                    ? t('events.facilitators.inviting')
                    : t('events.facilitators.invite')
                }
                variant="soft"
                disabled={linkBusyId !== null}
                onPress={() => void invite(m)}
                accessibilityLabel={t('events.facilitators.inviteA11y', { name: m.name })}
              />
            </View>
          ))}
          {linkInfo ? (
            <Text accessibilityRole="text" style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {linkInfo}
            </Text>
          ) : null}
        </View>
      ) : null}

      {visible.length === 0 ? (
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t('events.facilitators.empty')}
        </Text>
      ) : null}
    </View>
  );
}

/** 저장 직전 — 명부 id가 섞여 있으면 뺀다 */
export function facilitatorIdsForSave(
  selectedIds: readonly string[],
  members: readonly FacilitatorPickMember[],
): string[] {
  const placeholders = new Set(members.filter((m) => m.is_placeholder).map((m) => m.user_id));
  return selectableFacilitatorIds(selectedIds, placeholders);
}
