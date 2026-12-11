import { COURSE_NAME_MAX, courseEntryError, defaultPar } from "@clubuptree/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, TextInput, View } from "react-native";

import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Card } from "../../../ui/Card";
import { Chip } from "../../../ui/Chip";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { useTheme } from "../../../ui/theme";
import {
  GolfContribFailed,
  listMyGolfSuggestions,
  suggestGolfCourseChange,
  type GolfContribError,
  type GolfVenue,
  type SuggestionInput,
  type SuggestionKind,
} from "../api";
import { FormField, useInputStyle, VenueCard } from "./formParts";

const NOTE_MAX = 200;

type Props = {
  venue: GolfVenue;
  onBack: () => void;
  /** 보낸 뒤 (운영팀 확인 전까지 반영되지 않는다) */
  onSent: () => void;
};

/** SCR-438b 수정 제안 (회원, FR-B29 ②). 코스가 없으면 '코스 추가'만 고를 수 있다 */
export function CourseSuggestView({ venue, onBack, onSent }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const input = useInputStyle();
  const hasCourses = venue.courses.length > 0;
  const kinds: SuggestionKind[] = hasCourses
    ? ["add_course", "rename", "par", "archive", "close_venue"]
    : ["add_course", "close_venue"];
  const [kind, setKind] = useState<SuggestionKind>(hasCourses ? "rename" : "add_course");
  const [courseId, setCourseId] = useState<string | null>(venue.courses[0]?.id ?? null);
  const [name, setName] = useState("");
  const [holes, setHoles] = useState<9 | 18>(9);
  const [par, setPar] = useState("36");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<GolfContribError | null>(null);

  useEffect(() => {
    let alive = true;
    listMyGolfSuggestions(venue.id)
      .then((rows) => alive && setPending(rows.filter((r) => r.status === "pending").length))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [venue.id]);

  const course = venue.courses.find((c) => c.id === courseId) ?? null;

  function build(): SuggestionInput | null {
    const parNum = Number(par);
    switch (kind) {
      case "add_course":
        return courseEntryError({ name, holes, par: parNum }, venue.courses)
          ? null
          : { kind, name, holes, par: parNum, note };
      case "rename":
        return course &&
          courseEntryError({ name, holes: course.holes, par: course.par }, []) === null &&
          name.trim() !== course.name
          ? { kind, courseId: course.id, name, note }
          : null;
      case "par":
        return course &&
          courseEntryError({ name: course.name, holes: course.holes, par: parNum }) === null &&
          parNum !== course.par
          ? { kind, courseId: course.id, par: parNum, note }
          : null;
      case "archive":
        return course ? { kind, courseId: course.id, note } : null;
      case "close_venue":
        return { kind, note };
    }
  }

  const payload = build();

  function changeKind(k: SuggestionKind) {
    setKind(k);
    setName("");
    setError(null);
    if (k === "par" && course) setPar(String(course.par));
    if (k === "add_course") {
      setHoles(9);
      setPar("36");
    }
  }

  async function submit() {
    if (!payload || saving) return;
    setSaving(true);
    setError(null);
    try {
      await suggestGolfCourseChange(venue.id, payload);
      onSent();
    } catch (e) {
      setError(e instanceof GolfContribFailed ? e.kind : "failed");
    } finally {
      setSaving(false);
    }
  }

  const courseText = (c: GolfVenue["courses"][number]) =>
    t("golfVenues.coursePar", { name: c.name, holes: c.holes, par: c.par });

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t("courseEdit.suggestTitle")}
        leading={{ kind: "back", label: t("courseEdit.back"), onPress: onBack }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4] }}
      >
        <VenueCard venue={venue} />
        {hasCourses ? (
          <Card accessibilityLabel={t("courseEdit.suggest.current")}>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t("courseEdit.suggest.current")}
            </Text>
            {venue.courses.map((c) => (
              <Text key={c.id} style={{ ...theme.text.body, color: theme.colors.ink }}>
                {courseText(c)}
                {c.verified === false ? (
                  <Text style={{ color: theme.colors.warning }}>
                    {" · "}
                    {t("golfVenues.unverified")}
                  </Text>
                ) : null}
              </Text>
            ))}
          </Card>
        ) : (
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t("courseEdit.memberNoCourses")}
          </Text>
        )}
        <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
          {t("courseEdit.suggest.intro")}
        </Text>
        {pending > 0 ? (
          <Banner tone="info" message={t("courseEdit.suggest.pending", { n: pending })} />
        ) : null}
        {error ? <Banner tone="danger" message={t(`courseEdit.errors.${error}`)} /> : null}

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
          {kinds.map((k) => (
            <Chip
              key={k}
              label={t(`courseEdit.suggest.kind.${k}`)}
              selected={kind === k}
              onPress={() => changeKind(k)}
            />
          ))}
        </View>

        {kind === "rename" || kind === "par" || kind === "archive" ? (
          <FormField label={t("courseEdit.suggest.course")}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
              {venue.courses.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  accessibilityLabel={`${t("courseEdit.suggest.course")} ${c.name}`}
                  selected={courseId === c.id}
                  onPress={() => {
                    setCourseId(c.id);
                    if (kind === "par") setPar(String(c.par));
                  }}
                />
              ))}
            </View>
          </FormField>
        ) : null}

        {kind === "add_course" || kind === "rename" ? (
          <FormField
            label={kind === "rename" ? t("courseEdit.suggest.newName") : t("courseEdit.colName")}
          >
            <TextInput
              value={name}
              onChangeText={setName}
              accessibilityLabel={
                kind === "rename" ? t("courseEdit.suggest.newName") : t("courseEdit.colName")
              }
              placeholder={kind === "rename" ? course?.name : t("courseEdit.namePlaceholder")}
              placeholderTextColor={theme.colors.inkMuted}
              maxLength={COURSE_NAME_MAX}
              style={input.base}
            />
          </FormField>
        ) : null}

        {kind === "add_course" ? (
          <FormField label={t("courseEdit.colHoles")}>
            <View style={{ flexDirection: "row", gap: theme.space[2] }}>
              {([9, 18] as const).map((h) => (
                <Chip
                  key={h}
                  label={t("golfVenues.holes", { n: h })}
                  selected={holes === h}
                  onPress={() => {
                    setHoles(h);
                    setPar(String(defaultPar(h)));
                  }}
                />
              ))}
            </View>
          </FormField>
        ) : null}

        {kind === "add_course" || kind === "par" ? (
          <FormField
            label={kind === "par" ? t("courseEdit.suggest.newPar") : t("courseEdit.colPar")}
          >
            <TextInput
              value={par}
              onChangeText={(v) => setPar(v.replace(/\D/g, ""))}
              accessibilityLabel={
                kind === "par" ? t("courseEdit.suggest.newPar") : t("courseEdit.colPar")
              }
              keyboardType="number-pad"
              maxLength={2}
              style={input.base}
            />
          </FormField>
        ) : null}

        {kind === "close_venue" ? (
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t("courseEdit.suggest.closeVenueHint")}
          </Text>
        ) : null}

        <FormField label={t("courseEdit.suggest.note")}>
          <TextInput
            value={note}
            onChangeText={setNote}
            accessibilityLabel={t("courseEdit.suggest.note")}
            maxLength={NOTE_MAX}
            multiline
            style={[input.base, { paddingVertical: theme.space[2] }]}
          />
        </FormField>
      </ScrollView>
      <BottomActionBar
        actions={[
          {
            label: t("courseEdit.suggest.submit"),
            onPress: () => void submit(),
            disabled: !payload || saving,
          },
        ]}
      />
    </View>
  );
}
