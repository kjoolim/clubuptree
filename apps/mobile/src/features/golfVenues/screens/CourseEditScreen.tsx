import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { EmptyState } from "../../../ui/EmptyState";
import { ScreenHeader } from "../../../ui/ScreenHeader";
import { Skeleton } from "../../../ui/Skeleton";
import { useTheme } from "../../../ui/theme";
import { useClubStore } from "../../club/clubStore";
import { getGolfVenue, type GolfVenue } from "../api";
import { CourseRegisterView } from "../components/CourseRegisterView";
import { CourseSuggestView } from "../components/CourseSuggestView";

type State = { status: "loading" } | { status: "error" } | { status: "ready"; venue: GolfVenue };

/**
 * SCR-438b `/golf/venues/[id]/courses` (FR-B29). 코스가 없고 운영진이면 등록(목업 CourseEdit),
 * 그 밖에는 수정 제안. 골프장 고르기 시트 안에서도 같은 화면을 쓴다.
 */
export function CourseEditScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const canRegister = useClubStore((s) => s.clubs.some((c) => c.role !== "member"));
  const [state, setState] = useState<State>({ status: "loading" });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let alive = true;
    setState({ status: "loading" });
    getGolfVenue(String(id))
      .then((venue) => alive && setState(venue ? { status: "ready", venue } : { status: "error" }))
      .catch(() => alive && setState({ status: "error" }));
    return () => {
      alive = false;
    };
  }, [id, retry]);

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  if (state.status !== "ready") {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        <ScreenHeader
          title={t("courseEdit.registerTitle")}
          leading={{ kind: "back", label: t("courseEdit.back"), onPress: back }}
        />
        {state.status === "loading" ? (
          <View style={{ padding: theme.space[4], gap: theme.space[3] }}>
            <Skeleton height={theme.size.buttonLg} accessibilityLabel={t("golfVenues.loading")} />
            <Skeleton height={theme.size.buttonLg} accessibilityLabel={t("golfVenues.loading")} />
          </View>
        ) : (
          <EmptyState
            message={t("golfVenues.error")}
            actionLabel={t("golfVenues.retry")}
            onAction={() => setRetry((n) => n + 1)}
          />
        )}
      </View>
    );
  }

  const { venue } = state;
  if (venue.courses.length === 0 && venue.kind === "field" && canRegister) {
    return (
      <CourseRegisterView
        venue={venue}
        submitLabel={t("courseEdit.submit")}
        onBack={back}
        onDone={back}
      />
    );
  }
  return <CourseSuggestView venue={venue} onBack={back} onSent={back} />;
}
