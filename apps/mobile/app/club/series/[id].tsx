import { useLocalSearchParams } from "expo-router";

import { YearPlanScreen } from "../../../src/features/events/screens/YearPlanScreen";

export default function ClubSeriesPlanRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <YearPlanScreen seriesId={String(id)} />;
}
