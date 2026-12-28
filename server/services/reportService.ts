import type { HealthResponse, ReportEnvelope, SessionResponse } from "../../shared/api";
import type { ReportSource } from "../../shared/report";
import { config } from "../config";
import type { AppDatabase } from "../db";
import { authorizationError, configError, validationError } from "../errors";
import { LxnsClient } from "./lxnsClient";
import { OAuthService } from "./oauthService";
import type { RequestScheduler } from "./rateLimiter";
import { buildAnnualReport } from "./analytics";
import {
  collectDemoReport,
  collectDeveloperReport,
  collectOAuthReport,
} from "./collectors";

export interface ReportRequestInput {
  source?: ReportSource;
  friendCode?: string;
  cookieToken?: string | null;
  refresh?: boolean;
}

export class ReportService {
  readonly oauth: OAuthService;

  constructor(
    private readonly db: AppDatabase,
    private readonly scheduler: RequestScheduler,
  ) {
    this.oauth = new OAuthService(db);
  }

  health(): HealthResponse {
    const clientId = config.oauth.clientId;
    return {
      ok: true,
      app: "CHUNITHM Annual Report",
      version: "0.1.0",
      reportYear: config.reportYear,
      timezone: config.timezone,
      features: {
        oauthConfigured: this.oauth.isConfigured(),
        developerConfigured: Boolean(config.lxns.developerApiKey),
        demoAvailable: true,
        database: "connected",
      },
      oauth: {
        clientIdHint: clientId ? `${clientId.slice(0, 4)}…${clientId.slice(-4)}` : null,
        redirectUri: this.oauth.isConfigured() ? config.oauth.redirectUri : null,
        scopes: config.oauth.scopes,
      },
      upstream: {
        baseUrl: config.lxns.baseUrl,
        publicCatalog: "unchecked",
        songCount: null,
      },
    };
  }

  session(cookieToken: string | null): SessionResponse {
    return this.oauth.getSummary(cookieToken);
  }

  async getReport(input: ReportRequestInput): Promise<ReportEnvelope> {
    const source = input.source ?? "oauth";
    if (!["oauth", "developer", "demo"].includes(source)) {
      throw validationError("source 必须是 oauth、developer 或 demo。");
    }
    const client = new LxnsClient(this.db, this.scheduler);
    const deps = { client, oauth: this.oauth };
    const refresh = Boolean(input.refresh);
    let raw;

    if (source === "oauth") {
      if (!this.oauth.isConfigured()) {
        throw configError(
          "OAuth 尚未配置，无法使用 OAuth 模式。请设置 OAUTH_CLIENT_ID 与 OAUTH_REDIRECT_URI。",
          "OAUTH_NOT_CONFIGURED",
        );
      }
      if (!input.cookieToken || !this.oauth.getSession(input.cookieToken)) {
        throw authorizationError("没有有效的 OAuth 会话，请先连接 LXNS。");
      }
      raw = await collectOAuthReport(input.cookieToken, deps, { refresh });
    } else if (source === "developer") {
      const friendCode = normalizeFriendCode(input.friendCode);
      raw = await collectDeveloperReport(friendCode, deps, { refresh });
    } else {
      raw = await collectDemoReport(deps, { refresh });
    }

    const report = buildAnnualReport(raw);
    return {
      report,
      cache: {
        hit: client.cacheHits > 0,
        refreshedAt: raw.fetchedAt,
      },
    };
  }
}

export function normalizeFriendCode(value: string | undefined): string {
  const normalized = value?.replace(/\s+/g, "") ?? "";
  if (!/^\d{8,18}$/.test(normalized)) {
    throw validationError("请输入 8–18 位纯数字好友码。");
  }
  return normalized;
}
