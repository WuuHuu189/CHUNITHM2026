import type {
  ApiErrorBody,
  HealthResponse,
  ReportEnvelope,
  SessionResponse,
} from "../shared/api";
import type { ReportSource } from "../shared/report";

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly code = "REQUEST_FAILED",
    readonly category = "internal",
    readonly status = 0,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      credentials: "same-origin",
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiClientError("无法连接本地报告服务，请确认后端已经启动。", "NETWORK_ERROR", "upstream");
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // The status below produces a useful message for non-JSON responses.
  }
  if (!response.ok || (body as { success?: boolean })?.success === false) {
    const error = (body as ApiErrorBody | null)?.error;
    throw new ApiClientError(
      error?.message ?? `请求失败（HTTP ${response.status}）。`,
      error?.code ?? "REQUEST_FAILED",
      error?.category ?? "internal",
      response.status,
    );
  }
  return (body as { success: true; data: T }).data;
}

export const api = {
  health: () => request<HealthResponse>("/api/health"),
  session: () => request<SessionResponse>("/api/auth/session"),
  report: (source: Exclude<ReportSource, "demo">, friendCode?: string, refresh = false) => {
    const query = new URLSearchParams({ source });
    if (friendCode) query.set("friendCode", friendCode);
    if (refresh) query.set("refresh", "1");
    return request<ReportEnvelope>(`/api/report?${query.toString()}`);
  },
  demo: (refresh = false) =>
    request<ReportEnvelope>(`/api/report/demo${refresh ? "?refresh=1" : ""}`),
  refresh: (source: ReportSource, friendCode?: string) =>
    request<ReportEnvelope>("/api/report/refresh", {
      method: "POST",
      body: JSON.stringify({ source, friendCode }),
    }),
  logout: () => request<{ authenticated: false }>("/api/auth/logout", { method: "POST" }),
  oauthStartUrl: "/api/auth/oauth/start",
};

export function humanizeError(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error) return error.message;
  return "发生了未知错误，请稍后重试。";
}
