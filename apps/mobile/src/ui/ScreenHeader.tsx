import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { LineIcon } from './LineIcon';
import { useTheme } from './theme';

type Props = {
  title: string;
  /** 왼쪽 버튼: close=✕(목업 JokguInput), back=선 아이콘 chevron(목업 EventDetail). 없으면 제목만(SCR-005a 시작 진입) */
  leading?: { kind: 'close' | 'back'; label: string; onPress: () => void } | null;
  /** 오른쪽 버튼: 글자(목업 JokguInput [규칙]) 또는 아이콘(목업 EventDetail 공유, icon이 있으면 label은 읽기 전용) */
  trailing?: { label: string; onPress: () => void; accessibilityLabel?: string; icon?: ReactNode };
  /** 제목 아래 한 줄 (목업 Teams "토요일 정기 모임 · 출석 10명") */
  subtitle?: string;
  /** 오른쪽 상태 표시, 버튼 아님 (목업 Teams "이성민 보는 중") */
  aside?: ReactNode;
};

/** 세부 화면 상단 바 — 목업 JokguInput 상단 (IMPLEMENTATION_GUIDE §5) */
export function ScreenHeader({ title, leading, trailing, subtitle, aside }: Props) {
  const theme = useTheme();
  return (
    <View
      style={{
        minHeight: theme.size.touchMin + theme.space[4],
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[1],
        padding: theme.space[2],
        backgroundColor: theme.colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.line,
      }}
    >
      {leading ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={leading.label}
          onPress={leading.onPress}
          style={{
            minWidth: theme.size.touchMin,
            minHeight: theme.size.touchMin,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {leading.kind === 'close' ? (
            <Text style={{ ...theme.text.title, color: theme.colors.ink }}>✕</Text>
          ) : (
            <LineIcon name="chevronLeft" color={theme.colors.ink} />
          )}
        </Pressable>
      ) : (
        <View style={{ width: theme.space[2] }} />
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          accessibilityRole="header"
          numberOfLines={theme.textScale > 1 ? 2 : 1}
          style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={theme.textScale > 1 ? 2 : 1}
            style={{ ...theme.text.caption, color: theme.colors.inkMuted }}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {aside}
      {trailing ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={trailing.accessibilityLabel ?? trailing.label}
          onPress={trailing.onPress}
          style={{
            minHeight: theme.size.touchMin,
            minWidth: theme.size.touchMin,
            paddingHorizontal: trailing.icon ? 0 : theme.space[3],
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {trailing.icon ?? (
            <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>{trailing.label}</Text>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}
