// T-019 Edge: roster-add — 자리 계정 생성 + club_members + member_private
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { z } from 'https://esm.sh/zod@3.24.1';

import { gateBrowserPost, jsonResponse } from '../_shared/cors.ts';

const memberSchema = z.object({
  display_name: z.string().trim().min(1).max(20),
  birth_year: z.number().int().min(1900).max(2100).optional(),
  gender: z.enum(['male', 'female', 'other']).optional(),
  joined_year: z.number().int().min(1900).max(2100).optional(),
  tags: z.array(z.string()).optional(),
  memo: z.string().optional(),
});

const bodySchema = z.object({
  club_id: z.string().uuid(),
  members: z.array(memberSchema).min(1).max(200),
});

export async function handler(req: Request): Promise<Response> {
  const gated = gateBrowserPost(req);
  if (gated) return gated;

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return jsonResponse(401, { error: 'NOT_AUTHENTICATED' });
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return jsonResponse(400, { error: 'VALIDATION_FAILED' });
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: adminCheck, error: adminErr } = await admin
    .from('club_members')
    .select('role')
    .eq('club_id', body.club_id)
    .eq('user_id', userData.user.id)
    .eq('status', 'active')
    .maybeSingle();
  if (adminErr || !adminCheck || !['owner', 'admin'].includes(adminCheck.role)) {
    return jsonResponse(403, { error: 'FORBIDDEN' });
  }

  const createdIds: string[] = [];
  const created: { user_id: string }[] = [];

  async function rollbackCreated() {
    for (const id of createdIds.reverse()) {
      await admin.auth.admin.deleteUser(id);
    }
  }

  try {
    for (const m of body.members) {
      const name = m.display_name;
      const email = `roster+${crypto.randomUUID()}@placeholder.clubuptree.local`;
      const { data: createdUser, error: createErr } = await admin.auth.admin.createUser({
        email,
        email_confirm: true,
        user_metadata: { nickname: name, is_placeholder: true },
      });
      if (createErr || !createdUser.user) {
        await rollbackCreated();
        return jsonResponse(500, { error: 'CREATE_FAILED', detail: createErr?.message });
      }
      const uid = createdUser.user.id;
      createdIds.push(uid);

      const { error: profileErr } = await admin.from('profiles').upsert({
        id: uid,
        nickname: name,
        is_placeholder: true,
        placeholder_club_id: body.club_id,
      });
      if (profileErr) {
        await rollbackCreated();
        return jsonResponse(500, { error: 'CREATE_FAILED', detail: profileErr.message });
      }

      const { error: memberErr } = await admin.from('club_members').upsert({
        club_id: body.club_id,
        user_id: uid,
        role: 'member',
        status: 'active',
        display_name: name,
      });
      if (memberErr) {
        await rollbackCreated();
        return jsonResponse(500, { error: 'CREATE_FAILED', detail: memberErr.message });
      }

      const { error: privateErr } = await admin.from('member_private').upsert({
        club_id: body.club_id,
        user_id: uid,
        birth_year: m.birth_year ?? null,
        gender: m.gender ?? null,
        joined_year: m.joined_year ?? null,
        tags: m.tags ?? [],
        memo: m.memo ?? null,
        updated_by: userData.user.id,
      });
      if (privateErr) {
        await rollbackCreated();
        return jsonResponse(500, { error: 'CREATE_FAILED', detail: privateErr.message });
      }

      created.push({ user_id: uid });
    }
  } catch (err) {
    await rollbackCreated();
    return jsonResponse(500, {
      error: 'CREATE_FAILED',
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  return jsonResponse(200, created);
}
