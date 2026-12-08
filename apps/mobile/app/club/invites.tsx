import { useLocalSearchParams } from 'expo-router';

import { InviteLinksScreen } from '../../src/features/invites/screens/InviteLinksScreen';

export default function ClubInvitesRoute() {
  const params = useLocalSearchParams<{ clubId?: string; clubName?: string; memberCount?: string }>();
  const clubId = typeof params.clubId === 'string' ? params.clubId : '';
  const clubName = typeof params.clubName === 'string' ? params.clubName : 'Club';
  const memberCount = Number(params.memberCount ?? '0') || 0;

  if (!clubId) return null;
  return <InviteLinksScreen clubId={clubId} clubName={clubName} memberCount={memberCount} />;
}
