import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

import { gateBrowserPost } from '../_shared/cors.ts';
import {
  buildDisplayNames,
  fetchClubDisplayNames,
  fetchClubDisplayPlaceholders,
} from './names.ts';

Deno.test('session-display: OPTIONS는 CORS 204, GET은 405', async () => {
  const get = gateBrowserPost(new Request('http://localhost/session-display'));
  assert(get);
  assertEquals(get.status, 405);
  assertEquals((await get.json()).error, 'METHOD_NOT_ALLOWED');
  assertEquals(get.headers.get('Access-Control-Allow-Origin'), '*');

  const preflight = gateBrowserPost(
    new Request('http://localhost/session-display', { method: 'OPTIONS' }),
  );
  assert(preflight);
  assertEquals(preflight.status, 204);
  assert(preflight.headers.get('Access-Control-Allow-Headers')?.includes('apikey'));
});

Deno.test('session-display: POST는 gate를 통과한다', () => {
  const post = gateBrowserPost(
    new Request('http://localhost/session-display', { method: 'POST', body: '{}' }),
  );
  assertEquals(post, null);
});

Deno.test('session-display: display_name·nickname coalesce', () => {
  const names = buildDisplayNames(
    [
      { user_id: 'u1', display_name: ' 클럽닉 ' },
      { user_id: 'u2', display_name: null },
      { user_id: 'u3', display_name: '' },
    ],
    [
      { id: 'u1', nickname: '무시됨' },
      { id: 'u2', nickname: '프로필닉' },
      { id: 'u3', nickname: null },
    ],
  );
  assertEquals(names.get('u1'), '클럽닉');
  assertEquals(names.get('u2'), '프로필닉');
  assertEquals(names.get('u3'), '—');
});

/** service role 클라이언트가 club_members+profiles만 읽어 이름을 만든다 (list_club_members 우회) */
Deno.test('session-display: service role로 이름 조회 성공', async () => {
  const seen: { table: string; select?: string }[] = [];
  const admin = {
    from(table: string) {
      seen.push({ table });
      if (table === 'club_members') {
        return {
          select(cols: string) {
            seen[seen.length - 1].select = cols;
            return {
              eq() {
                return {
                  eq() {
                    return Promise.resolve({
                      data: [
                        { user_id: 'a', display_name: '김도윤' },
                        { user_id: 'b', display_name: null },
                      ],
                      error: null,
                    });
                  },
                };
              },
            };
          },
        };
      }
      if (table === 'profiles') {
        return {
          select(cols: string) {
            seen[seen.length - 1].select = cols;
            return {
              in() {
                return Promise.resolve({
                  data: [
                    { id: 'a', nickname: '숨김' },
                    { id: 'b', nickname: '한지민' },
                  ],
                  error: null,
                });
              },
            };
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  } as unknown as SupabaseClient;

  const names = await fetchClubDisplayNames(admin, 'club-1');
  assertEquals(names.get('a'), '김도윤');
  assertEquals(names.get('b'), '한지민');

  const memberSel = seen.find((s) => s.table === 'club_members')?.select ?? '';
  const profSel = seen.find((s) => s.table === 'profiles')?.select ?? '';
  assertEquals(memberSel, 'user_id, display_name');
  assertEquals(profSel, 'id, nickname');
  // 전화·실명·avatar 등 다른 열을 select하지 않는다
  assert(!/phone|real_name|avatar|email|legal/i.test(memberSel + profSel));
});

Deno.test('session-display: 키오스크용 앱 미가입 집합만 읽는다', async () => {
  const seen: { table: string; select?: string }[] = [];
  const admin = {
    from(table: string) {
      seen.push({ table });
      if (table === 'club_members') {
        return {
          select(cols: string) {
            seen[seen.length - 1].select = cols;
            return {
              eq() {
                return {
                  eq() {
                    return Promise.resolve({
                      data: [{ user_id: 'a' }, { user_id: 'b' }],
                      error: null,
                    });
                  },
                };
              },
            };
          },
        };
      }
      if (table === 'profiles') {
        return {
          select(cols: string) {
            seen[seen.length - 1].select = cols;
            return {
              in() {
                return Promise.resolve({
                  data: [
                    { id: 'a', is_placeholder: false },
                    { id: 'b', is_placeholder: true },
                  ],
                  error: null,
                });
              },
            };
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  } as unknown as SupabaseClient;

  const placeholders = await fetchClubDisplayPlaceholders(admin, 'club-1');
  assertEquals([...placeholders], ['b']);
  assertEquals(seen.find((s) => s.table === 'profiles')?.select, 'id, is_placeholder');
});
