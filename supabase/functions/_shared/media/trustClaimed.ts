import type { StorageEnv } from '../providers/storage.ts';
import type { StorageProvider } from '../providers/storage.ts';

/**
 * complete의 claimed-byte trust는 **명시적** STORAGE_PROVIDER=memory 개발에서만.
 * - 클라이언트 요청으로 켤 수 없음 (Edge index가 env로만 주입).
 * - R2_* 누락으로 memory 폴백된 경우에도 false → HEAD·매직 유지(실패 닫힘).
 * - r2 / minio 이름이면 절대 true 아님.
 */
export function shouldTrustClaimedUploadBytes(
  env: StorageEnv,
  storage: Pick<StorageProvider, 'name'>,
): boolean {
  const kind = (env.get('STORAGE_PROVIDER') ?? '').toLowerCase();
  return kind === 'memory' && storage.name === 'memory';
}
