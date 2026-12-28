import type { ReportData, ReportSource } from "./report";

export type ErrorCategory =
  | "validation"
  | "authorization"
  | "permission"
  | "not_found"
  | "data_missing"
  | "rate_limit"
  | "configuration"
  | "upstream"
  | "internal";

export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    category: ErrorCategory;
    message: string;
    retryAfter?: number;
  };
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface HealthResponse {
  ok: boolean;
  app: string;
  version: string;
  reportYear: number;
  timezone: string;
  features: {
    oauthConfigured: boolean;
    developerConfigured: boolean;
    demoAvailable: boolean;
    database: "connected";
  };
  oauth: {
    clientIdHint: string | null;
    redirectUri: string | null;
    scopes: string[];
  };
  upstream: {
    baseUrl: string;
    publicCatalog: "reachable" | "unreachable" | "unchecked";
    songCount: number | null;
  };
}

export interface SessionResponse {
  authenticated: boolean;
  source: ReportSource | null;
  scope: string | null;
  expiresAt: string | null;
  canRefresh: boolean;
}

export interface ReportEnvelope {
  report: ReportData;
  cache: {
    hit: boolean;
    refreshedAt: string;
  };
}

export interface ReportRequest {
  source: Exclude<ReportSource, "demo">;
  friendCode?: string;
  refresh?: boolean;
}
