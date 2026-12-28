import { config } from "../config";
import type { AppDatabase } from "../db";
import { AppError, authorizationError, permissionError, upstreamError } from "../errors";
import { sha256 } from "../security/crypto";
import { RequestScheduler, sleep } from "./rateLimiter";

export type LxnsAuth =
  | { kind: "public" }
  | { kind: "developer"; apiKey: string }
  | {
      kind: "oauth";
      sessionHash: string;
      getAccessToken: (forceRefresh?: boolean) => Promise<string>;
    };

export interface LxnsRequestOptions {
  auth?: LxnsAuth;
  query?: Record<string, string | number | boolean | null | undefined>;
  cacheTtlSeconds?: number;
  bypassCache?: boolean;
  allowStale?: boolean;
  timeoutMs?: number;
}

interface UpstreamFailure {
  status: number;
  message: string;
  retryAfter?: number;
}

export class LxnsClient {
  cacheHits = 0;
  cacheMisses = 0;
  staleHits = 0;

  constructor(
    private readonly db: AppDatabase,
    private readonly scheduler: RequestScheduler,
    private readonly baseUrl = config.lxns.baseUrl,
  ) {}

  async request<T>(path: string, options: LxnsRequestOptions = {}): Promise<T> {
    const auth = options.auth ?? { kind: "public" };
    const url = this.buildUrl(path, options.query);
    const cacheKey = this.cacheKey(auth, url);
    const ttl = options.cacheTtlSeconds ?? 0;
    const cached = options.bypassCache ? null : this.db.getCache(cacheKey);

    if (cached) {
      this.cacheHits += 1;
      return JSON.parse(cached.value) as T;
    }
    this.cacheMisses += 1;

    const stale = options.allowStale ? this.db.getCache(cacheKey, Date.now(), true) : null;
    try {
      const value = await this.execute<T>(url, auth, options.timeoutMs ?? 15_000);
      if (ttl > 0) this.db.setCache(cacheKey, JSON.stringify(value), ttl);
      return value;
    } catch (error) {
      if (stale && error instanceof AppError && error.category === "upstream") {
        this.staleHits += 1;
        return JSON.parse(stale.value) as T;
      }
      throw error;
    }
  }

  private buildUrl(
    path: string,
    query?: Record<string, string | number | boolean | null | undefined>,
  ): string {
    const normalizedPath = path.replace(/^\/+/, "");
    const url = new URL(`${this.baseUrl.replace(/\/+$/, "")}/${normalizedPath}`);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== null && value !== undefined && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
    return url.toString();
  }

  private cacheKey(auth: LxnsAuth, url: string): string {
    let scope: string;
    if (auth.kind === "public") {
      scope = "public";
    } else if (auth.kind === "developer") {
      scope = `developer:${sha256(auth.apiKey).slice(0, 16)}`;
    } else {
      scope = `oauth:${auth.sessionHash}`;
    }
    return sha256(`${scope}|${url}`);
  }

  private async execute<T>(url: string, auth: LxnsAuth, timeoutMs: number): Promise<T> {
    let forceRefresh = false;
    let refreshedAfterUnauthorized = false;
    let networkRetries = 0;

    for (let rateLimitAttempt = 0; rateLimitAttempt <= 3; rateLimitAttempt += 1) {
      let token = "";
      if (auth.kind === "oauth") {
        token = await auth.getAccessToken(forceRefresh);
        forceRefresh = false;
      }

      let response: Response;
      try {
        response = await this.scheduler.run(() =>
          fetch(url, {
            method: "GET",
            headers: {
              Accept: "application/json",
              "User-Agent": "CHUNITHM-AnnualReport/0.1 (+LXNS official API)",
              ...(auth.kind === "developer" ? { Authorization: auth.apiKey } : {}),
              ...(auth.kind === "oauth" ? { Authorization: `Bearer ${token}` } : {}),
            },
            signal: AbortSignal.timeout(timeoutMs),
          }),
        );
      } catch (error) {
        if (networkRetries < 1) {
          networkRetries += 1;
          await sleep(350);
          continue;
        }
        throw upstreamError("无法连接 LXNS 官方 API，请稍后重试。", 502, error);
      }

      if (response.status === 401 && auth.kind === "oauth" && !refreshedAfterUnauthorized) {
        refreshedAfterUnauthorized = true;
        forceRefresh = true;
        rateLimitAttempt -= 1;
        continue;
      }

      if (response.status === 429) {
        const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
        if (rateLimitAttempt < 3) {
          await sleep(retryAfter ?? 500 * 2 ** rateLimitAttempt);
          continue;
        }
        throw new AppError({
          status: 429,
          code: "LXNS_RATE_LIMITED",
          category: "rate_limit",
          message: "LXNS 请求过于频繁，已触发速率限制，请稍后重试。",
          retryAfter: Math.ceil((retryAfter ?? 1000) / 1000),
        });
      }

      const parsed = await parseResponse(response);
      if (!parsed.ok) throw mapUpstreamFailure(parsed.failure);
      return unwrapEnvelope<T>(parsed.body);
    }

    throw upstreamError("LXNS 请求重试次数已用尽。");
  }
}

function parseRetryAfter(header: string | null): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

async function parseResponse(
  response: Response,
): Promise<{ ok: true; body: unknown } | { ok: false; failure: UpstreamFailure }> {
  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const record = asRecord(parsed);
    return {
      ok: false,
      failure: {
        status: response.status,
        message:
          typeof record?.message === "string"
            ? record.message
            : response.statusText || `HTTP ${response.status}`,
      },
    };
  }

  if (parsed === null) {
    return {
      ok: false,
      failure: {
        status: 502,
        message: "LXNS 返回了无法解析的响应。",
      },
    };
  }
  return { ok: true, body: parsed };
}

function unwrapEnvelope<T>(body: unknown): T {
  const record = asRecord(body);
  if (record && record.success === false) {
    const status = typeof record.code === "number" ? record.code : 500;
    const message = typeof record.message === "string" ? record.message : "LXNS 返回失败。";
    throw mapUpstreamFailure({ status, message });
  }
  if (record && record.success === true && "data" in record) {
    return record.data as T;
  }
  return body as T;
}

function mapUpstreamFailure(failure: UpstreamFailure): AppError {
  const message = failure.message || `HTTP ${failure.status}`;
  const lower = message.toLowerCase();
  if (failure.status === 401) {
    return authorizationError("LXNS 鉴权失败：密钥或访问令牌无效、已过期。");
  }
  if (failure.status === 403 || lower.includes("disabled") || lower.includes("allow third party")) {
    const readable = lower.includes("fetch player")
      ? "玩家未允许第三方读取玩家信息。"
      : lower.includes("fetch score")
        ? "玩家未允许第三方读取成绩。"
        : lower.includes("fetch history")
          ? "玩家未允许第三方读取历史记录。"
          : lower.includes("write")
            ? "玩家未允许第三方写入数据。"
            : "LXNS 拒绝了本次访问，可能是玩家权限或 OAuth scope 不足。";
    return permissionError(readable);
  }
  if (failure.status === 404) {
    const readable =
      lower === "player not found"
        ? "未找到该好友码对应的玩家，可能尚未同步数据。"
        : lower === "score not found"
          ? "未找到对应的成绩记录。"
          : "LXNS 上不存在请求的数据。";
    return new AppError({
      status: 404,
      code: "LXNS_NOT_FOUND",
      category: "not_found",
      message: readable,
    });
  }
  if (failure.status === 400 || failure.status === 422) {
    return new AppError({
      status: 400,
      code: "LXNS_BAD_REQUEST",
      category: "validation",
      message: `LXNS 参数校验失败：${message}`,
    });
  }
  if (failure.status === 429) {
    return new AppError({
      status: 429,
      code: "LXNS_RATE_LIMITED",
      category: "rate_limit",
      message: "LXNS 请求过于频繁，请稍后重试。",
    });
  }
  return upstreamError(`LXNS 服务暂时不可用：${message}`, 502);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : null;
}
