import { type StartMode } from '@clubuptree/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { ariaPressed } from '../../../ui/ariaPressed';
import { BottomSheet } from '../../../ui/BottomSheet';
import { Button } from '../../../ui/Button';
import { Card } from '../../../ui/Card';
import { Chip } from '../../../ui/Chip';
import { TimeField } from '../../../ui/TimeField';
import { useTheme } from '../../../ui/theme';
import { MAX_COURSE_LENGTH, type GroupMeta } from '../groupsForm';
import { COURSE_HALVES, formatStartCourse, parseStartCourse, type CourseHalf } from '../startCourse';
import { CompactTimeField } from './CompactTimeField';

type Props = {
  firstTee: string;
  onFirstTee: (value: string) => void;
  interval: number;
  intervalOptions: number[];
  onInterval: (n: number) => void;
  startMode: StartMode;
  onStartMode: (mode: StartMode) => void;
  splitMinGroups: number;
  fillPair: readonly [string, string];
  meta: GroupMeta[];
  onMeta: (index: number, patch: Partial<GroupMeta>) => void;
  courseNames: readonly string[];
  onFill: () => void;
};

/** SCR-206 상단 티타임 표 1장. 조 카드 안 입력 대신 여기서 시간·코스를 고른다 (T-055x B) */
export function TeeTimesCard({
  firstTee,
  onFirstTee,
  interval,
  intervalOptions,
  onInterval,
  startMode,
  onStartMode,
  splitMinGroups,
  fillPair,
  meta,
  onMeta,
  courseNames,
  onFill,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [picking, setPicking] = useState<number | null>(null);
  const named = courseNames.length > 0;

  const inputStyle = {
    ...theme.text.body,
    flex: 1,
    minWidth: 0,
    minHeight: theme.size.touchMin,
    borderWidth: 1,
    borderColor: theme.colors.lineStrong,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space[3],
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
  } as const;

  const colLabel = { ...theme.text.caption, color: theme.colors.inkMuted } as const;
  const groupCol = { minWidth: theme.size.touchMin, flexShrink: 0 } as const;

  function setNamed(index: number, name: string, half: CourseHalf) {
    onMeta(index, { course: formatStartCourse(name, half) });
  }

  return (
    <Card accessibilityLabel={t('groups.tee.tableTitle')}>
      <View style={{ gap: theme.space[3] }}>
        <Text style={{ ...theme.text.label, color: theme.colors.ink }}>{t('groups.tee.tableTitle')}</Text>

        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: theme.space[2] }}>
          <View style={{ minWidth: theme.size.teeTimeCol, flexGrow: 1, flexShrink: 1 }}>
            <TimeField value={firstTee} onChange={onFirstTee} accessibilityLabel={t('groups.tee.first')} />
          </View>
          {intervalOptions.map((n) => (
            <Chip
              key={n}
              label={t('groups.tee.interval', { n })}
              accessibilityLabel={t('groups.tee.intervalLabel', { n })}
              selected={interval === n}
              onPress={() => onInterval(n)}
            />
          ))}
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {(['single', 'double'] as const).map((m) => (
            <Chip
              key={m}
              label={t(`groups.tee.start.${m}`, { out: fillPair[0], in: fillPair[1] })}
              selected={startMode === m}
              onPress={() => onStartMode(m)}
            />
          ))}
        </View>
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t('groups.tee.startHint', { n: splitMinGroups })}
        </Text>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1] }}>
          <Text style={[colLabel, groupCol]}>{t('groups.tee.colGroup')}</Text>
          <Text
            style={{
              ...colLabel,
              width: theme.size.teeTimeCol,
              minWidth: theme.size.teeTimeCol,
              flexShrink: 0,
            }}
          >
            {t('groups.tee.colTime')}
          </Text>
          <Text style={{ ...colLabel, flex: 1, minWidth: 0 }}>{t('groups.tee.colCourse')}</Text>
        </View>

        {meta.map((row, i) => {
          const n = i + 1;
          const parts = parseStartCourse(row.course, courseNames);
          return (
            <View
              key={n}
              style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1] }}
            >
              <Text
                style={{
                  ...theme.text.label,
                  color: theme.colors.ink,
                  ...groupCol,
                }}
              >
                {t('groups.groupLabel', { n })}
              </Text>
              <CompactTimeField
                value={row.tee}
                onChange={(v) => onMeta(i, { tee: v })}
                accessibilityLabel={t('groups.tee.groupTee', { n })}
                placeholder={t('groups.tee.placeholder')}
              />
              <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: theme.space[1] }}>
                {named && parts.kind === 'named' ? (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('groups.tee.groupCourse', { n })}
                      accessibilityValue={{ text: parts.name }}
                      onPress={() => setPicking(i)}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        minHeight: theme.size.touchMin,
                        justifyContent: 'center',
                        paddingHorizontal: theme.space[1],
                        borderWidth: 1,
                        borderColor: theme.colors.lineStrong,
                        borderRadius: theme.radius.md,
                        backgroundColor: theme.colors.surface,
                      }}
                    >
                      <Text
                        numberOfLines={1}
                        ellipsizeMode="clip"
                        style={{ ...theme.text.body, color: theme.colors.ink }}
                      >
                        {parts.name}
                      </Text>
                    </Pressable>
                    {COURSE_HALVES.map((half) => (
                      <Pressable
                        key={half}
                        accessibilityRole="button"
                        accessibilityLabel={t('groups.tee.groupHalf', { n, half })}
                        accessibilityState={{ selected: parts.half === half }}
                        {...ariaPressed(parts.half === half)}
                        onPress={() => setNamed(i, parts.name, half)}
                        style={{
                          width: theme.size.touchMin,
                          minWidth: theme.size.touchMin,
                          maxWidth: theme.size.touchMin,
                          minHeight: theme.size.touchMin,
                          flexShrink: 0,
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: theme.radius.pill,
                          borderWidth: 1,
                          borderColor: parts.half === half ? theme.colors.brand : theme.colors.lineStrong,
                          backgroundColor:
                            parts.half === half ? theme.colors.brandSoft : theme.colors.surface,
                        }}
                      >
                        <Text
                          numberOfLines={1}
                          ellipsizeMode="clip"
                          style={{
                            ...theme.text.caption,
                            color: parts.half === half ? theme.colors.brandText : theme.colors.ink,
                          }}
                        >
                          {half}
                        </Text>
                      </Pressable>
                    ))}
                  </>
                ) : (
                  <TextInput
                    value={row.course}
                    onChangeText={(v) => onMeta(i, { course: v })}
                    accessibilityLabel={t('groups.tee.groupCourse', { n })}
                    placeholder={t('groups.tee.coursePlaceholder')}
                    placeholderTextColor={theme.colors.lineStrong}
                    maxLength={MAX_COURSE_LENGTH}
                    style={inputStyle}
                  />
                )}
              </View>
            </View>
          );
        })}

        <Button label={t('groups.tee.fill')} variant="soft" onPress={onFill} />
      </View>

      <BottomSheet
        visible={picking != null}
        title={t('groups.tee.pickCourse')}
        closeLabel={t('groups.back')}
        onClose={() => setPicking(null)}
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {courseNames.map((name) => {
            const cur = picking != null ? parseStartCourse(meta[picking]!.course, courseNames) : null;
            const selected = cur?.kind === 'named' && cur.name === name;
            return (
              <Chip
                key={name}
                label={name}
                selected={selected}
                onPress={() => {
                  if (picking == null) return;
                  const half = cur?.kind === 'named' ? cur.half : 'OUT';
                  setNamed(picking, name, half);
                  setPicking(null);
                }}
              />
            );
          })}
        </View>
      </BottomSheet>
    </Card>
  );
}
