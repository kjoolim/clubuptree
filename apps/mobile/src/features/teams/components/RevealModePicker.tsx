import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Chip } from "../../../ui/Chip";
import { PickerField } from "../../../ui/PickerField";
import { useTheme } from "../../../ui/theme";

export type GroupRevealMode = "on_finalize" | "scheduled" | "manual";

type Props = {
  mode: GroupRevealMode;
  onMode: (mode: GroupRevealMode) => void;
  date: string;
  time: string;
  onDate: (value: string) => void;
  onTime: (value: string) => void;
};

/** 확정 시 공개 시점. 하단 주 버튼은 확정 하나. */
export function RevealModePicker({ mode, onMode, date, time, onDate, onTime }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const modes: GroupRevealMode[] = ["on_finalize", "scheduled", "manual"];
  return (
    <View style={{ gap: theme.space[2] }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
        {modes.map((m) => (
          <Chip
            key={m}
            label={t(`groups.reveal.${m}`)}
            selected={mode === m}
            onPress={() => onMode(m)}
          />
        ))}
      </View>
      {mode === "scheduled" ? (
        <View style={{ flexDirection: "row", gap: theme.space[2] }}>
          <View style={{ flex: 1 }}>
            <PickerField
              mode="date"
              value={date}
              onChange={onDate}
              accessibilityLabel={t("groups.reveal.atDate")}
            />
          </View>
          <View style={{ flex: 1 }}>
            <PickerField
              mode="time"
              value={time}
              onChange={onTime}
              accessibilityLabel={t("groups.reveal.atTime")}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}
