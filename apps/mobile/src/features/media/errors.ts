/** Edge media-* 오류 코드 → i18n 키 (05_API §1.3, FLOW-10) */
export type MediaErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_FAILED"
  | "QUOTA_EXCEEDED"
  | "DAILY_LIMIT_EXCEEDED"
  | "DUPLICATE_MEDIA"
  | "FILE_TOO_LARGE"
  | "UNSUPPORTED_TYPE"
  | "MAGIC_MISMATCH"
  | "UPLOAD_INCOMPLETE"
  | "RESERVATION_EXPIRED"
  | "NETWORK"
  | "INTERNAL"
  | "PICK_CANCELLED"
  | "TOO_MANY";

export class MediaApiError extends Error {
  readonly code: MediaErrorCode;
  constructor(code: MediaErrorCode, message?: string) {
    super(message ?? code);
    this.name = "MediaApiError";
    this.code = code;
  }
}

const CODE_TO_KEY: Record<MediaErrorCode, string> = {
  UNAUTHENTICATED: "errors.storage.unauthenticated",
  FORBIDDEN: "errors.storage.forbidden",
  NOT_FOUND: "errors.storage.notFound",
  VALIDATION_FAILED: "errors.storage.validation",
  QUOTA_EXCEEDED: "errors.storage.quotaExceeded",
  DAILY_LIMIT_EXCEEDED: "errors.storage.dailyLimit",
  DUPLICATE_MEDIA: "errors.storage.duplicate",
  FILE_TOO_LARGE: "errors.storage.fileTooLarge",
  UNSUPPORTED_TYPE: "errors.storage.unsupportedType",
  MAGIC_MISMATCH: "errors.storage.magicMismatch",
  UPLOAD_INCOMPLETE: "errors.storage.uploadIncomplete",
  RESERVATION_EXPIRED: "errors.storage.reservationExpired",
  NETWORK: "errors.storage.network",
  INTERNAL: "errors.storage.internal",
  PICK_CANCELLED: "errors.storage.pickCancelled",
  TOO_MANY: "errors.storage.tooMany",
};

export function mediaErrorMessageKey(code: string): string {
  if (code in CODE_TO_KEY) return CODE_TO_KEY[code as MediaErrorCode];
  return CODE_TO_KEY.INTERNAL;
}

export async function errorCodeFromInvoke(error: unknown): Promise<MediaErrorCode> {
  const context = (error as { context?: unknown }).context;
  if (context instanceof Response) {
    try {
      const body: unknown = await context.json();
      const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
      if (typeof code === "string" && code in CODE_TO_KEY) {
        return code as MediaErrorCode;
      }
    } catch {
      // ignore
    }
    if (!context.ok && context.status === 0) return "NETWORK";
  }
  if (error instanceof TypeError) return "NETWORK";
  return "INTERNAL";
}
