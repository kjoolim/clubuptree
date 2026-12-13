import { useLocalSearchParams } from 'expo-router';

import { DisplayScreen } from '../../src/features/session/screens/DisplayScreen';

/** SCR-613 큰 화면 — /display/[token] (FR-I11) */
export default function DisplayRoute() {
  const { token } = useLocalSearchParams<{ token: string }>();
  if (!token || Array.isArray(token)) return null;
  return <DisplayScreen token={token} />;
}
