import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, TextInput, View } from "react-native";

import { formatDateLabel } from "../../../lib/datetime";
import { BottomSheet } from "../../../ui/BottomSheet";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useTheme } from "../../../ui/theme";
import { TimeField } from "../../../ui/TimeField";
import { fontFamily } from "../../../ui/tokens";
import type { Place } from "../../places/api";
import { PlaceChips } from "../../places/components/PlaceChips";
import type { PlanPlace, PlanRow, RowDraft } from "../yearPlan";

type Props = {
  row: PlanRow | null;
  places: Place[];
  isGolf: boolean;
  onApply: (next: RowDraft) => void;
  onOff: () => void;
  onRevert: () => void;
  onClose: () => void;
};

/** SCR-439a 줄 편집: 날짜·시각·장소·티오프 또는 쉬는 달 (FR-A33). 저장은 화면 아래 [변경 n건 저장]에서 한 번에 */
export function PlanRowSheet({ row, places, isGolf, onApply, onOff, onRevert, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [place, setPlace] = useState<PlanPlace>({ id: null, name: null, url: null });
  const [tee, setTee] = useState("");

  useEffect(() => {
    if (!row) return;
    setDate(row.date);
    setTime(row.time);
    setPlace(row.place);
    setTee(row.tee ?? "");
  }, [row]);

  const saved = place.id ? places.some((p) => p.id === place.id) : false;
  const choices =
    place.id && !saved
      ? [
          ...places,
          {
            id: place.id,
            name: place.name ?? "",
            map_url: place.url,
            is_default: false,
          } as Place,
        ]
      : places;
  const inputStyle = {
    borderWidth: 1,
    borderColor: theme.colors.lineStrong,
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
    fontFamily: fontFamily.regular,
    minHeight: theme.size.touchMin,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space[3],
  } as const;
  const labelStyle = { ...theme.text.label, color: theme.colors.ink };

  return (
    <BottomSheet
      visible={row !== null}
      title={
        row ? t("events.plan.rowTitle", { date: formatDateLabel(row.date, i18n.language) }) : ""
      }
      closeLabel={t("events.plan.close")}
      onClose={onClose}
    >
      {row ? (
        <View style={{ gap: theme.space[3] }}>
          <View style={{ flexDirection: "row", gap: theme.space[2] }}>
            <View style={{ flex: 3, gap: theme.space[1] }}>
              <Text style={labelStyle}>{t("events.plan.date")}</Text>
              <DateField
                value={date}
                onChange={setDate}
                accessibilityLabel={t("events.plan.date")}
              />
            </View>
            <View style={{ flex: 2, gap: theme.space[1] }}>
              <Text style={labelStyle}>{t("events.plan.startTime")}</Text>
              <TimeField
                value={time}
                onChange={setTime}
                accessibilityLabel={t("events.plan.startTime")}
              />
            </View>
          </View>
          <View style={{ gap: theme.space[1] }}>
            <Text style={labelStyle}>{t("events.plan.place")}</Text>
            <PlaceChips
              places={choices}
              selectedId={place.id}
              onSelect={(p) =>
                setPlace(
                  p
                    ? { id: p.id, name: p.name, url: p.map_url ?? null }
                    : {
                        id: null,
                        name: place.id ? "" : place.name,
                        url: place.id ? null : place.url,
                      },
                )
              }
            />
            {place.id === null ? (
              <TextInput
                value={place.name ?? ""}
                onChangeText={(v) => setPlace((p) => ({ ...p, name: v }))}
                accessibilityLabel={t("events.plan.placeName")}
                placeholder={t("events.plan.placeName")}
                placeholderTextColor={theme.colors.inkMuted}
                maxLength={60}
                style={inputStyle}
              />
            ) : null}
          </View>
          {isGolf ? (
            <View style={{ gap: theme.space[1] }}>
              <Text style={labelStyle}>{t("events.plan.tee")}</Text>
              <TimeField
                value={tee}
                onChange={setTee}
                accessibilityLabel={t("events.plan.tee")}
                placeholder={t("events.plan.teeUnknown")}
              />
            </View>
          ) : null}
          <Button
            size="lg"
            label={t("events.plan.apply")}
            onPress={() =>
              onApply({
                date,
                time,
                place: {
                  id: place.id,
                  name: place.id ? place.name : place.name?.trim() || null,
                  url: place.url,
                },
                ...(isGolf ? { tee: tee || null } : {}),
              })
            }
          />
          <Button
            variant="secondary"
            label={row.cancelled ? t("events.plan.undoOff") : t("events.plan.makeOff")}
            onPress={row.cancelled ? onRevert : onOff}
          />
          {row.changed && !row.cancelled ? (
            <Button variant="soft" label={t("events.plan.revert")} onPress={onRevert} />
          ) : null}
        </View>
      ) : null}
    </BottomSheet>
  );
}
