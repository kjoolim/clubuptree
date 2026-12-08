import { useLocalSearchParams } from 'expo-router';

import { InviteLandingScreen } from '../../../src/features/invites/screens/InviteLandingScreen';

export default function InviteCodeRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const value = typeof code === 'string' ? code : Array.isArray(code) ? code[0] : '';
  if (!value) return null;
  return <InviteLandingScreen code={value} />;
}
