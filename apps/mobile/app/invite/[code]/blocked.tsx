import { useLocalSearchParams } from 'expo-router';

import { parseInviteBlockReason } from '../../../src/features/invites/errors';
import { InviteBlockedScreen } from '../../../src/features/invites/screens/InviteBlockedScreen';

/** SCR-011 — `/invite/[code]/blocked` (T-013) */
export default function InviteBlockedRoute() {
  const { code, reason } = useLocalSearchParams<{ code: string; reason?: string }>();
  const value = typeof code === 'string' ? code : Array.isArray(code) ? code[0] : '';
  return <InviteBlockedScreen code={value} reason={parseInviteBlockReason(reason)} />;
}
