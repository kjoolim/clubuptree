import { useLocalSearchParams } from "expo-router";

import { InviteBylawsScreen } from "../../../src/features/invites/screens/InviteBylawsScreen";

export default function InviteBylawsRoute() {
  const { code, name } = useLocalSearchParams<{ code: string; name?: string }>();
  const value = typeof code === "string" ? code : "";
  const displayName = typeof name === "string" ? name : "";
  return <InviteBylawsScreen code={value} displayName={displayName} />;
}
