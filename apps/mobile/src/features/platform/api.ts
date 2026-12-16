import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

/** 플랫폼 관리자 여부. 화면 고급 모드 노출용. 권한은 DB `is_platform_admin()` */
export async function isPlatformAdmin(): Promise<boolean> {
  const { data, error } = await getSupabase().rpc('is_platform_admin');
  if (error) throw error;
  return z.boolean().parse(data);
}
