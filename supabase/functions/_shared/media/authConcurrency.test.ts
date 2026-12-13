/**
 * 동시 요청에서 userId 기준 멤버십 조회가 교차되지 않는지 검증 (T-071 보안 수정).
 */
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import {
  isClubAdminByUserId,
  isClubMemberByUserId,
} from './supabaseAdapters.ts';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const CLUB = '11111111-1111-4111-8111-111111111111';
const MEMBER = '33333333-3333-4333-8333-333333333333';
const OUTSIDER = '44444444-4444-4444-8444-444444444444';
const ADMIN = '55555555-5555-4555-8555-555555555555';

type FakeRow = { user_id: string; role: string; status: string; club_id: string };

function fakeAdmin(rows: FakeRow[], delayMs = 15): SupabaseClient {
  const client = {
    from(_table: string) {
      const state: {
        filters: Record<string, unknown>;
        inRoles?: string[];
      } = { filters: {} };
      const chain = {
        select(_cols: string) {
          return chain;
        },
        eq(col: string, val: unknown) {
          state.filters[col] = val;
          return chain;
        },
        in(col: string, vals: string[]) {
          if (col === 'role') state.inRoles = vals;
          return chain;
        },
        async maybeSingle() {
          await new Promise((r) => setTimeout(r, delayMs));
          const hit = rows.find((row) => {
            if (row.club_id !== state.filters.club_id) return false;
            if (row.user_id !== state.filters.user_id) return false;
            if (state.filters.status != null && row.status !== state.filters.status) return false;
            if (state.inRoles && !state.inRoles.includes(row.role)) return false;
            return true;
          });
          return { data: hit ?? null, error: null };
        },
      };
      return chain;
    },
  };
  return client as unknown as SupabaseClient;
}

Deno.test('동시 멤버십 조회: 회원·비회원 userId가 교차되지 않는다', async () => {
  const admin = fakeAdmin([
    { club_id: CLUB, user_id: MEMBER, role: 'member', status: 'active' },
  ]);
  const [a, b] = await Promise.all([
    isClubMemberByUserId(admin, MEMBER, CLUB),
    isClubMemberByUserId(admin, OUTSIDER, CLUB),
  ]);
  assertEquals(a, true);
  assertEquals(b, false);
});

Deno.test('동시 운영진 조회: admin·member userId가 교차되지 않는다', async () => {
  const admin = fakeAdmin([
    { club_id: CLUB, user_id: ADMIN, role: 'admin', status: 'active' },
    { club_id: CLUB, user_id: MEMBER, role: 'member', status: 'active' },
  ]);
  const [isAdmin, isMemberAdmin] = await Promise.all([
    isClubAdminByUserId(admin, ADMIN, CLUB),
    isClubAdminByUserId(admin, MEMBER, CLUB),
  ]);
  assertEquals(isAdmin, true);
  assertEquals(isMemberAdmin, false);
});
