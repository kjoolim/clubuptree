import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";

import { BottomSheet } from "../../../ui/BottomSheet";
import { Button } from "../../../ui/Button";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import type { SeriesScope } from "../api";
import type { ChangeItem, ScopeCounts } from "../scopeForm";

export type SheetScope = SeriesScope | "cancelFollowing";

type Props = {
  visible: boolean;
  mode: "edit" | "cancel";
  /** 반복 일정이 아니면 범위를 묻지 않는다 (취소만) */
  isSeries: boolean;
  /** 'YYYY-MM-DD' 이 회차 날짜 (사용자 시간대) */
  pivotDate: string;
  items?: ChangeItem[];
  scopes: SheetScope[];
  countsFor: (scope: SheetScope) => ScopeCounts | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (scope: SheetScope, reason: string) => void;
};

function Radio({
  selected,
  label,
  hint,
  onPress,
}: {
  selected: boolean;
  label: string;
  hint: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${label}, ${hint}`}
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      onPress={onPress}
      style={{
        flexDirection: "row",
        gap: theme.space[3],
        minHeight: theme.size.touchMin,
        paddingVertical: theme.space[3],
        alignItems: "flex-start",
      }}
    >
      <View
        style={{
          width: theme.space[6],
          height: theme.space[6],
          borderRadius: theme.radius.pill,
          borderWidth: selected ? theme.space[2] - theme.space[1] / 2 : theme.space[1] / 2,
          borderColor: selected ? theme.colors.brand : theme.colors.inkMuted,
          backgroundColor: theme.colors.surface,
        }}
      />
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>{label}</Text>
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{hint}</Text>
      </View>
    </Pressable>
  );
}

/** SCR-403a 반복 일정 수정·취소 범위 시트 (FR-A32, 목업 EventScope) */
export function ScopeSheet({
  visible,
  mode,
  isSeries,
  pivotDate,
  items = [],
  scopes,
  countsFor,
  busy,
  onClose,
  onConfirm,
}: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [scope, setScope] = useState<SheetScope>("this");
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (visible) {
      setScope("this");
      setReason("");
    }
  }, [visible]);

  const date = t("events.scope.date", {
    month: Number(pivotDate.slice(5, 7)),
    day: Number(pivotDate.slice(8, 10)),
  });
  const counts = countsFor(scope);
  const changed = items
    .map((it) =>
      "from" in it
        ? t(`events.scope.item.${it.kind}`, { from: it.from || "-", to: it.to || "-" })
        : t(`events.scope.item.${it.kind}`),
    )
    .join(t("events.scope.itemsJoin"));

  function hintFor(s: SheetScope) {
    const c = countsFor(s);
    switch (s) {
      case "this":
        return t(mode === "edit" ? "events.scope.thisHint" : "events.scope.cancelThisHint", {
          date,
        });
      case "following": {
        const head = t("events.scope.followingHint", { date, count: c?.count ?? 0 });
        return c && c.kept > 0 ? `${head}. ${t("events.scope.keptHint", { count: c.kept })}` : head;
      }
      case "all":
        return t("events.scope.allHint");
      case "cancelFollowing":
        return t("events.scope.cancelFollowingHint", { date, count: c?.count ?? 0 });
    }
  }

  const title =
    mode === "edit"
      ? t("events.scope.editTitle")
      : t(isSeries ? "events.scope.cancelSeriesTitle" : "events.scope.cancelTitle");

  return (
    <BottomSheet
      visible={visible}
      title={title}
      closeLabel={t("events.scope.close")}
      onClose={onClose}
    >
      {changed ? (
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t("events.scope.changed", { items: changed })}
        </Text>
      ) : null}
      {isSeries ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={title}>
          {scopes.map((s, i) => (
            <View
              key={s}
              style={{ borderTopWidth: i === 0 ? 0 : 1, borderTopColor: theme.colors.line }}
            >
              <Radio
                selected={scope === s}
                label={t(
                  `events.scope.option.${s}${mode === "cancel" && s === "this" ? "Cancel" : ""}`,
                )}
                hint={hintFor(s)}
                onPress={() => setScope(s)}
              />
            </View>
          ))}
        </View>
      ) : null}
      {mode === "cancel" ? (
        <View style={{ gap: theme.space[1] }}>
          <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
            {t("events.scope.reason")}
          </Text>
          <TextInput
            accessibilityLabel={t("events.scope.reason")}
            value={reason}
            onChangeText={setReason}
            maxLength={200}
            placeholder={t("events.scope.reasonPlaceholder")}
            placeholderTextColor={theme.colors.inkMuted}
            style={{
              borderWidth: 1,
              borderColor: theme.colors.lineStrong,
              backgroundColor: theme.colors.surface,
              color: theme.colors.ink,
              fontFamily: fontFamily.regular,
              minHeight: theme.size.touchMin,
              borderRadius: theme.radius.md,
              paddingHorizontal: theme.space[3],
            }}
          />
        </View>
      ) : null}
      {counts && counts.notify > 0 ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t(mode === "edit" ? "events.scope.notify" : "events.scope.notifyCancel", {
            count: counts.notify,
          })}
        </Text>
      ) : null}
      <Button
        size="lg"
        label={mode === "edit" ? t("events.scope.save") : t("events.scope.confirmCancel")}
        disabled={busy}
        onPress={() => onConfirm(isSeries ? scope : "this", reason)}
      />
    </BottomSheet>
  );
}
