import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, TextInput, View } from "react-native";

import { Button } from "../../../ui/Button";
import { SegmentedControl } from "../../../ui/SegmentedControl";
import { useTheme } from "../../../ui/theme";
import {
  getGolfStartDefaults,
  GOLF_COURSE_LABEL_MAX,
  GOLF_SPLIT_RANGE,
  GOLF_TEE_INTERVAL_RANGE,
  type GolfGenderMixDefault,
  type GolfStartDefaults,
  updateGolfStartDefaults,
} from "../api";

/** SCR-424 골프 출발 기본값 (FR-B18): 티 간격, 두 코스 출발 기준 조 수, 코스 이름 2개 */
export function GolfStartSettings({
  clubId,
  onError,
  onChange,
}: {
  clubId: string;
  onError: () => void;
  onChange?: (next: GolfStartDefaults) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [value, setValue] = useState<GolfStartDefaults | null>(null);
  const [labels, setLabels] = useState<[string, string]>(["", ""]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getGolfStartDefaults(clubId)
      .then((d) => {
        setValue(d);
        setLabels([d.courseLabels[0], d.courseLabels[1]]);
      })
      .catch(onError);
  }, [clubId, onError]);

  async function save(patch: Partial<GolfStartDefaults>) {
    setBusy(true);
    try {
      const next = await updateGolfStartDefaults(clubId, patch);
      setValue(next);
      onChange?.(next);
      setLabels([next.courseLabels[0], next.courseLabels[1]]);
    } catch {
      onError();
    } finally {
      setBusy(false);
    }
  }

  function saveLabels() {
    if (!value) return;
    const trimmed: [string, string] = [labels[0].trim(), labels[1].trim()];
    if (!trimmed[0] || !trimmed[1]) {
      setLabels([value.courseLabels[0], value.courseLabels[1]]);
      return;
    }
    if (trimmed[0] === value.courseLabels[0] && trimmed[1] === value.courseLabels[1]) return;
    void save({ courseLabels: trimmed });
  }

  if (!value) return null;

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
  const stepperValue = {
    ...theme.text.heading,
    color: theme.colors.ink,
    minWidth: theme.size.touchMin * 2,
    textAlign: "center",
  } as const;

  return (
    <View style={{ gap: theme.space[3] }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
        <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>
          {t("club.settings.golfStart.interval")}
        </Text>
        <Button
          label="−"
          variant="secondary"
          accessibilityLabel={t("club.settings.golfStart.intervalLess")}
          disabled={busy || value.teeIntervalMin <= GOLF_TEE_INTERVAL_RANGE.min}
          onPress={() => void save({ teeIntervalMin: value.teeIntervalMin - 1 })}
        />
        <Text style={stepperValue}>
          {t("club.settings.golfStart.minutes", { n: value.teeIntervalMin })}
        </Text>
        <Button
          label="+"
          variant="secondary"
          accessibilityLabel={t("club.settings.golfStart.intervalMore")}
          disabled={busy || value.teeIntervalMin >= GOLF_TEE_INTERVAL_RANGE.max}
          onPress={() => void save({ teeIntervalMin: value.teeIntervalMin + 1 })}
        />
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
        <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>
          {t("club.settings.golfStart.split")}
        </Text>
        <Button
          label="−"
          variant="secondary"
          accessibilityLabel={t("club.settings.golfStart.splitLess")}
          disabled={busy || value.splitMinGroups <= GOLF_SPLIT_RANGE.min}
          onPress={() => void save({ splitMinGroups: value.splitMinGroups - 1 })}
        />
        <Text style={stepperValue}>
          {t("club.settings.golfStart.groupsOrMore", { n: value.splitMinGroups })}
        </Text>
        <Button
          label="+"
          variant="secondary"
          accessibilityLabel={t("club.settings.golfStart.splitMore")}
          disabled={busy || value.splitMinGroups >= GOLF_SPLIT_RANGE.max}
          onPress={() => void save({ splitMinGroups: value.splitMinGroups + 1 })}
        />
      </View>
      <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
        {t("club.settings.golfStart.splitHint", {
          n: value.splitMinGroups,
          out: value.courseLabels[0],
          in: value.courseLabels[1],
        })}
      </Text>

      <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
        {t("club.settings.golfStart.courses")}
      </Text>
      <View style={{ flexDirection: "row", gap: theme.space[2] }}>
        {([0, 1] as const).map((i) => (
          <TextInput
            key={i}
            value={labels[i]}
            onChangeText={(v) => setLabels((prev) => (i === 0 ? [v, prev[1]] : [prev[0], v]))}
            onBlur={saveLabels}
            onSubmitEditing={saveLabels}
            accessibilityLabel={t(
              i === 0 ? "club.settings.golfStart.course1" : "club.settings.golfStart.course2",
            )}
            maxLength={GOLF_COURSE_LABEL_MAX}
            editable={!busy}
            style={inputStyle}
          />
        ))}
      </View>

      <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
        {t("club.settings.golfStart.genderMix")}
      </Text>
      <SegmentedControl
        value={value.genderMixDefault}
        accessibilityLabel={t("club.settings.golfStart.genderMix")}
        disabled={busy}
        onChange={(v) => void save({ genderMixDefault: v as GolfGenderMixDefault })}
        options={[
          { value: "any", label: t("club.settings.golfStart.genderMixAny") },
          { value: "same", label: t("club.settings.golfStart.genderMixSame") },
          { value: "mixed", label: t("club.settings.golfStart.genderMixMixed") },
        ]}
      />
    </View>
  );
}
