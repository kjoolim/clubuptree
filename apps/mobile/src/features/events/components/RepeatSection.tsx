import type { Weekday } from "@clubuptree/core";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { Card } from "../../../ui/Card";
import { Chip } from "../../../ui/Chip";
import { DateField } from "../../../ui/DateField";
import { SegmentedControl } from "../../../ui/SegmentedControl";
import { useTheme } from "../../../ui/theme";
import {
  effectiveMonthlyMode,
  monthlyModes,
  repeatPreview,
  toggleDay,
  withFreq,
  type RepeatEnd,
  type RepeatForm,
  type RepeatFreq,
} from "../repeatForm";
import { lastDateLabel, monthlyModeLabel, previewDateLabels, type Translate } from "../repeatView";

/** 월요일부터 (목업 순서) */
const WEEK: Weekday[] = [1, 2, 3, 4, 5, 6, 0];
const ENDS: RepeatEnd[] = ["year", "yearEnd", "until", "forever"];

type Props = {
  repeat: RepeatForm;
  startDate: string;
  startTime: string;
  sport: "golf" | "jokgu" | "badminton";
  error?: string;
  onChange: (repeat: RepeatForm) => void;
};

/** SCR-403 반복·끝나는 날·다음 일정 미리보기 (FR-A31, 목업 EventRepeat) */
export function RepeatSection({ repeat, startDate, startTime, sport, error, onChange }: Props) {
  const { t: tr, i18n } = useTranslation();
  const t: Translate = (k, o) => tr(k, o ?? {});
  const theme = useTheme();
  const label = { ...theme.text.label, color: theme.colors.ink };
  const hint = { ...theme.text.caption, color: theme.colors.inkMuted };
  const row = { flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] } as const;
  const preview = repeatPreview(repeat, startDate, startTime);
  const total = preview?.total ?? 0;
  const yearTotal =
    repeat.freq === "none"
      ? 0
      : (repeatPreview({ ...repeat, end: "year" }, startDate, startTime)?.total ?? 0);
  const weekly = repeat.freq === "weekly" || repeat.freq === "biweekly";

  const endHint = (() => {
    if (!preview) return null;
    if (repeat.end === "forever") {
      return t(weekly ? "events.repeat.hint.foreverWeekly" : "events.repeat.hint.foreverMonthly");
    }
    if (repeat.end === "year") {
      return t(
        sport === "golf" && repeat.freq === "monthly"
          ? "events.repeat.hint.yearGolf"
          : "events.repeat.hint.year",
        { count: total },
      );
    }
    return t(`events.repeat.hint.${repeat.end}`, { count: total });
  })();

  return (
    <View style={{ gap: theme.space[2] }}>
      <Text style={label}>{t("events.repeat.title")}</Text>
      <SegmentedControl
        accessibilityLabel={t("events.repeat.title")}
        options={(["none", "weekly", "biweekly", "monthly"] as const).map((f) => ({
          value: f,
          label: t(`events.repeat.freq.${f}`),
        }))}
        value={repeat.freq}
        onChange={(v) => onChange(withFreq(repeat, v as RepeatFreq, startDate))}
      />

      {weekly ? (
        <View style={row} accessibilityLabel={t("events.repeat.days")}>
          {WEEK.map((d) => (
            <Chip
              key={d}
              label={t(`events.repeat.wd${d}`)}
              accessibilityLabel={t(`events.repeat.wdl${d}`)}
              selected={repeat.byDay.includes(d)}
              onPress={() => onChange(toggleDay(repeat, d))}
            />
          ))}
        </View>
      ) : null}

      {repeat.freq === "monthly" ? (
        <View style={row} accessibilityLabel={t("events.repeat.monthlyLabel")}>
          {monthlyModes(startDate).map((m) => (
            <Chip
              key={m}
              label={monthlyModeLabel(m, startDate, t)}
              selected={effectiveMonthlyMode(repeat, startDate) === m}
              onPress={() => onChange({ ...repeat, monthly: m })}
            />
          ))}
        </View>
      ) : null}

      {repeat.freq !== "none" ? (
        <>
          <Text style={[label, { marginTop: theme.space[2] }]}>{t("events.repeat.endTitle")}</Text>
          <View style={row}>
            {ENDS.map((e) => (
              <Chip
                key={e}
                label={t(`events.repeat.end.${e}`, { count: yearTotal })}
                selected={repeat.end === e}
                onPress={() => onChange({ ...repeat, end: e })}
              />
            ))}
          </View>
          {repeat.end === "until" ? (
            <DateField
              value={repeat.untilDate}
              onChange={(v) => onChange({ ...repeat, untilDate: v })}
              accessibilityLabel={t("events.repeat.untilDate")}
              placeholder={t("events.repeat.untilDate")}
              invalid={Boolean(error)}
            />
          ) : null}
          {error ? (
            <Text
              accessibilityRole="alert"
              style={{ ...theme.text.caption, color: theme.colors.danger }}
            >
              {error}
            </Text>
          ) : endHint ? (
            <Text style={hint}>{endHint}</Text>
          ) : null}

          {preview && preview.first.length > 0 ? (
            <>
              <Text style={[label, { marginTop: theme.space[2] }]}>
                {t("events.repeat.previewTitle")}
              </Text>
              <Card accessibilityLabel={t("events.repeat.previewTitle")}>
                <View accessibilityRole="list">
                  {previewDateLabels(
                    preview.first.map((s) => s.slice(0, 10)),
                    i18n.language,
                    t,
                  ).map((dateLabel, i) => (
                    <View
                      key={preview.first[i]}
                      accessibilityRole="text"
                      accessibilityLabel={`${dateLabel} ${preview.first[i]?.slice(11) ?? ""}`}
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                        paddingVertical: theme.space[2],
                        borderBottomWidth: 1,
                        borderBottomColor: theme.colors.line,
                      }}
                    >
                      <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
                        {dateLabel}
                      </Text>
                      <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
                        {preview.first[i]?.slice(11)}
                      </Text>
                    </View>
                  ))}
                  {preview.total === null || preview.total > preview.first.length ? (
                    <Text
                      style={{
                        ...theme.text.body,
                        color: theme.colors.inkMuted,
                        paddingTop: theme.space[2],
                      }}
                    >
                      {preview.total === null || !preview.last
                        ? t("events.repeat.previewForever")
                        : t("events.repeat.previewMore", {
                            count: preview.total - preview.first.length,
                            last: lastDateLabel(preview.last.slice(0, 10), t),
                          })}
                    </Text>
                  ) : null}
                </View>
              </Card>
            </>
          ) : null}
          <Text style={hint}>
            {t(sport === "golf" ? "events.repeat.noteGolf" : "events.repeat.noteJokgu")}
          </Text>
        </>
      ) : null}
    </View>
  );
}
