import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Card } from "../../../ui/Card";
import { LineIcon } from "../../../ui/LineIcon";
import { ProgressBar } from "../../../ui/ProgressBar";
import { useTheme } from "../../../ui/theme";
import {
  dismissSetupCard,
  getClubSetupStatus,
  isSetupCardDismissed,
  type ClubSetupStatus,
  type SetupStep,
} from "../setupApi";

type Props = {
  clubId: string;
  clubName: string;
  userId: string;
  sport: "golf" | "jokgu" | "badminton";
};

const STEPS: SetupStep[] = ["club", "place", "event", "members"];

/** SCR-101a 새 클럽 시작 카드 (운영진만, 홈 맨 위) — 목업 HomeNewClub, FR-A01·A30 */
export function SetupCard({ clubId, clubName, userId, sport }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [status, setStatus] = useState<ClubSetupStatus | null>(null);
  const [dismissed, setDismissed] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      setStatus(null);
      void Promise.all([getClubSetupStatus(clubId), isSetupCardDismissed(clubId, userId)])
        .then(([next, hidden]) => {
          if (!alive) return;
          setStatus(next);
          setDismissed(hidden);
        })
        .catch(() => undefined);
      return () => {
        alive = false;
      };
    }, [clubId, userId]),
  );

  if (!status || dismissed) return null;
  const done = STEPS.filter((step) => status.steps[step]).length;
  if (done === STEPS.length) return null;

  const roster = status.operationMode === "roster";
  const hrefs: Record<SetupStep, Href | null> = {
    club: null,
    place: "/club/places" as Href,
    event: "/event/new" as Href,
    members: roster
      ? ("/club/roster" as Href)
      : (`/club/invites?clubId=${clubId}&clubName=${encodeURIComponent(clubName)}&memberCount=${status.memberCount}` as Href),
  };

  function stepHint(step: SetupStep): string {
    if (step === "event") {
      return t(sport === "golf" ? "home.setup.steps.event.hintGolf" : "home.setup.steps.event.hintJokgu");
    }
    if (step === "members" && roster) return t("home.setup.steps.members.hintRoster");
    return t(`home.setup.steps.${step}.hint`);
  }

  function close() {
    setDismissed(true);
    void dismissSetupCard(clubId, userId).catch(() => undefined);
  }

  return (
    <Card emphasized>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: theme.space[2] }}>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={{ ...theme.text.title, color: theme.colors.ink }}>
            {t("home.setup.title")}
          </Text>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t("home.setup.progress", { done, total: STEPS.length })}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("home.setup.close")}
          onPress={close}
          style={{
            minHeight: theme.size.touchMin,
            minWidth: theme.size.touchMin,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ ...theme.text.label, color: theme.colors.inkMuted }}>
            {t("home.setup.close")}
          </Text>
        </Pressable>
      </View>
      <View style={{ marginTop: theme.space[3] }}>
        <ProgressBar
          value={done / STEPS.length}
          accessibilityLabel={t("home.setup.progressLabel", { done, total: STEPS.length })}
        />
      </View>
      <View style={{ marginTop: theme.space[1] }}>
        {STEPS.map((step, i) => {
          const checked = status.steps[step];
          const href = checked ? null : hrefs[step];
          const title = t(`home.setup.steps.${step}.title`);
          const hint = stepHint(step);
          return (
            <Pressable
              key={step}
              accessibilityRole={href ? "button" : "text"}
              accessibilityLabel={checked ? t("home.setup.doneLabel", { step: title }) : title}
              accessibilityHint={href && hint ? hint : undefined}
              disabled={!href}
              onPress={href ? () => router.push(href) : undefined}
              style={{
                minHeight: theme.size.touchMin,
                flexDirection: "row",
                alignItems: "center",
                gap: theme.space[3],
                paddingVertical: theme.space[3],
                borderTopWidth: i === 0 ? 0 : 1,
                borderTopColor: theme.colors.line,
              }}
            >
              <View
                style={{
                  width: theme.space[6],
                  height: theme.space[6],
                  borderRadius: theme.radius.pill,
                  borderWidth: 2,
                  borderColor: checked ? theme.colors.brand : theme.colors.lineStrong,
                  backgroundColor: checked ? theme.colors.brand : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {checked ? (
                  <LineIcon name="check" size={theme.space[4]} color={theme.colors.onBrand} />
                ) : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={
                    checked
                      ? {
                          ...theme.text.body,
                          color: theme.colors.inkMuted,
                          textDecorationLine: "line-through",
                        }
                      : { ...theme.text.bodyStrong, color: theme.colors.ink }
                  }
                >
                  {title}
                </Text>
                {checked || !hint ? null : (
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{hint}</Text>
                )}
              </View>
              {href ? (
                <Text style={{ ...theme.text.label, color: theme.colors.brandText }}>›</Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}
