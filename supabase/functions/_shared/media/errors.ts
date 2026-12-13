/** 05_API §1.3 오류 형식 + CORS (T-071 media Edge) */
import { jsonResponse } from '../cors.ts';

export type ApiErrorBody = {
  error: {
    code: string;
    message_key: string;
    details?: Record<string, unknown>;
  };
};

const MESSAGE_KEYS: Record<string, string> = {
  UNAUTHENTICATED: 'errors.unauthenticated',
  FORBIDDEN: 'errors.forbidden',
  NOT_FOUND: 'errors.notFound',
  VALIDATION_FAILED: 'errors.validation',
  METHOD_NOT_ALLOWED: 'errors.generic',
  QUOTA_EXCEEDED: 'errors.storage.quotaExceeded',
  DAILY_LIMIT_EXCEEDED: 'errors.storage.dailyLimitExceeded',
  DUPLICATE_MEDIA: 'errors.storage.duplicateMedia',
  FILE_TOO_LARGE: 'errors.storage.fileTooLarge',
  UNSUPPORTED_TYPE: 'errors.storage.unsupportedType',
  INVALID_STATE: 'errors.invalidState',
  INTERNAL: 'errors.generic',
  RESERVATION_EXPIRED: 'errors.storage.reservationExpired',
};

export const HTTP_FOR_CODE: Record<string, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION_FAILED: 422,
  METHOD_NOT_ALLOWED: 405,
  QUOTA_EXCEEDED: 402,
  DAILY_LIMIT_EXCEEDED: 429,
  DUPLICATE_MEDIA: 409,
  FILE_TOO_LARGE: 413,
  UNSUPPORTED_TYPE: 415,
  INVALID_STATE: 409,
  RESERVATION_EXPIRED: 409,
  INTERNAL: 500,
};

export function messageKeyFor(code: string): string {
  return MESSAGE_KEYS[code] ?? 'errors.generic';
}

export function apiError(
  code: string,
  details?: Record<string, unknown>,
  statusOverride?: number,
): Response {
  const status = statusOverride ?? HTTP_FOR_CODE[code] ?? 400;
  const body: ApiErrorBody = {
    error: {
      code,
      message_key: messageKeyFor(code),
      ...(details ? { details } : {}),
    },
  };
  return jsonResponse(status, body);
}

export function apiOk(body: unknown, status = 200): Response {
  return jsonResponse(status, body);
}
