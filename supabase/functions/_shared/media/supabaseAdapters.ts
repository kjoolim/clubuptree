/**
 * T-071 media Edge — Supabase service/user 클라이언트 어댑터.
 * 시크릿은 Deno.env 이름만 읽는다 (값은 로그·응답 금지).
 */
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

import { DEFAULT_PLANS, resolveBasePlan } from '../core/media/quota.ts';
import type { AlbumRow, MediaRow, PlanLimits, ReservationRow, StorageSnapshot } from './types.ts';

export function envClients() {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !serviceKey || !anonKey) {
    throw new Error('missing env SUPABASE_URL or SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY');
  }
  return { url, serviceKey, anonKey };
}

export function adminClient(): SupabaseClient {
  const { url, serviceKey } = envClients();
  return createClient(url, serviceKey);
}

export function userClientFromAuth(authorization: string | null): SupabaseClient {
  const { url, anonKey } = envClients();
  return createClient(url, anonKey, {
    global: { headers: authorization ? { Authorization: authorization } : {} },
  });
}

export async function getCallerFromAuth(authorization: string | null): Promise<string | null> {
  if (!authorization) return null;
  const user = userClientFromAuth(authorization);
  const { data, error } = await user.auth.getUser();
  if (error || !data.user) return null;
  return data.user.id;
}

/**
 * 동시 요청 안전: getUser로 얻은 userId만 신뢰하고 service role로 club_members 조회.
 * (요청별 Authorization을 모듈 전역에 저장하지 않는다.)
 */
export async function isClubMemberByUserId(
  admin: SupabaseClient,
  userId: string,
  clubId: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from('club_members')
    .select('user_id')
    .eq('club_id', clubId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();
  return !error && data != null;
}

export async function isClubAdminByUserId(
  admin: SupabaseClient,
  userId: string,
  clubId: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from('club_members')
    .select('role')
    .eq('club_id', clubId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .in('role', ['owner', 'admin'])
    .maybeSingle();
  return !error && data != null;
}

export async function fetchAlbum(admin: SupabaseClient, albumId: string): Promise<AlbumRow | null> {
  const { data } = await admin
    .from('albums')
    .select('id, club_id, visibility')
    .eq('id', albumId)
    .maybeSingle();
  return (data as AlbumRow | null) ?? null;
}

export async function fetchMediaByIds(admin: SupabaseClient, ids: string[]): Promise<MediaRow[]> {
  if (ids.length === 0) return [];
  const { data } = await admin.from('media').select('*').in('id', ids);
  return (data as MediaRow[]) ?? [];
}

export async function fetchAlbumsByIds(admin: SupabaseClient, ids: string[]): Promise<AlbumRow[]> {
  if (ids.length === 0) return [];
  const { data } = await admin.from('albums').select('id, club_id, visibility').in('id', ids);
  return (data as AlbumRow[]) ?? [];
}

export async function fetchReservation(
  admin: SupabaseClient,
  id: string,
): Promise<ReservationRow | null> {
  const { data } = await admin.from('upload_reservations').select('*').eq('id', id).maybeSingle();
  return (data as ReservationRow | null) ?? null;
}

export async function lockStorage(
  admin: SupabaseClient,
  clubId: string,
): Promise<StorageSnapshot> {
  // PostgREST 단독으로는 FOR UPDATE 불가 → RPC 없이 select 후 낙관적 처리.
  // 동시성은 storage_usage.within_quota 제약 + 재시도로 보완 (TC-DB-MD-01은 추후 RPC 권장).
  const { data, error } = await admin
    .from('storage_usage')
    .select('used_bytes, reserved_bytes, quota_bytes, file_count, last_alert_pct')
    .eq('club_id', clubId)
    .single();
  if (error || !data) throw new Error('storage_usage missing');
  return {
    used_bytes: Number(data.used_bytes),
    reserved_bytes: Number(data.reserved_bytes),
    quota_bytes: Number(data.quota_bytes),
    file_count: Number(data.file_count),
    last_alert_pct: Number(data.last_alert_pct),
  };
}

/**
 * quota_bytes에 맞는 활성 base 플랜 (없으면 free).
 * T-074 이후 활성 base는 free만 — 용량 팩은 영상 한도를 바꾸지 않는다.
 */
export function planLimitsFromQuota(quotaBytes: number): PlanLimits {
  const match = [...DEFAULT_PLANS]
    .filter((p) => p.kind === 'base' && p.active)
    .sort((a, b) => b.quotaBytes - a.quotaBytes)
    .find((p) => p.quotaBytes <= quotaBytes);
  const plan = match ?? resolveBasePlan('free');
  return {
    code: plan.code,
    max_video_sec: plan.maxVideoSec,
    max_video_bytes: plan.maxVideoBytes,
    original_quality: plan.originalQuality,
  };
}

export async function findDuplicates(
  admin: SupabaseClient,
  clubId: string,
  hashes: string[],
): Promise<{ sha256: string; media_id: string }[]> {
  const { data } = await admin
    .from('media')
    .select('id, sha256')
    .eq('club_id', clubId)
    .in('sha256', hashes)
    .in('status', ['reserved', 'ready']);
  return (data ?? []).map((r) => ({ sha256: r.sha256 as string, media_id: r.id as string }));
}

export function utcDayFromMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
