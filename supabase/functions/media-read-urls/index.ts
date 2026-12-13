// T-071 Edge: media-read-urls (05 §3.3)
import { createStorageProviderFromEnv } from '../_shared/providers/storage.ts';
import {
  adminClient,
  fetchAlbumsByIds,
  fetchMediaByIds,
  getCallerFromAuth,
  rpcIsClubAdmin,
  rpcIsClubMember,
} from '../_shared/media/supabaseAdapters.ts';
import { createHandler } from './handler.ts';

const admin = adminClient();
const authRef = { current: null as string | null };

const handler = createHandler({
  getCaller: async (authorization) => {
    authRef.current = authorization;
    return getCallerFromAuth(authorization);
  },
  isClubMember: (_userId, clubId) => rpcIsClubMember(authRef.current, clubId),
  isClubAdmin: (_userId, clubId) => rpcIsClubAdmin(authRef.current, clubId),
  getMediaByIds: (ids) => fetchMediaByIds(admin, ids),
  getAlbumsByIds: (ids) => fetchAlbumsByIds(admin, ids),
  storage: createStorageProviderFromEnv(),
  nowMs: () => Date.now(),
});

Deno.serve(handler);
