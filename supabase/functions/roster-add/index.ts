// T-019 Edge: roster-add — 자리 계정 생성 + club_members + member_private
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

type MemberIn = {
  display_name: string;
  birth_year?: number;
  gender?: 'male' | 'female' | 'other';
  joined_year?: number;
  tags?: string[];
  memo?: string;
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return new Response(JSON.stringify({ error: 'NOT_AUTHENTICATED' }), { status: 401 });
  }

  const body = (await req.json()) as { club_id?: string; members?: MemberIn[] };
  if (!body.club_id || !Array.isArray(body.members) || body.members.length === 0) {
    return new Response(JSON.stringify({ error: 'VALIDATION_FAILED' }), { status: 400 });
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: isAdmin, error: adminErr } = await admin.rpc('is_club_admin', {
    p_club: body.club_id,
  });
  // is_club_admin uses auth.uid() — call via SQL with set config instead
  const { data: adminCheck } = await admin
    .from('club_members')
    .select('role')
    .eq('club_id', body.club_id)
    .eq('user_id', userData.user.id)
    .eq('status', 'active')
    .maybeSingle();
  if (adminErr) {
    // ignore rpc path
  }
  if (!adminCheck || !['owner', 'admin'].includes(adminCheck.role)) {
    return new Response(JSON.stringify({ error: 'FORBIDDEN' }), { status: 403 });
  }

  const created: { user_id: string }[] = [];
  for (const m of body.members) {
    const name = (m.display_name ?? '').trim().slice(0, 20);
    if (!name) {
      return new Response(JSON.stringify({ error: 'VALIDATION_FAILED' }), { status: 400 });
    }
    const email = `roster+${crypto.randomUUID()}@placeholder.clubuptree.local`;
    const { data: createdUser, error: createErr } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { nickname: name, is_placeholder: true },
    });
    if (createErr || !createdUser.user) {
      return new Response(JSON.stringify({ error: 'CREATE_FAILED', detail: createErr?.message }), {
        status: 500,
      });
    }
    const uid = createdUser.user.id;
    await admin.from('profiles').upsert({
      id: uid,
      nickname: name,
      is_placeholder: true,
      placeholder_club_id: body.club_id,
    });
    await admin.from('club_members').upsert({
      club_id: body.club_id,
      user_id: uid,
      role: 'member',
      status: 'active',
      display_name: name,
    });
    await admin.from('member_private').upsert({
      club_id: body.club_id,
      user_id: uid,
      birth_year: m.birth_year ?? null,
      gender: m.gender ?? null,
      joined_year: m.joined_year ?? null,
      tags: m.tags ?? [],
      memo: m.memo ?? null,
      updated_by: userData.user.id,
    });
    created.push({ user_id: uid });
  }

  return new Response(JSON.stringify(created), {
    headers: { 'Content-Type': 'application/json' },
  });
});
