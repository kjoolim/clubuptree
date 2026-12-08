import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { z } from 'https://esm.sh/zod@3.24.1';

const memberSchema = z.object({
  display_name: z.string().trim().min(1).max(20),
});
const bodySchema = z.object({
  club_id: z.string().uuid(),
  members: z.array(memberSchema).min(1).max(200),
});

Deno.test('TC-EDGE-RS-01 roster-add body requires club_id and members', () => {
  const invalid = bodySchema.safeParse({ club_id: null, members: [] });
  assertEquals(invalid.success, false);
});

Deno.test('roster-add rejects more than 200 members', () => {
  const members = Array.from({ length: 201 }, (_, i) => ({ display_name: `m${i}` }));
  const parsed = bodySchema.safeParse({
    club_id: 'c1111111-1111-4111-8111-111111111111',
    members,
  });
  assertEquals(parsed.success, false);
});
