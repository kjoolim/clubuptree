import { Pressable, Text } from 'react-native';
import { useTranslation } from 'react-i18next';

import { LineIcon } from '../../../ui/LineIcon';
import { useTheme } from '../../../ui/theme';
import type { RsvpStatus } from '../rsvpApi';

type Answer = Exclude<RsvpStatus, 'waitlist'>;

type Props = {
  /** 응답 상태 — 칩 문구·a11y에 씀 */
  status: Answer | 'waitlist';
  onPress: () => void;
  /** 성공 톤이면 체크 아이콘 */
  showCheck?: boolean;
  /**
   * default: 일정 상세 하단 바(면=surface)
   * onBrand: 홈 다음 일정 카드(면=brand)
   */
  tone?: 'default' | 'onBrand';
  /** CLU-186: 구성 항목 요약(예: 라운드·저녁) — 칩 한 줄에 붙인다 */
  itemSummary?: string | null;
};

/** 응답 상태 → i18n 짧은 라벨 (참석/불참/미정/대기) */
export function rsvpChipAnswerLabel(
  t: (key: string) => string,
  status: Answer | 'waitlist' | null | undefined,
): string {
  if (status === 'going') return t('events.detail.going');
  if (status === 'not_going') return t('events.detail.notGoing');
  if (status === 'maybe') return t('events.detail.maybe');
  if (status === 'waitlist') return t('events.detail.rsvpBar.waitlistChip');
  return t('events.detail.maybe');
}

/**
 * SCR-102·SCR-101 공용: 「내 응답: 참석 · 수정」칩.
 * 누르면 부모에서 참석/불참/미정 버튼을 펼친다. (#183 상세 바와 동일 문구)
 */
export function RsvpAnswerChip({
  status,
  onPress,
  showCheck = false,
  tone = 'default',
  itemSummary = null,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const answerLabel = rsvpChipAnswerLabel(t, status);
  const onBrand = tone === 'onBrand';
  const answerWithItems = itemSummary
    ? `${answerLabel} · ${itemSummary}`
    : answerLabel;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('events.detail.rsvpBar.chipA11y', { answer: answerWithItems })}
      onPress={onPress}
      style={{
        flex: onBrand ? undefined : 1,
        alignSelf: onBrand ? 'stretch' : undefined,
        minHeight: theme.size.touchMin,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[2],
        paddingHorizontal: theme.space[3],
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.brandSoft,
        borderWidth: 1,
        borderColor: onBrand ? theme.colors.brandSoft : theme.colors.line,
      }}
    >
      {showCheck ? (
        <LineIcon name="check" color={onBrand ? theme.colors.brandText : theme.colors.success} />
      ) : null}
      <Text
        style={{
          ...theme.text.label,
          color: onBrand ? theme.colors.brandText : theme.colors.ink,
          flexShrink: 1,
        }}
        numberOfLines={1}
      >
        {t('events.detail.rsvpBar.chip', { answer: answerWithItems })}
      </Text>
    </Pressable>
  );
}

/** 칩·버튼 펼침 여부: 미응답·대기·마감·취소면 펼침, 이미 응답이면 접힘 */
export function shouldExpandRsvpAnswers(opts: {
  mine: RsvpStatus | null | undefined;
  closed?: boolean;
  cancelled?: boolean;
}): boolean {
  const { mine, closed = false, cancelled = false } = opts;
  if (closed || cancelled) return true;
  if (mine === 'waitlist') return true;
  const answered = mine === 'going' || mine === 'not_going' || mine === 'maybe';
  return !answered;
}

/** 이미 응답했는지 (칩 후보) */
export function hasRsvpAnswer(mine: RsvpStatus | null | undefined): mine is Answer | 'waitlist' {
  return mine === 'going' || mine === 'not_going' || mine === 'maybe' || mine === 'waitlist';
}
