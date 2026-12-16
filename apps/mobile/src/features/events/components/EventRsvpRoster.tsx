import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Badge } from '../../../ui/Badge';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import type { EventRsvpRosterMember, RsvpStatus } from '../rsvpApi';

type Answer = Exclude<RsvpStatus, 'waitlist'>;

type Props = {
  members: EventRsvpRosterMember[];
  busy?: boolean;
  disabled?: boolean;
  onChange: (memberId: string, status: Answer) => void;
};

/** SCR-102 참석자 목록 — 운영자 대리 응답 명부 (CLU-162, FR-A05·A21) */
export function EventRsvpRoster({ members, busy = false, disabled = false, onChange }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();

  const options = [
    { value: 'going', label: t('events.detail.going') },
    { value: 'not_going', label: t('events.detail.notGoing') },
    { value: 'maybe', label: t('events.detail.maybe') },
  ];

  return (
    <View
      accessibilityLabel={t('events.detail.attendees')}
      style={{ gap: theme.space[3], marginTop: theme.space[2] }}
    >
      {members.length === 0 ? (
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t('events.detail.noAttendees')}
        </Text>
      ) : (
        members.map((m) => {
          const segmentValue =
            m.status === 'waitlist' ? 'going' : m.status === 'going' || m.status === 'not_going' || m.status === 'maybe'
              ? m.status
              : '';
          const a11yName = m.is_placeholder
            ? `${m.name}, ${t('roster.badgeNotJoined')}`
            : m.name;
          return (
            <View
              key={m.user_id}
              style={{ gap: theme.space[2] }}
              accessibilityLabel={t('events.detail.rosterRow', { name: a11yName })}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: theme.space[2],
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    ...theme.text.label,
                    fontFamily: fontFamily.semibold,
                    color: theme.colors.ink,
                    flexShrink: 1,
                  }}
                >
                  {m.name}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1], flexShrink: 0 }}>
                  {m.is_placeholder ? <Badge label={t('roster.badgeNotJoined')} /> : null}
                  {m.set_by_admin ? (
                    <Badge label={t('events.detail.adminSet')} />
                  ) : null}
                  {m.status === 'waitlist' && m.waitlist_pos != null ? (
                    <Text style={{ ...theme.text.caption, color: theme.colors.warning }}>
                      {t('events.detail.waitlistPos', { pos: m.waitlist_pos })}
                    </Text>
                  ) : null}
                </View>
              </View>
              <SegmentedControl
                accessibilityLabel={t('events.detail.rosterSegment', { name: a11yName })}
                options={options}
                value={segmentValue}
                disabled={busy || disabled}
                onChange={(v) => onChange(m.user_id, v as Answer)}
              />
            </View>
          );
        })
      )}
    </View>
  );
}
