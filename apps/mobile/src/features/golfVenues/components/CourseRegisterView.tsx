import {
  canSubmitCourses,
  COURSE_ENTRY_MAX,
  COURSE_NAME_MAX,
  courseEntryErrors,
  defaultPar,
  holeCheck,
  initialCourseEntries,
  type CourseEntry,
} from "@clubuptree/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { useTheme } from "../../../ui/theme";
import { addGolfCourses, GolfContribFailed, type GolfContribError, type GolfVenue } from "../api";
import { useInputStyle, VenueCard } from "./formParts";

type Row = { name: string; holes: string; par: string; holePars: number[] | null; parsOpen: boolean };

function toRow(e: CourseEntry): Row {
  return { name: e.name, holes: String(e.holes), par: String(e.par), holePars: null, parsOpen: false };
}

function toEntry(r: Row): CourseEntry {
  return { name: r.name, holes: Number(r.holes), par: Number(r.par) };
}

function defaultPars(holes: number): number[] {
  return Array.from({ length: holes }, () => 4);
}

type Props = {
  venue: GolfVenue;
  submitLabel: string;
  onBack: () => void;
  /** 등록 성공: 코스가 채워진 골프장 */
  onDone: (venue: GolfVenue) => void;
};

/** SCR-438b 코스 정보 등록 — 목업 CourseEdit. 코스가 없는 골프장에 운영진이 처음 등록 (FR-B29 ①) */
export function CourseRegisterView({ venue, submitLabel, onBack, onDone }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const input = useInputStyle();
  const [rows, setRows] = useState<Row[]>(() => initialCourseEntries(venue.holes_total).map(toRow));
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<GolfContribError | null>(null);

  const entries = rows.map(toEntry);
  const errors = courseEntryErrors(entries);
  const check = holeCheck(entries, venue.holes_total);
  const ready = canSubmitCourses(entries);

  function update(i: number, patch: Partial<Row>) {
    setRows((rs) =>
      rs.map((r, j) => {
        if (j !== i) return r;
        const next = { ...r, ...patch };
        if (patch.holes === "9" || patch.holes === "18") {
          next.par = String(defaultPar(Number(patch.holes) as 9 | 18));
        }
        return next;
      }),
    );
  }

  async function submit() {
    setTouched(true);
    if (!ready || saving) return;
    setSaving(true);
    setError(null);
    try {
      const courses = await addGolfCourses(
        venue.id,
        rows.map((r) => ({
          ...toEntry(r),
          ...(r.holePars ? { hole_pars: r.holePars } : {}),
        })),
      );
      onDone({ ...venue, courses });
    } catch (e) {
      setError(e instanceof GolfContribFailed ? e.kind : "failed");
    } finally {
      setSaving(false);
    }
  }

  const head = { ...theme.text.caption, fontFamily: theme.text.label.fontFamily } as const;
  // 목업 CourseEdit: 홀·파 칸은 좁고 이름이 남는 폭을 먹는다. RN-web TextInput은
  // flex:1만으로는 줄지 않아서(기본 min-content) 감싼 View에 minWidth:0을 둔다.
  const numBox = {
    ...input.base,
    width: theme.size.buttonLg,
    flexShrink: 0,
  } as const;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t("courseEdit.registerTitle")}
        leading={{ kind: "back", label: t("courseEdit.back"), onPress: onBack }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}
      >
        <VenueCard venue={venue} />
        <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
          {t("courseEdit.intro")}{" "}
          <Text style={{ color: theme.colors.inkMuted }}>{t("courseEdit.introMuted")}</Text>
        </Text>
        {error ? <Banner tone="danger" message={t(`courseEdit.errors.${error}`)} /> : null}

        <View style={{ gap: theme.space[2] }}>
          <View style={{ flexDirection: "row", gap: theme.space[2], alignItems: "center" }}>
            <Text style={{ ...head, flex: 1, minWidth: 0 }}>{t("courseEdit.colName")}</Text>
            <Text style={{ ...head, width: numBox.width, flexShrink: 0 }}>
              {t("courseEdit.colHoles")}
            </Text>
            <Text style={{ ...head, width: numBox.width, flexShrink: 0 }}>
              {t("courseEdit.colPar")}
            </Text>
            <View style={{ width: theme.size.touchMin, flexShrink: 0 }} />
          </View>
          {rows.map((r, i) => {
            const n = i + 1;
            const err = touched ? errors[i] : null;
            return (
              <View key={i} style={{ gap: theme.space[1] }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <TextInput
                      value={r.name}
                      onChangeText={(v) => update(i, { name: v })}
                      accessibilityLabel={t("courseEdit.rowName", { n })}
                      placeholder={t("courseEdit.namePlaceholder")}
                      placeholderTextColor={theme.colors.inkMuted}
                      maxLength={COURSE_NAME_MAX}
                      style={[
                        input.base,
                        { width: "100%" },
                        err === "name" || err === "duplicate" ? input.invalid : null,
                      ]}
                    />
                  </View>
                  <TextInput
                    value={r.holes}
                    onChangeText={(v) => update(i, { holes: v.replace(/\D/g, "") })}
                    accessibilityLabel={t("courseEdit.rowHoles", { n })}
                    keyboardType="number-pad"
                    maxLength={2}
                    style={[numBox, err === "holes" ? input.invalid : null]}
                  />
                  <TextInput
                    value={r.par}
                    onChangeText={(v) => update(i, { par: v.replace(/\D/g, "") })}
                    accessibilityLabel={t("courseEdit.rowPar", { n })}
                    keyboardType="number-pad"
                    maxLength={2}
                    style={[numBox, err === "par" ? input.invalid : null]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("courseEdit.rowRemove", { n })}
                    disabled={rows.length <= 1}
                    onPress={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                    style={{
                      width: theme.size.touchMin,
                      minHeight: theme.size.touchMin,
                      flexShrink: 0,
                      alignItems: "center",
                      justifyContent: "center",
                      opacity: rows.length <= 1 ? 0.4 : 1,
                    }}
                  >
                    <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>✕</Text>
                  </Pressable>
                </View>
                {err ? (
                  <Text style={{ ...theme.text.caption, color: theme.colors.danger }}>
                    {t(`courseEdit.rowError.${err}`)}
                  </Text>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: r.parsOpen }}
                  accessibilityLabel={t("courseEdit.holeParsToggle")}
                  onPress={() =>
                    setRows((rs) =>
                      rs.map((x, j) => {
                        if (j !== i) return x;
                        const open = !x.parsOpen;
                        const holesN = Number(x.holes) === 18 ? 18 : 9;
                        return {
                          ...x,
                          parsOpen: open,
                          holePars: open ? x.holePars ?? defaultPars(holesN) : x.holePars,
                        };
                      }),
                    )
                  }
                  style={{ minHeight: theme.size.touchMin, justifyContent: "center" }}
                >
                  <Text style={{ ...theme.text.caption, color: theme.colors.brandText }}>
                    {t("courseEdit.holeParsToggle")}
                  </Text>
                </Pressable>
                {r.parsOpen && r.holePars
                  ? r.holePars.map((hp, hi) => (
                      <View
                        key={hi}
                        style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}
                      >
                        <Text style={{ flex: 1, ...theme.text.caption, color: theme.colors.ink }}>
                          {t("courseEdit.holeParLabel", { n: hi + 1 })}
                        </Text>
                        {([3, 4, 5] as const).map((v) => (
                          <Pressable
                            key={v}
                            accessibilityRole="button"
                            accessibilityState={{ selected: hp === v }}
                            accessibilityLabel={t("courseEdit.holeParChip", { n: hi + 1, par: v })}
                            onPress={() =>
                              setRows((rs) =>
                                rs.map((x, j) => {
                                  if (j !== i || !x.holePars) return x;
                                  const next = [...x.holePars];
                                  next[hi] = v;
                                  const parSum = next.reduce((a, b) => a + b, 0);
                                  return { ...x, holePars: next, par: String(parSum) };
                                }),
                              )
                            }
                            style={{
                              minHeight: 40,
                              minWidth: 40,
                              alignItems: "center",
                              justifyContent: "center",
                              borderRadius: theme.radius.sm,
                              backgroundColor:
                                hp === v ? theme.colors.brandSoft : theme.colors.surfaceAlt,
                            }}
                          >
                            <Text
                              style={{
                                ...theme.text.label,
                                color: hp === v ? theme.colors.brandText : theme.colors.ink,
                              }}
                            >
                              {v}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    ))
                  : null}
              </View>
            );
          })}
        </View>
        {rows.length < COURSE_ENTRY_MAX ? (
          <Button
            label={t("courseEdit.addRow")}
            variant="soft"
            onPress={() => setRows((rs) => [...rs, { name: "", holes: "9", par: "36", holePars: null, parsOpen: false }])}
          />
        ) : null}

        <Card>
          <Text
            accessibilityLiveRegion="polite"
            style={{ ...theme.text.caption, color: theme.colors.inkMuted }}
          >
            <Text style={{ fontFamily: theme.text.label.fontFamily, color: theme.colors.ink }}>
              {t("courseEdit.total", { n: check.total })}
            </Text>
            {check.status === "match" ? (
              t("courseEdit.match")
            ) : check.status === "mismatch" ? (
              <Text style={{ color: theme.colors.warning }}>
                {t("courseEdit.mismatch", { n: check.expected })}
              </Text>
            ) : null}
            {"\n"}
            {t("courseEdit.later")}
          </Text>
        </Card>
      </ScrollView>
      <BottomActionBar
        actions={[{ label: submitLabel, onPress: () => void submit(), disabled: saving }]}
      />
    </View>
  );
}
