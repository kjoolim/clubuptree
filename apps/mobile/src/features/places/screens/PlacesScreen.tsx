import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";

import { Badge } from "../../../ui/Badge";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { EmptyState } from "../../../ui/EmptyState";
import { LineIcon } from "../../../ui/LineIcon";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { countFuturePlaceEvents, listPlaces, type Place } from "../api";
import { activePlaces, defaultPlace, placeSubtitle } from "../placeView";

export const MAX_PLACES = 20;

/** SCR-438 장소 관리 — 목업 Places (FR-A30, T-020b) */
export function PlacesScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const club = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId));
  const clubId = club?.id ?? null;
  const isAdmin = club?.role === "owner" || club?.role === "admin";
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [futureCount, setFutureCount] = useState(0);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    if (!clubId) return;
    setError(false);
    try {
      const list = await listPlaces(clubId);
      setPlaces(list);
      const def = defaultPlace(list);
      setFutureCount(def ? await countFuturePlaceEvents(clubId, def.id, new Date()) : 0);
    } catch {
      setError(true);
    }
  }, [clubId]);

  // 편집 화면에서 back으로 돌아오면 스택에 남아 있던 이 화면이 다시 보이므로 포커스마다 다시 읽는다.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const active = places ? activePlaces(places) : [];
  const archivedCount = places ? places.length - active.length : 0;
  const full = active.length >= MAX_PLACES;
  const section = { ...theme.text.label, color: theme.colors.inkMuted } as const;
  const openEditor = (id?: string) =>
    router.push((id ? `/club/place-edit?id=${id}` : "/club/place-edit") as Href);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t("places.title")}
        leading={{
          kind: "back",
          label: t("places.back"),
          onPress: () => (router.canGoBack() ? router.back() : router.replace("/club/settings")),
        }}
      />
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}>
        {error ? (
          <>
            <Banner tone="danger" message={t("places.error")} />
            <Button label={t("places.retry")} variant="secondary" onPress={() => void load()} />
          </>
        ) : null}
        {!places && !error ? <Skeleton height={theme.size.touchMin * 4} /> : null}
        {places && active.length === 0 ? (
          <EmptyState
            message={t("places.empty")}
            actionLabel={t("places.add")}
            onAction={() => openEditor()}
          />
        ) : null}
        {active.length > 0 ? (
          <>
            <Text accessibilityRole="header" style={section}>
              {t("places.frequent")}
            </Text>
            <View
              style={{
                backgroundColor: theme.colors.surface,
                borderRadius: theme.radius.md,
                paddingHorizontal: theme.space[4],
              }}
            >
              {active.map((p, i) => (
                <PlaceRow
                  key={p.id}
                  place={p}
                  first={i === 0}
                  subtitle={placeSubtitle(p, (k, o) => t(k, o ?? {}))}
                  onPress={isAdmin ? () => openEditor(p.id) : undefined}
                />
              ))}
            </View>
            {isAdmin ? (
              <>
                <Button
                  size="lg"
                  variant="soft"
                  label={t("places.addPlus")}
                  accessibilityLabel={t("places.add")}
                  disabled={full}
                  onPress={() => openEditor()}
                />
                {full ? (
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                    {t("places.full", { n: MAX_PLACES })}
                  </Text>
                ) : null}
              </>
            ) : null}
            <Text accessibilityRole="header" style={{ ...section, marginTop: theme.space[3] }}>
              {t("places.defaultTitle")}
            </Text>
            <View
              style={{
                backgroundColor: theme.colors.surface,
                borderRadius: theme.radius.md,
                padding: theme.space[4],
                gap: theme.space[1],
              }}
            >
              <Text style={{ ...theme.text.body, color: theme.colors.ink }}>
                {t("places.defaultNew")}
              </Text>
              <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
                {futureCount > 0
                  ? t("places.defaultFuture", { n: futureCount })
                  : t("places.defaultNoFuture")}
              </Text>
            </View>
          </>
        ) : null}
        {archivedCount > 0 ? (
          <>
            <Text accessibilityRole="header" style={{ ...section, marginTop: theme.space[3] }}>
              {t("places.archivedTitle", { n: archivedCount })}
            </Text>
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {t("places.archivedHint")}
            </Text>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function PlaceRow({
  place,
  first,
  subtitle,
  onPress,
}: {
  place: Place;
  first: boolean;
  subtitle: string;
  onPress?: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const label = [place.name, place.is_default ? t("places.defaultBadge") : null, subtitle]
    .filter(Boolean)
    .join(", ");
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={!onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: theme.space[3],
        minHeight: theme.size.touchMin + theme.space[6],
        borderTopWidth: first ? 0 : 1,
        borderTopColor: theme.colors.line,
      }}
    >
      <View
        style={{
          width: theme.size.touchMin - theme.space[2],
          height: theme.size.touchMin - theme.space[2],
          borderRadius: theme.radius.md,
          backgroundColor: theme.colors.brandSoft,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <LineIcon name={place.is_default ? "home" : "pin"} color={theme.colors.brandText} />
      </View>
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
          <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>{place.name}</Text>
          {place.is_default ? (
            <Badge label={t("places.defaultBadge")} variant="brand-soft" />
          ) : null}
        </View>
        {subtitle ? (
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{subtitle}</Text>
        ) : null}
      </View>
      {onPress ? <LineIcon name="chevronRight" color={theme.colors.inkMuted} /> : null}
    </Pressable>
  );
}
