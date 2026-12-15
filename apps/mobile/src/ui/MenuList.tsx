import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { Badge } from "./Badge";
import { LineIcon } from "./LineIcon";
import { useTheme } from "./theme";

/** 묶음 이름 + 흰 카드 (목업 Me·ClubMenu·ClubSettings의 줄 목록) */
export function MenuSection({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[2] }}>
      <Text
        accessibilityRole="header"
        style={{
          ...theme.text.caption,
          fontFamily: theme.text.label.fontFamily,
          color: theme.colors.inkMuted,
        }}
      >
        {title}
      </Text>
      <View
        style={{
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radius.md,
          borderWidth: 1,
          borderColor: theme.colors.line,
          paddingHorizontal: theme.space[4],
        }}
      >
        {children}
      </View>
    </View>
  );
}

type RowProps = {
  title: string;
  /** 제목 옆 꼬리표 (목업 Me 역할) */
  badge?: string;
  /** 오른쪽 숫자 배지 (목업 ClubMenu 가입 대기 수) */
  count?: number;
  /** 오른쪽 현재 값 요약 */
  value?: string;
  chevron?: boolean;
  muted?: boolean;
  last?: boolean;
  /** 아직 없는 하위 화면: 지금 값 뒤에 "준비 중", 누를 수 없음 */
  soonLabel?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

export function MenuRow({
  title,
  badge,
  count,
  value,
  chevron = true,
  muted = false,
  last = false,
  soonLabel,
  onPress,
  accessibilityLabel,
  accessibilityHint,
}: RowProps) {
  const theme = useTheme();
  const disabled = Boolean(soonLabel) || !onPress;
  const countLabel = count ? String(count) : undefined;
  const right = soonLabel
    ? [value, soonLabel].filter(Boolean).join(" · ")
    : value ?? null;
  const showChevron = Boolean(chevron && !disabled && !soonLabel);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ??
        [title, badge, countLabel, value, soonLabel].filter(Boolean).join(", ")
      }
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: theme.size.touchMin + theme.space[1],
        flexDirection: "row",
        alignItems: "center",
        gap: theme.space[3],
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: theme.colors.line,
      }}
    >
      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
        <Text
          numberOfLines={1}
          style={{
            ...theme.text.body,
            color: muted || soonLabel ? theme.colors.inkMuted : theme.colors.ink,
            flexShrink: 1,
          }}
        >
          {title}
        </Text>
        {badge ? <Badge label={badge} variant="brand-soft" /> : null}
      </View>
      {countLabel ? (
        <View>
          <Badge label={countLabel} variant="level" />
        </View>
      ) : null}
      {right ? (
        <Text
          numberOfLines={1}
          style={{ ...theme.text.caption, color: theme.colors.inkMuted, flexShrink: 1 }}
        >
          {right}
        </Text>
      ) : null}
      {showChevron ? (
        <LineIcon
          name="chevronRight"
          color={theme.colors.inkMuted}
          size={theme.space[4] + theme.space[1]}
        />
      ) : null}
    </Pressable>
  );
}
