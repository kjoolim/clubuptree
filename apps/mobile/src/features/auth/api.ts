import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';
import type { Profile } from '../../lib/auth/types';

const profileSchema = z.object({
  id: z.string().uuid(),
  nickname: z.string().min(1).max(20),
  avatar_path: z.string().nullable(),
  locale: z.string(),
  timezone: z.string(),
  distance_unit: z.enum(['m', 'yd']),
});

function metaString(meta: Record<string, unknown> | undefined, keys: string[]): string | null {
  if (!meta) return null;
  for (const key of keys) {
    const value = meta[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

/** 첫 로그인 시 profiles 행 생성·갱신 (카카오 닉네임·사진 자동 채움) */
export async function ensureProfile(userId: string): Promise<Profile> {
  const supabase = getSupabase();
  const { data: existing, error: readError } = await supabase
    .from('profiles')
    .select('id, nickname, avatar_path, locale, timezone, distance_unit')
    .eq('id', userId)
    .maybeSingle();

  if (readError) throw readError;
  if (existing) return profileSchema.parse(existing);

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  const meta = (userData.user?.user_metadata ?? {}) as Record<string, unknown>;

  const nicknameRaw =
    metaString(meta, ['nickname', 'name', 'full_name', 'preferred_username']) ?? '회원';
  const nickname = nicknameRaw.slice(0, 20) || '회원';
  const avatar_path = metaString(meta, ['avatar_url', 'picture', 'profile_image']);

  const { data: inserted, error: insertError } = await supabase
    .from('profiles')
    .insert({
      id: userId,
      nickname,
      avatar_path,
      locale: 'ko',
      timezone: 'Asia/Seoul',
      distance_unit: 'm',
    })
    .select('id, nickname, avatar_path, locale, timezone, distance_unit')
    .single();

  if (insertError) throw insertError;
  return profileSchema.parse(inserted);
}

export async function updateProfile(patch: {
  nickname?: string;
  locale?: string;
  timezone?: string;
  distance_unit?: 'm' | 'yd';
  avatar_path?: string | null;
}): Promise<Profile> {
  const supabase = getSupabase();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  const userId = userData.user?.id;
  if (!userId) throw new Error('NOT_AUTHENTICATED');

  const { data, error } = await supabase
    .from('profiles')
    .update(patch)
    .eq('id', userId)
    .select('id, nickname, avatar_path, locale, timezone, distance_unit')
    .single();

  if (error) throw error;
  return profileSchema.parse(data);
}

export async function fetchOwnProfile(): Promise<Profile | null> {
  const supabase = getSupabase();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  const userId = userData.user?.id;
  if (!userId) return null;

  const { data, error } = await supabase
    .from('profiles')
    .select('id, nickname, avatar_path, locale, timezone, distance_unit')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  return profileSchema.parse(data);
}

const kakaoAuthorizeSchema = z.object({ url: z.string().url().startsWith('https://kauth.kakao.com/') });
const kakaoExchangeSchema = z.object({ id_token: z.string().min(1) });

/** Edge `kakao-oidc`: 카카오 인가 주소 (03 §5.1). nonce는 SHA-256 hex */
export async function requestKakaoAuthorizeUrl(input: {
  redirect_uri: string;
  state: string;
  nonce: string;
}): Promise<string> {
  const { data, error } = await getSupabase().functions.invoke('kakao-oidc', {
    body: { action: 'authorize', ...input },
  });
  if (error) throw error;
  return kakaoAuthorizeSchema.parse(data).url;
}

/** Edge `kakao-oidc`: 인가 코드 → 카카오 id_token (client secret은 서버에만 있음) */
export async function exchangeKakaoCode(input: {
  redirect_uri: string;
  code: string;
}): Promise<string> {
  const { data, error } = await getSupabase().functions.invoke('kakao-oidc', {
    body: { action: 'exchange', ...input },
  });
  if (error) throw error;
  return kakaoExchangeSchema.parse(data).id_token;
}

/** 카카오 id_token으로 Supabase 세션 만들기. nonce는 해시 전 원래 값 */
export async function signInWithKakaoIdToken(input: { token: string; nonce: string }) {
  const { error } = await getSupabase().auth.signInWithIdToken({
    provider: 'kakao',
    token: input.token,
    nonce: input.nonce,
  });
  if (error) throw error;
}
