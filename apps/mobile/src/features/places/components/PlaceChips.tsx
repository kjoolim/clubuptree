import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { ariaPressed } from "../../../ui/ariaPressed";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import type { Place } from "../api";

type Props = {
  places: Place[];
  /** null이면 '다른 장소'(직접 입력) */
  selectedId: string | null;
  onSelect: (place: Place | null) => void;
};

/** 일정 만들기 장소 칩 — 목업 EventRepeat "✓ 솔빛CC 기본 · 하늘숲CC · + 다른 장소" (FR-A30) */
export function PlaceChips({ places, selectedId, onSelect }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
      {places.map((p) => (
        <PlaceChip
          key={p.id}
          label={p.name}
          tag={p.is_default ? t("places.defaultBadge") : undefined}
          accessibilityLabel={
            p.is_default ? t("events.editor.placeChipDefault", { name: p.name }) : p.name
          }
          selected={selectedId === p.id}
          check
          onPress={() => onSelect(p)}
        />
      ))}
      <PlaceChip
        label={t("events.editor.placeOtherPlus")}
        accessibilityLabel={t("events.editor.placeOther")}
        selected={selectedId === null}
        onPress={() => onSelect(null)}
      />
    </View>
  );
}

function PlaceChip({
  label,
  tag,
  selected,
  check = false,
  accessibilityLabel,
  onPress,
}: {
  label: string;
  tag?: string;
  selected: boolean;
  check?: boolean;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const color = selected ? theme.colors.brandText : theme.colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      {...ariaPressed(selected)}
      onPress={onPress}
      style={{
        minHeight: theme.size.touchMin,
        paddingHorizontal: theme.space[4],
        flexDirection: "row",
        alignItems: "center",
        gap: theme.space[2],
        borderRadius: theme.radius.pill,
        borderWidth: 1,
        borderColor: selected ? theme.colors.brand : theme.colors.lineStrong,
        backgroundColor: selected ? theme.colors.brandSoft : theme.colors.surface,
      }}
    >
      <Text style={{ ...theme.text.label, fontFamily: fontFamily.bold, color }}>
        {selected && check ? `✓ ${label}` : label}
      </Text>
      {tag ? (
        <Text
          style={{
            ...theme.text.caption,
            color: theme.colors.inkMuted,
            backgroundColor: theme.colors.surface,
            borderRadius: theme.radius.sm,
            paddingHorizontal: theme.space[1],
          }}
        >
          {tag}
        </Text>
      ) : null}
    </Pressable>
  );
}
