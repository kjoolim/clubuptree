import { Pressable, Text, View } from 'react-native';

import { useTheme } from '../../../ui/theme';
import { fontFamily, tabularNums } from '../../../ui/tokens';

type Props = {
  /** 0-based 홀 인덱스 목록 (전반 0~8 / 후반 9~17) */
  indexes: number[];
  scores: number[];
  currentIndex: number;
  onSelect: (index: number) => void;
  holeLabel: (holeNo: number) => string;
  stripLabel: string;
  /** 확인 필요(낮은 신뢰도) 홀 — warningSoft */
  reviewIndexes?: readonly number[];
};

/** CLU-180: 상단 9칸 홀 스트립 (입력값·탭 이동) */
export function HoleStrip({
  indexes,
  scores,
  currentIndex,
  onSelect,
  holeLabel,
  stripLabel,
  reviewIndexes = [],
}: Props) {
  const theme = useTheme();
  const review = new Set(reviewIndexes);

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={stripLabel}
      style={{
        flexDirection: 'row',
        gap: theme.space[1],
        paddingVertical: theme.space[1],
      }}
    >
      {indexes.map((idx) => {
        const holeNo = idx + 1;
        const selected = idx === currentIndex;
        const needsReview = review.has(idx);
        const value = scores[idx];
        return (
          <Pressable
            key={idx}
            accessibilityRole="tab"
            accessibilityLabel={holeLabel(holeNo)}
            accessibilityState={{ selected }}
            onPress={() => onSelect(idx)}
            style={{
              flex: 1,
              minHeight: theme.size.touchMin,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: theme.radius.sm,
              backgroundColor: selected
                ? theme.colors.brandSoft
                : needsReview
                  ? theme.colors.warningSoft
                  : theme.colors.surfaceAlt,
              borderWidth: selected || needsReview ? 1.5 : 0,
              borderColor: selected ? theme.colors.brand : theme.colors.warning,
            }}
          >
            <Text
              style={{
                fontFamily: fontFamily.regular,
                fontSize: 11,
                color: theme.colors.inkMuted,
                ...tabularNums,
              }}
            >
              {holeNo}
            </Text>
            <Text
              style={{
                fontFamily: fontFamily.bold,
                fontSize: 15,
                color: selected ? theme.colors.brandText : theme.colors.ink,
                ...tabularNums,
              }}
            >
              {value ?? '–'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
