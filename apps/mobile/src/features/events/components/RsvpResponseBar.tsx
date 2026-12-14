import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '../../../ui/Button';
import { LineIcon } from '../../../ui/LineIcon';
import { useTheme } from '../../../ui/theme';
import { loadRsvpBarPrefs, saveRsvpBarPrefs } from '../rsvpBarPrefs';
import type { RsvpStatus } from '../rsvpApi';

type Answer = Exclude<RsvpStatus, 'waitlist'>;

type StatusBar = {
  text: string;
  tone: 'success' | 'warning' | 'muted';
  xpLabel?: string;
};

type Props = {
  /** 내 응답 (없으면 미응답 → 펼침) */
  mine: RsvpStatus | null | undefined;
  status?: StatusBar;
  busy?: boolean;
  disabled?: boolean;
  onRespond: (status: Answer) => void;
  /** 본문 카드 [응답 수정]에서 숨김을 풀고 펼칠 때 */
  forceExpandToken?: number;
};

/**
 * SCR-102 탭 바 위 접이식 참석 응답 바.
 * 미응답=펼침, 응답 후=한 줄 칩. 접기·숨기기는 기기 로컬에 저장.
 */
export function RsvpResponseBar({
  mine,
  status,
  busy = false,
  disabled = false,
  onRespond,
  forceExpandToken = 0,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const answered = mine === 'going' || mine === 'not_going' || mine === 'maybe' || mine === 'waitlist';
  const [hidden, setHidden] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [prefsReady, setPrefsReady] = useState(false);
  /** 최초 로드 시에만 자동 접힘 — 방금 응답한 뒤에는 XP·선택이 보이게 유지 */
  const [didInitCollapse, setDidInitCollapse] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadRsvpBarPrefs().then((prefs) => {
      if (cancelled) return;
      setHidden(prefs.hidden);
      setPrefsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!prefsReady || didInitCollapse) return;
    // 이미 응답했고 바꿀 수 있으면 칩으로 접음. 대기·마감·취소 안내는 펼침 유지
    const keepOpen = disabled || mine === 'waitlist' || !answered;
    setExpanded(keepOpen);
    setDidInitCollapse(true);
  }, [prefsReady, answered, didInitCollapse, disabled, mine]);

  useEffect(() => {
    if (forceExpandToken <= 0) return;
    setHidden(false);
    setExpanded(true);
    void saveRsvpBarPrefs({ hidden: false });
  }, [forceExpandToken]);

  async function hideBar() {
    setHidden(true);
    await saveRsvpBarPrefs({ hidden: true });
  }

  async function collapseBar() {
    setExpanded(false);
  }

  if (!prefsReady) return null;
  if (hidden) return null;

  const answerLabel =
    mine === 'going'
      ? t('events.detail.going')
      : mine === 'not_going'
        ? t('events.detail.notGoing')
        : mine === 'maybe'
          ? t('events.detail.maybe')
          : mine === 'waitlist'
            ? t('events.detail.rsvpBar.waitlistChip')
            : t('events.detail.maybe');

  const statusA11y = status
    ? status.xpLabel
      ? `${status.text} · ${status.xpLabel}`
      : status.text
    : undefined;

  // 응답 후 접힌 칩
  if (answered && !expanded) {
    return (
      <View
        style={{
          paddingHorizontal: theme.space[4],
          paddingTop: theme.space[2],
          paddingBottom: theme.space[2],
          backgroundColor: theme.colors.surface,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[2],
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('events.detail.rsvpBar.chipA11y', { answer: answerLabel })}
          onPress={() => setExpanded(true)}
          style={{
            flex: 1,
            minHeight: theme.size.touchMin,
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space[2],
            paddingHorizontal: theme.space[3],
            borderRadius: theme.radius.md,
            backgroundColor: theme.colors.brandSoft,
            borderWidth: 1,
            borderColor: theme.colors.line,
          }}
        >
          {status?.tone === 'success' ? (
            <LineIcon name="check" color={theme.colors.success} />
          ) : null}
          <Text
            style={{ ...theme.text.label, color: theme.colors.ink, flexShrink: 1 }}
            numberOfLines={1}
          >
            {t('events.detail.rsvpBar.chip', { answer: answerLabel })}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('events.detail.rsvpBar.hide')}
          onPress={() => void hideBar()}
          style={{
            minHeight: theme.size.touchMin,
            minWidth: theme.size.touchMin,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <LineIcon name="close" color={theme.colors.inkMuted} />
        </Pressable>
      </View>
    );
  }

  return (
    <View
      accessibilityRole="summary"
      accessibilityLabel={t('events.detail.rsvpBar.region')}
      style={{
        paddingHorizontal: theme.space[4],
        paddingTop: theme.space[3],
        paddingBottom: theme.space[3],
        backgroundColor: theme.colors.surface,
        borderTopWidth: 1,
        borderTopColor: theme.colors.line,
        gap: theme.space[2],
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {status ? (
          <View
            accessibilityRole="text"
            accessibilityLabel={statusA11y}
            accessibilityLiveRegion="polite"
            style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1], flex: 1 }}
          >
            {status.tone === 'success' ? (
              <LineIcon name="check" color={theme.colors.success} />
            ) : null}
            <Text
              style={{
                ...(status.tone === 'muted' ? theme.text.caption : theme.text.label),
                color:
                  status.tone === 'success'
                    ? theme.colors.success
                    : status.tone === 'warning'
                      ? theme.colors.warning
                      : theme.colors.inkMuted,
                flexShrink: 1,
              }}
            >
              {status.text}
              {status.xpLabel ? (
                <Text
                  style={{
                    ...theme.text.label,
                    color: theme.colors.accent,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {` · ${status.xpLabel}`}
                </Text>
              ) : null}
            </Text>
          </View>
        ) : (
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted, flex: 1 }}>
            {t('events.detail.rsvpBar.prompt')}
          </Text>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {answered ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('events.detail.rsvpBar.collapse')}
              onPress={() => void collapseBar()}
              style={{
                minHeight: theme.size.touchMin,
                paddingHorizontal: theme.space[2],
                justifyContent: 'center',
              }}
            >
              <Text style={{ ...theme.text.caption, color: theme.colors.brandText }}>
                {t('events.detail.rsvpBar.collapse')}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('events.detail.rsvpBar.hide')}
            onPress={() => void hideBar()}
            style={{
              minHeight: theme.size.touchMin,
              minWidth: theme.size.touchMin,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <LineIcon name="close" color={theme.colors.inkMuted} />
          </Pressable>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
        {(['going', 'not_going', 'maybe'] as const).map((s, index) => (
          <View key={s} style={{ flex: index === 0 ? 1.3 : 1 }}>
            <Button
              label={t(`events.detail.${s === 'not_going' ? 'notGoing' : s}`)}
              onPress={() => onRespond(s)}
              variant={mine === s ? 'primary' : 'secondary'}
              size="lg"
              disabled={busy || disabled}
              selected={mine === s}
            />
          </View>
        ))}
      </View>
    </View>
  );
}
