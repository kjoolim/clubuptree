import { type HoleQuickKind } from '@clubuptree/core';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { Card } from '../../../ui/Card';
import { useTheme } from '../../../ui/theme';
import { fontFamily, tabularNums } from '../../../ui/tokens';
import { formatVsPar } from '../holeByHoleView';
import { STROKE_MAX, STROKE_MIN } from './ScorecardInputGrid';

type Props = {
  name: string;
  strokes: number;
  par: number | null;
  cumulativeVs: number | null;
  onBump: (delta: number) => void;
  onQuick: (kind: HoleQuickKind) => void;
};

const QUICK: HoleQuickKind[] = ['birdie', 'par', 'bogey', 'double', 'plus3'];

/** CLU-180: 같은 조 1명 카드 (−/+ · 빠른 버튼 · 누적 오버파) */
export function HolePlayerCard({ name, strokes, par, cumulativeVs, onBump, onQuick }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const vsLabel = formatVsPar(cumulativeVs);
  const step = {
    width: theme.size.touchMin,
    height: theme.size.touchMin,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.brandSoft,
  };

  return (
    <Card accessibilityLabel={t('match.holes.playerCard', { name })}>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: theme.space[2],
        }}
      >
        <Text style={{ fontFamily: fontFamily.bold, fontSize: 16, color: theme.colors.ink }}>
          {name}
        </Text>
        {vsLabel != null ? (
          <Text
            accessibilityLabel={t('match.holes.cumulativeA11y', { name, vs: vsLabel })}
            style={{
              fontFamily: fontFamily.semibold,
              fontSize: 14,
              color: theme.colors.inkMuted,
              ...tabularNums,
            }}
          >
            {t('match.holes.cumulative', { vs: vsLabel })}
          </Text>
        ) : null}
      </View>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: theme.space[3],
          marginBottom: theme.space[3],
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('match.holes.minus', { name })}
          disabled={strokes <= STROKE_MIN}
          onPress={() => onBump(-1)}
          style={step}
        >
          <Text style={{ fontFamily: fontFamily.bold, fontSize: 22, color: theme.colors.brandText }}>
            −
          </Text>
        </Pressable>
        <Text
          accessibilityLabel={t('match.holes.strokesA11y', { name, strokes })}
          style={{
            minWidth: 48,
            textAlign: 'center',
            fontFamily: fontFamily.bold,
            fontSize: 36,
            lineHeight: 42,
            color: theme.colors.ink,
            ...tabularNums,
          }}
        >
          {strokes}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('match.holes.plus', { name })}
          disabled={strokes >= STROKE_MAX}
          onPress={() => onBump(1)}
          style={step}
        >
          <Text style={{ fontFamily: fontFamily.bold, fontSize: 22, color: theme.colors.brandText }}>
            +
          </Text>
        </Pressable>
      </View>

      {par != null ? (
        <Text
          style={{
            ...theme.text.caption,
            color: theme.colors.inkMuted,
            textAlign: 'center',
            marginBottom: theme.space[2],
          }}
        >
          {t('match.scorecard.parShort', { n: par })}
        </Text>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        {QUICK.map((kind) => (
          <Pressable
            key={kind}
            accessibilityRole="button"
            accessibilityLabel={t(`match.holes.quick.${kind}`, { name })}
            onPress={() => onQuick(kind)}
            style={{
              minHeight: theme.size.touchMin,
              paddingHorizontal: theme.space[3],
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: theme.radius.sm,
              borderWidth: 1,
              borderColor: theme.colors.line,
              backgroundColor: theme.colors.surface,
            }}
          >
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
              {t(`match.holes.quickLabel.${kind}`)}
            </Text>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}
