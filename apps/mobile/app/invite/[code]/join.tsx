import { useLocalSearchParams } from "expo-router";

import { InviteJoinScreen } from "../../../src/features/invites/screens/InviteJoinScreen";

export default function InviteJoinRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const value = typeof code === "string" ? code : "";
  return <InviteJoinScreen code={value} />;
}
