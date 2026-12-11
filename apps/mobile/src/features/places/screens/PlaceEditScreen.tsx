import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, TextInput, View } from "react-native";

import { Banner } from "../../../ui/Banner";
import { BottomActionBar } from "../../../ui/BottomActionBar";
import { BottomSheet } from "../../../ui/BottomSheet";
import { Button } from "../../../ui/Button";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { fontFamily } from "../../../ui/tokens";
import { useClubStore } from "../../club/clubStore";
import { GolfVenueSheet } from "../../golfVenues/components/GolfVenueSheet";
import { kakaoMapUrl } from "../../golfVenues/venueView";
import {
  archivePlace,
  countFuturePlaceEvents,
  listPlaces,
  setDefaultPlace,
  upsertPlace,
  type Place,
  type PlaceInput,
} from "../api";
import {
  buildPlaceInput,
  emptyPlaceForm,
  placeFormFrom,
  withVenue,
  type PlaceForm,
} from "../placeForm";
import { defaultPlace } from "../placeView";

type Ask =
  | { kind: "apply"; n: number; input: PlaceInput }
  | { kind: "default"; n: number }
  | { kind: "archive" };

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[1] }}>
      <Text style={{ ...theme.text.label, color: theme.colors.ink }}>{label}</Text>
      {children}
      {hint ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{hint}</Text>
      ) : null}
    </View>
  );
}

/** SCR-438 장소 추가·수정 (FR-A30, T-020b). 목업 Places의 [+ 장소 추가]·줄 누름 다음 화면 */
export function PlaceEditScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const club = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId));
  const clubId = club?.id ?? null;
  const isGolf = club?.sport === "golf";
  const [form, setForm] = useState<PlaceForm>(emptyPlaceForm);
  const [place, setPlace] = useState<Place | null>(null);
  const [currentDefault, setCurrentDefault] = useState<Place | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [invalid, setInvalid] = useState<"name" | "mapUrl" | "courses" | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [venueSheet, setVenueSheet] = useState(false);

  useEffect(() => {
    if (!clubId) return;
    let alive = true;
    listPlaces(clubId)
      .then((list) => {
        if (!alive) return;
        setCurrentDefault(defaultPlace(list));
        const found = id ? list.find((p) => p.id === id) : undefined;
        if (found) {
          setPlace(found);
          setForm(placeFormFrom(found));
        } else if (id) {
          setError(true);
        }
      })
      .catch(() => alive && setError(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [clubId, id]);

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace("/club/places");
  }

  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    setError(false);
    try {
      await task();
      setAsk(null);
      back();
    } catch {
      setAsk(null);
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function onSave() {
    if (!clubId) return;
    const built = buildPlaceInput(form, { clubId, id: place?.id, golf: isGolf });
    if (!built.ok) {
      setInvalid(built.error);
      return;
    }
    setInvalid(null);
    const changed =
      place && (place.name !== built.input.name || place.map_url !== built.input.map_url);
    if (place && changed) {
      try {
        const n = await countFuturePlaceEvents(clubId, place.id, new Date());
        if (n > 0) {
          setAsk({ kind: "apply", n, input: built.input });
          return;
        }
      } catch {
        setError(true);
        return;
      }
    }
    await run(() => upsertPlace(built.input));
  }

  async function onMakeDefault() {
    if (!clubId || !place) return;
    try {
      const n = currentDefault
        ? await countFuturePlaceEvents(clubId, currentDefault.id, new Date())
        : 0;
      if (n > 0) {
        setAsk({ kind: "default", n });
        return;
      }
    } catch {
      setError(true);
      return;
    }
    await run(() => setDefaultPlace(place.id));
  }

  async function decide(a: Exclude<Ask, { kind: "archive" }>, applyToFuture: boolean) {
    if (a.kind === "apply") await run(() => upsertPlace(a.input, applyToFuture));
    else if (place) await run(() => setDefaultPlace(place.id, applyToFuture));
  }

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
  const invalidStyle = { borderColor: theme.colors.danger } as const;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={id ? t("places.editTitle") : t("places.add")}
        leading={{ kind: "back", label: t("places.back"), onPress: back }}
      />
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4] }}>
        {error ? <Banner tone="danger" message={t("places.error")} /> : null}
        {loading ? (
          <Skeleton height={theme.size.touchMin * 4} />
        ) : (
          <>
            <Field label={t("places.form.name")}>
              <TextInput
                value={form.name}
                onChangeText={(v) => setForm((f) => ({ ...f, name: v }))}
                accessibilityLabel={t("places.form.name")}
                placeholder={t("places.form.namePlaceholder")}
                placeholderTextColor={theme.colors.lineStrong}
                maxLength={60}
                style={[inputStyle, invalid === "name" ? invalidStyle : null]}
              />
            </Field>
            <Field
              label={t("places.form.mapUrl")}
              hint={
                invalid === "mapUrl" ? t("places.form.mapUrlError") : t("places.form.mapUrlHint")
              }
            >
              <TextInput
                value={form.mapUrl}
                onChangeText={(v) => setForm((f) => ({ ...f, mapUrl: v }))}
                accessibilityLabel={t("places.form.mapUrl")}
                autoCapitalize="none"
                keyboardType="url"
                style={[inputStyle, invalid === "mapUrl" ? invalidStyle : null]}
              />
            </Field>
            <Field label={t("places.form.note")} hint={t("places.form.noteHint")}>
              <TextInput
                value={form.note}
                onChangeText={(v) => setForm((f) => ({ ...f, note: v }))}
                accessibilityLabel={t("places.form.note")}
                maxLength={200}
                style={inputStyle}
              />
            </Field>
            {isGolf ? (
              <Field label={t("golfVenues.linked")} hint={t("places.form.venueHint")}>
                {form.venue ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
                    <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink, flex: 1 }}>
                      {form.venue.name}
                    </Text>
                    <Button
                      label={t("golfVenues.unlink")}
                      variant="danger-text"
                      onPress={() => setForm((f) => ({ ...f, venue: null }))}
                    />
                  </View>
                ) : null}
                <Button
                  label={t("golfVenues.open")}
                  variant="soft"
                  onPress={() => setVenueSheet(true)}
                />
              </Field>
            ) : null}
            {isGolf ? (
              <Field
                label={t("places.form.courses")}
                hint={
                  invalid === "courses"
                    ? t("places.form.coursesError")
                    : t("places.form.coursesHint")
                }
              >
                <View style={{ flexDirection: "row", gap: theme.space[2] }}>
                  {([0, 1] as const).map((i) => (
                    <TextInput
                      key={i}
                      value={form.courses[i]}
                      onChangeText={(v) =>
                        setForm((f) => {
                          const courses: [string, string] = [...f.courses];
                          courses[i] = v;
                          return { ...f, courses };
                        })
                      }
                      accessibilityLabel={t(`places.form.course${i + 1}`)}
                      placeholder={i === 0 ? "OUT" : "IN"}
                      placeholderTextColor={theme.colors.lineStrong}
                      maxLength={20}
                      style={[inputStyle, { flex: 1 }, invalid === "courses" ? invalidStyle : null]}
                    />
                  ))}
                </View>
              </Field>
            ) : null}
            {place && !place.is_default ? (
              <Button
                label={t("places.makeDefault")}
                variant="secondary"
                disabled={busy}
                onPress={() => void onMakeDefault()}
              />
            ) : null}
            {place ? (
              <Button
                label={t("places.archive")}
                variant="danger-text"
                disabled={busy}
                onPress={() => setAsk({ kind: "archive" })}
              />
            ) : null}
          </>
        )}
      </ScrollView>
      <BottomActionBar
        actions={[
          {
            label: busy ? t("places.saving") : t("places.save"),
            onPress: () => void onSave(),
            disabled: busy || loading || !clubId,
          },
        ]}
      />
      {isGolf ? (
        <GolfVenueSheet
          visible={venueSheet}
          clubId={clubId}
          onClose={() => setVenueSheet(false)}
          onPick={(pick) => {
            setForm((f) =>
              withVenue(
                f,
                {
                  id: pick.venue.id,
                  name: pick.venue.name,
                  mapUrl: pick.venue.map_url ?? kakaoMapUrl(pick.venue.name),
                },
                {
                  picked: pick.back && pick.front ? [pick.front.name, pick.back.name] : [],
                  all: pick.venue.courses.map((c) => c.name),
                },
              ),
            );
            setVenueSheet(false);
          }}
        />
      ) : null}
      <BottomSheet
        visible={ask !== null}
        title={
          ask?.kind === "archive"
            ? t("places.archiveAsk")
            : t("places.applyAsk", { n: ask && "n" in ask ? ask.n : 0 })
        }
        closeLabel={t("places.cancel")}
        onClose={() => setAsk(null)}
      >
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {ask?.kind === "archive" ? t("places.archiveHint") : t("places.applyHint")}
        </Text>
        {ask?.kind === "archive" && place ? (
          <Button
            label={t("places.archive")}
            disabled={busy}
            onPress={() => void run(() => archivePlace(place.id))}
          />
        ) : null}
        {ask && ask.kind !== "archive" ? (
          <>
            <Button
              label={t("places.applyYes", { n: ask.n })}
              disabled={busy}
              onPress={() => void decide(ask, true)}
            />
            <Button
              label={t("places.applyNo")}
              variant="secondary"
              disabled={busy}
              onPress={() => void decide(ask, false)}
            />
          </>
        ) : null}
      </BottomSheet>
    </View>
  );
}
