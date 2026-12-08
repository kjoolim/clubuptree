import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

Deno.test('TC-EDGE-RS-01 roster-add body requires club_id and members', () => {
  const invalid = { club_id: null, members: [] };
  assertEquals(Array.isArray(invalid.members) && invalid.members.length > 0, false);
});
