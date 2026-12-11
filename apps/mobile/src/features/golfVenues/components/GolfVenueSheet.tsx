import {
  canPickBack,
  defaultCoursePick,
  pickBack,
  pickFront,
  type CoursePick,
} from "@clubuptree/core";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { Button } from "../../../ui/Button";
import { Chip } from "../../../ui/Chip";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { searchGolfVenues, type GolfVenue, type GolfVenueCourse, type GolfVenueKind } from "../api";
import { highlightParts, makePick, venueRegion, type GolfVenuePick } from "../venueView";

const SEARCH_DELAY_MS = 250;

type Props = {
  visible: boolean;
  clubId: string | null;
  /** 처음 필터(라운드 입력의 스크린/필드) */
  initialKind?: GolfVenueKind;
  onClose: () => void;
  onPick: (pick: GolfVenuePick) => void;
};

type Filter = { kind: GolfVenueKind; mine: boolean };

/** SCR-438a 골프장 고르기 — 목업 CourseSearch. 장소 관리·일정 만들기·라운드 입력 공통 (FR-B28 ②③) */
export function GolfVenueSheet({ visible, clubId, initialKind = "field", onClose, onPick }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>({ kind: initialKind, mine: false });
  const [results, setResults] = useState<GolfVenue[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<GolfVenue | null>(null);
  const [pick, setPick] = useState<CoursePick>({ front: null, back: null });

  useEffect(() => {
    if (visible) setFilter((f) => ({ ...f, kind: initialKind }));
  }, [visible, initialKind]);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setLoading(true);
    setError(false);
    const timer = setTimeout(() => {
      searchGolfVenues({ q, kind: filter.kind, clubId, mineOnly: filter.mine && !!clubId })
        .then((rows) => alive && setResults(rows))
        .catch(() => alive && setError(true))
        .finally(() => alive && setLoading(false));
    }, SEARCH_DELAY_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [visible, q, filter, clubId, retry]);

  const current = useMemo(() => (selected ? makePick(selected, pick) : null), [selected, pick]);
  const needsCourses = !!selected && selected.courses.length > 0;
  const ready = !!current && (!needsCourses || current.combo !== null);

  function choose(venue: GolfVenue) {
    if (selected?.id === venue.id) return;
    setSelected(venue);
    setPick(defaultCoursePick(venue.courses));
  }

  function confirm() {
    if (!current || !ready) return;
    onPick(current);
  }

  const inputBox = {
    minHeight: theme.size.touchMin,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space[2],
    paddingLeft: theme.space[4],
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: theme.colors.brand,
    backgroundColor: theme.colors.surface,
  } as const;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        <ScreenHeader
          title={t("golfVenues.title")}
          leading={{ kind: "close", label: t("golfVenues.close"), onPress: onClose }}
        />
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}
        >
          <View style={inputBox}>
            <Text
              importantForAccessibility="no"
              style={{ ...theme.text.body, color: theme.colors.inkMuted }}
            >
              ⌕
            </Text>
            <TextInput
              value={q}
              onChangeText={setQ}
              accessibilityLabel={t("golfVenues.search")}
              placeholder={t("golfVenues.searchPlaceholder")}
              placeholderTextColor={theme.colors.inkMuted}
              autoFocus
              style={{
                ...theme.text.body,
                flex: 1,
                minWidth: 0,
                color: theme.colors.ink,
                minHeight: theme.size.touchMin,
              }}
            />
            {q ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("golfVenues.clear")}
                onPress={() => setQ("")}
                style={{
                  minWidth: theme.size.touchMin,
                  minHeight: theme.size.touchMin,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>✕</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
            {(["field", "screen"] as const).map((k) => (
              <Chip
                key={k}
                label={t(`golfVenues.kind.${k}`)}
                selected={filter.kind === k}
                onPress={() => setFilter((f) => ({ ...f, kind: k }))}
              />
            ))}
            {clubId ? (
              <Chip
                label={t("golfVenues.mine")}
                selected={filter.mine}
                onPress={() => setFilter((f) => ({ ...f, mine: !f.mine }))}
              />
            ) : null}
          </View>

          <Text
            style={{
              ...theme.text.caption,
              fontFamily: theme.text.label.fontFamily,
              color: theme.colors.inkMuted,
            }}
          >
            {clubId ? t("golfVenues.resultsNear") : t("golfVenues.results")}
          </Text>

          {error ? (
            <View style={{ gap: theme.space[2] }}>
              <Banner tone="danger" message={t("golfVenues.error")} />
              <Button
                label={t("golfVenues.retry")}
                variant="secondary"
                onPress={() => setRetry((n) => n + 1)}
              />
            </View>
          ) : loading && results.length === 0 ? (
            <View style={{ gap: theme.space[2] }}>
              <Skeleton height={theme.size.buttonLg} accessibilityLabel={t("golfVenues.loading")} />
              <Skeleton height={theme.size.buttonLg} accessibilityLabel={t("golfVenues.loading")} />
            </View>
          ) : results.length === 0 ? (
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {filter.mine ? t("golfVenues.emptyMine") : t("golfVenues.empty")}
            </Text>
          ) : (
            <View>
              {results.map((v) =>
                selected?.id === v.id ? (
                  <SelectedVenue key={v.id} venue={v} q={q} pick={pick} onPick={setPick} />
                ) : (
                  <VenueRow key={v.id} venue={v} q={q} onPress={() => choose(v)} />
                ),
              )}
            </View>
          )}
        </ScrollView>
        <BottomActionBar
          actions={[
            {
              label: current
                ? t("golfVenues.choose", { label: current.combo?.label ?? current.venue.name })
                : t("golfVenues.chooseNone"),
              onPress: confirm,
              disabled: !ready,
            },
          ]}
        />
      </View>
    </Modal>
  );
}

function useVenueMeta() {
  const { t } = useTranslation();
  return (v: GolfVenue) =>
    [
      venueRegion(v),
      v.holes_total ? t("golfVenues.holes", { n: v.holes_total }) : null,
      v.ownership,
    ]
      .filter(Boolean)
      .join(" · ");
}

function VenueName({ name, q }: { name: string; q: string }) {
  const theme = useTheme();
  return (
    <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
      {highlightParts(name, q).map((p, i) =>
        p.hit ? (
          <Text key={i} style={{ backgroundColor: theme.colors.warningSoft }}>
            {p.text}
          </Text>
        ) : (
          <Text key={i}>{p.text}</Text>
        ),
      )}
    </Text>
  );
}

function VenueIcon() {
  const theme = useTheme();
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={{
        width: theme.size.avatarMd,
        height: theme.size.avatarMd,
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.brandSoft,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>⛳︎</Text>
    </View>
  );
}

function VenueRow({ venue, q, onPress }: { venue: GolfVenue; q: string; onPress: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const meta = useVenueMeta()(venue);
  const noCourses = venue.courses.length === 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[venue.name, meta, noCourses ? t("golfVenues.noCourses") : null]
        .filter(Boolean)
        .join(", ")}
      accessibilityState={{ selected: false }}
      onPress={onPress}
      style={{
        minHeight: theme.size.touchMin,
        flexDirection: "row",
        alignItems: "center",
        gap: theme.space[3],
        paddingVertical: theme.space[3],
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.line,
      }}
    >
      <VenueIcon />
      <View style={{ flex: 1 }}>
        <VenueName name={venue.name} q={q} />
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {meta}
          {noCourses ? (
            <Text style={{ color: theme.colors.warning }}>
              {meta ? " · " : ""}
              {t("golfVenues.noCourses")}
            </Text>
          ) : null}
        </Text>
      </View>
    </Pressable>
  );
}

function SelectedVenue({
  venue,
  q,
  pick,
  onPick,
}: {
  venue: GolfVenue;
  q: string;
  pick: CoursePick;
  onPick: (p: CoursePick) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const meta = useVenueMeta()(venue);
  const single = venue.courses.length === 1 && venue.courses[0]?.holes === 18;
  const nine = venue.courses.filter((c) => c.holes === 9);
  const combo = makePick(venue, pick).combo;

  const sum = (c: GolfVenueCourse) =>
    t("golfVenues.coursePar", { name: c.name, holes: c.holes, par: c.par });

  return (
    <View
      style={{
        padding: theme.space[4],
        marginVertical: theme.space[1],
        gap: theme.space[3],
        borderRadius: theme.radius.lg,
        borderWidth: 2,
        borderColor: theme.colors.brand,
        backgroundColor: theme.colors.surface,
      }}
    >
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={[venue.name, meta].filter(Boolean).join(", ")}
        accessibilityState={{ selected: true }}
        style={{ flexDirection: "row", alignItems: "center", gap: theme.space[3] }}
      >
        <VenueIcon />
        <View style={{ flex: 1 }}>
          <VenueName name={venue.name} q={q} />
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{meta}</Text>
        </View>
        <Text style={{ ...theme.text.heading, color: theme.colors.brandText }}>✓</Text>
      </View>
      <View style={{ height: 1, backgroundColor: theme.colors.line }} />
      {venue.courses.length === 0 ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.warning }}>
          {t("golfVenues.noCoursesHint")}
        </Text>
      ) : single ? (
        <CourseRow
          label={t("golfVenues.course")}
          courses={venue.courses}
          selectedId={pick.front?.id ?? null}
          onPress={(c) => onPick(pickFront(pick, c))}
        />
      ) : (
        <>
          <CourseRow
            label={t("golfVenues.front")}
            courses={venue.courses}
            selectedId={pick.front?.id ?? null}
            onPress={(c) => onPick(pickFront(pick, c))}
          />
          {canPickBack(pick.front) && nine.length > 0 ? (
            <CourseRow
              label={t("golfVenues.back")}
              courses={nine}
              selectedId={pick.back?.id ?? null}
              onPress={(c) => onPick(pickBack(pick, c))}
            />
          ) : null}
        </>
      )}
      {combo && pick.front ? (
        <Text
          accessibilityLiveRegion="polite"
          style={{ ...theme.text.caption, color: theme.colors.inkMuted }}
        >
          {[pick.front, pick.back]
            .filter((c): c is GolfVenueCourse => !!c)
            .map(sum)
            .join(" + ")}
          {" = "}
          <Text style={{ fontFamily: theme.text.label.fontFamily, color: theme.colors.ink }}>
            {t("golfVenues.total", { holes: combo.holes, par: combo.par })}
          </Text>
        </Text>
      ) : null}
    </View>
  );
}

function CourseRow({
  label,
  courses,
  selectedId,
  onPress,
}: {
  label: string;
  courses: GolfVenueCourse[];
  selectedId: string | null;
  onPress: (c: GolfVenueCourse) => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: theme.space[2] }}>
      <Text
        style={{
          ...theme.text.caption,
          color: theme.colors.inkMuted,
          width: theme.size.avatarMd,
          paddingTop: theme.space[3],
        }}
      >
        {label}
      </Text>
      <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", gap: theme.space[2] }}>
        {courses.map((c) => (
          <Chip
            key={c.id}
            label={c.name}
            accessibilityLabel={`${label} ${c.name}`}
            selected={selectedId === c.id}
            onPress={() => onPress(c)}
          />
        ))}
      </View>
    </View>
  );
}
