// T-071 Edge: media-read-urls (05 §3.3)
import { createStorageProviderFromEnv } from '../_shared/providers/storage.ts';
import {
  adminClient,
  fetchAlbumsByIds,
  fetchMediaByIds,
  getCallerFromAuth,
  isClubAdminByUserId,
  isClubMemberByUserId,
} from '../_shared/media/supabaseAdapters.ts';
import { createHandler } from './handler.ts';

const admin = adminClient();

const handler = createHandler({
  getCaller: getCallerFromAuth,
  isClubMember: (userId, clubId) => isClubMemberByUserId(admin, userId, clubId),
  isClubAdmin: (userId, clubId) => isClubAdminByUserId(admin, userId, clubId),
  getMediaByIds: (ids) => fetchMediaByIds(admin, ids),
  getAlbumsByIds: (ids) => fetchAlbumsByIds(admin, ids),
  storage: createStorageProviderFromEnv(),
  nowMs: () => Date.now(),
});

Deno.serve(handler);
