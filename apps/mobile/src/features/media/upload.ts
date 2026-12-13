import {
  blobDimensions,
  blobSha256Hex,
  imageProcessor,
} from "../../lib/platform";
import type { PickedImage } from "../../lib/platform";
import {
  mediaUploadComplete,
  mediaUploadInit,
  type UploadInitResult,
} from "./api";
import { MediaApiError } from "./errors";
import { rememberMediaBlob } from "./localBlobCache";

const MAX_BATCH = 30;
const CONCURRENCY = 3;
const TH_MAX = 320;

export type PreparedFile = {
  clientId: string;
  mime: string;
  sha256: string;
  width: number;
  height: number;
  lgBlob: Blob;
  thBlob: Blob;
  variants: { orig: number; lg: number; th: number };
};

export type UploadProgress = {
  done: number;
  total: number;
  failed: number;
  compressedBytes: number;
};

export type UploadBatchResult = {
  ready: string[];
  failedClientIds: string[];
  rejected: { media_id: string; code: string }[];
};

function isMemoryUrl(url: string): boolean {
  return url.startsWith("memory://");
}

async function putSigned(
  url: string,
  body: Blob,
  headers: Record<string, string>,
): Promise<void> {
  if (isMemoryUrl(url)) {
    // 개발 memory: 브라우저 PUT 불가 → 세션 캐시만 (complete가 claimed 메타 신뢰)
    return;
  }
  const res = await fetch(url, {
    method: "PUT",
    headers: { ...headers, "Content-Type": headers["Content-Type"] ?? body.type },
    body,
  });
  if (!res.ok) throw new MediaApiError("NETWORK");
}

async function mapPool<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next;
      next += 1;
      out[i] = await fn(items[i]!);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  );
  return out;
}

/** 기기 압축·해시 (FR-G04). 원본(orig)은 무료 플랜에서 0. */
export async function prepareImages(
  picked: PickedImage[],
): Promise<PreparedFile[]> {
  if (picked.length > MAX_BATCH) throw new MediaApiError("TOO_MANY");
  const prepared: PreparedFile[] = [];
  for (const p of picked) {
    const source = typeof p.source === "string" ? p.source : p.source;
    const lg = (await imageProcessor.process(source, {
      maxWidth: 2048,
      maxHeight: 2048,
      quality: 0.8,
    })) as Blob;
    const th = (await imageProcessor.process(lg, {
      maxWidth: TH_MAX,
      maxHeight: TH_MAX,
      quality: 0.7,
    })) as Blob;
    const dims = await blobDimensions(lg);
    const sha256 = await blobSha256Hex(lg);
    const mime = lg.type || p.mime || "image/jpeg";
    prepared.push({
      clientId: p.clientId,
      mime,
      sha256,
      width: dims.width,
      height: dims.height,
      lgBlob: lg,
      thBlob: th,
      variants: { orig: 0, lg: lg.size, th: th.size },
    });
  }
  return prepared;
}

/**
 * FLOW-10: init → (병렬 3) PUT lg+th → complete.
 * memory:// 는 PUT 생략 + 로컬 blob 캐시.
 */
export async function uploadPreparedBatch(input: {
  clubId: string;
  albumId: string;
  files: PreparedFile[];
  onProgress?: (p: UploadProgress) => void;
  idempotencyKey?: string;
}): Promise<UploadBatchResult> {
  if (input.files.length === 0) {
    return { ready: [], failedClientIds: [], rejected: [] };
  }
  if (input.files.length > MAX_BATCH) throw new MediaApiError("TOO_MANY");

  const compressedBytes = input.files.reduce(
    (s, f) => s + f.variants.lg + f.variants.th,
    0,
  );

  let init: UploadInitResult;
  try {
    init = await mediaUploadInit({
      clubId: input.clubId,
      albumId: input.albumId,
      files: input.files.map((f) => ({
        client_id: f.clientId,
        kind: "image" as const,
        mime: f.mime,
        sha256: f.sha256,
        variants: f.variants,
        width: f.width,
        height: f.height,
      })),
      idempotencyKey: input.idempotencyKey,
    });
  } catch (e) {
    if (e instanceof MediaApiError) throw e;
    throw new MediaApiError("NETWORK");
  }

  const byClient = new Map(input.files.map((f) => [f.clientId, f]));
  const completed: string[] = [];
  const failedMedia: string[] = [];
  const failedClientIds: string[] = [];
  let done = 0;

  const report = () =>
    input.onProgress?.({
      done,
      total: init.files.length,
      failed: failedClientIds.length,
      compressedBytes,
    });

  report();

  await mapPool(init.files, CONCURRENCY, async (file) => {
    const prep = byClient.get(file.client_id);
    if (!prep) {
      failedMedia.push(file.media_id);
      failedClientIds.push(file.client_id);
      done += 1;
      report();
      return;
    }
    try {
      const lgUp = file.uploads.lg;
      const thUp = file.uploads.th;
      if (!lgUp || !thUp) throw new MediaApiError("INTERNAL");

      if (isMemoryUrl(lgUp.url) || isMemoryUrl(thUp.url)) {
        try {
          rememberMediaBlob(file.media_id, prep.lgBlob);
        } catch {
          // Jest 등 createObjectURL 없는 환경 — complete는 memory trust로 처리
        }
      } else {
        await putSigned(lgUp.url, prep.lgBlob, lgUp.headers ?? {});
        await putSigned(thUp.url, prep.thBlob, thUp.headers ?? {});
      }
      completed.push(file.media_id);
    } catch {
      failedMedia.push(file.media_id);
      failedClientIds.push(file.client_id);
    }
    done += 1;
    report();
  });

  const complete = await mediaUploadComplete({
    reservationId: init.reservation_id,
    completed,
    failed: failedMedia,
  });

  return {
    ready: complete.ready,
    failedClientIds,
    rejected: complete.rejected,
  };
}
