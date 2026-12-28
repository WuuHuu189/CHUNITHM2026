import type { ErrorCategory, ApiErrorBody } from "../shared/api";

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly category: ErrorCategory;
  readonly retryAfter?: number;
  readonly details?: unknown;

  constructor(options: {
    status: number;
    code: string;
    category: ErrorCategory;
    message: string;
    retryAfter?: number;
    details?: unknown;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = "AppError";
    this.status = options.status;
    this.code = options.code;
    this.category = options.category;
    this.retryAfter = options.retryAfter;
    this.details = options.details;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function errorToBody(error: AppError): ApiErrorBody {
  return {
    success: false,
    error: {
      code: error.code,
      category: error.category,
      message: error.message,
      ...(error.retryAfter !== undefined ? { retryAfter: error.retryAfter } : {}),
    },
  };
}

export function validationError(message: string, code = "INVALID_INPUT"): AppError {
  return new AppError({ status: 400, code, category: "validation", message });
}

export function configError(message: string, code = "NOT_CONFIGURED"): AppError {
  return new AppError({ status: 503, code, category: "configuration", message });
}

export function authorizationError(message = "授权无效或已过期，请重新连接 LXNS。"): AppError {
  return new AppError({ status: 401, code: "UNAUTHORIZED", category: "authorization", message });
}

export function permissionError(message: string): AppError {
  return new AppError({ status: 403, code: "PERMISSION_DENIED", category: "permission", message });
}

export function notFoundError(message = "未找到对应的玩家或数据。"): AppError {
  return new AppError({ status: 404, code: "NOT_FOUND", category: "not_found", message });
}

export function dataMissingError(message: string, details?: unknown): AppError {
  return new AppError({ status: 422, code: "DATA_MISSING", category: "data_missing", message, details });
}

export function upstreamError(message: string, status = 502, cause?: unknown): AppError {
  return new AppError({
    status,
    code: "UPSTREAM_ERROR",
    category: "upstream",
    message,
    cause,
  });
}
