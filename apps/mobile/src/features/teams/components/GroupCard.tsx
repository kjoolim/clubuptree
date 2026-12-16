import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { ariaPressed } from '../../../ui/ariaPressed';
import { Badge } from '../../../ui/Badge';
import { useTheme } from '../../../ui/theme';
import { formatHandicap, type GroupGenderSummary, type GroupRow } from '../groupsForm';

type Props = {
  row: GroupRow;
  /** "평균 핸디 12.5 · 4명" 등 조 제목 옆 요약 */
  summary: string;
  /** 티타임·코스 칩 (보기 전용, '07:30 · 레이크 OUT') */
  metaLabel?: string;
  /** 권한자 화면만: 남·여 수 칩 */
  genderSummary?: GroupGenderSummary | null;
  genderSummaryLabel?: string;
  showHandicap: boolean;
  myUserId?: string;
  selectedId?: string | null;
  onPressMember?: (userId: string) => void;
};

/** 조 카드 — 조 번호·요약, 티타임·코스, 명단(조장 먼저). SCR-206 */
export function GroupCard({
  row,
  summary,
  metaLabel,
  genderSummary,
  genderSummaryLabel,
  showHandicap,
  myUserId,
  selectedId,
  onPressMember,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isMine = row.members.some((m) => m.user_id === myUserId);
  const groupLabel = t('groups.groupLabel', { n: row.no });
  const genderLabel =
    genderSummaryLabel ??
    (genderSummary
      ? t('groups.gender.chip', { male: genderSummary.male, female: genderSummary.female })
      : null);

  return (
    <View
      accessibilityLabel={isMine ? t('groups.mine.cardLabel', { n: row.no }) : groupLabel}
      style={{
        borderWidth: isMine ? 2 : 1,
        borderColor: isMine ? theme.colors.brand : theme.colors.line,
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surface,
        padding: theme.space[3],
        gap: theme.space[2],
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space[2] }}>
        <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>{groupLabel}</Text>
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted, flex: 1 }}>{summary}</Text>
        {isMine ? (
          <Text style={{ ...theme.text.caption, color: theme.colors.brandText }}>{t('groups.mine.badge')}</Text>
        ) : null}
      </View>
      {metaLabel || genderLabel ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {metaLabel ? (
            <View
              accessibilityLabel={metaLabel}
              style={{
                alignSelf: 'flex-start',
                flexShrink: 0,
                backgroundColor: theme.colors.brandSoft,
                borderRadius: theme.radius.pill,
                paddingHorizontal: theme.space[3],
                paddingVertical: theme.space[1],
              }}
            >
              <Text
                numberOfLines={1}
                ellipsizeMode="clip"
                style={{ ...theme.text.caption, color: theme.colors.brandText }}
              >
                {metaLabel}
              </Text>
            </View>
          ) : null}
          {genderLabel ? (
            <View
              accessibilityLabel={genderLabel}
              style={{
                alignSelf: 'flex-start',
                flexShrink: 0,
                backgroundColor: theme.colors.surfaceAlt,
                borderRadius: theme.radius.pill,
                paddingHorizontal: theme.space[3],
                paddingVertical: theme.space[1],
                borderWidth: 1,
                borderColor: theme.colors.line,
              }}
            >
              <Text
                numberOfLines={1}
                style={{ ...theme.text.caption, color: theme.colors.inkMuted }}
              >
                {genderLabel}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
      {row.members.length === 0 ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{t('groups.emptyGroup')}</Text>
      ) : null}
      {row.members.map((m) => {
        const mine = m.user_id === myUserId;
        const selected = m.user_id === selectedId;
        const handicap = showHandicap ? formatHandicap(m.handicap) : '';
        const label = [
          m.name,
          m.is_placeholder ? t('roster.badgeNotJoined') : '',
          m.captain ? t('groups.captain') : '',
          showHandicap
            ? m.handicap == null
              ? t('groups.noHandicap')
              : t('groups.handicapLabel', { h: handicap })
            : '',
        ]
          .filter(Boolean)
          .join(', ');
        const content = (
          <>
            <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>
              {m.name}
              {m.captain ? (
                <Text style={{ ...theme.text.caption, color: theme.colors.brandText }}>
                  {`  ${t('groups.captain')}`}
                </Text>
              ) : null}
            </Text>
            {m.is_placeholder ? (
              <Badge label={t('roster.badgeNotJoined')} variant="warning-soft" />
            ) : null}
            {showHandicap ? (
              <Text style={{ ...theme.text.label, color: theme.colors.inkMuted }}>{handicap}</Text>
            ) : null}
          </>
        );
        const style = {
          minHeight: theme.size.touchMin,
          flexDirection: 'row' as const,
          alignItems: 'center' as const,
          gap: theme.space[2],
          paddingHorizontal: theme.space[2],
          borderRadius: theme.radius.sm,
          backgroundColor: selected || mine ? theme.colors.brandSoft : 'transparent',
        };
        return onPressMember ? (
          <Pressable
            key={m.user_id}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            {...ariaPressed(selected)}
            onPress={() => onPressMember(m.user_id)}
            style={style}
          >
            {content}
          </Pressable>
        ) : (
          <View key={m.user_id} accessibilityLabel={label} style={style}>
            {content}
          </View>
        );
      })}
    </View>
  );
}
