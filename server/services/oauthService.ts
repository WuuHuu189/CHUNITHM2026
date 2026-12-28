import { config } from "../config";
import type { AppDatabase, SessionRow } from "../db";
import { authorizationError, configError, upstreamError } from "../errors";
import {
  decryptText,
  encryptText,
  pkceChallenge,
  randomToken,
  sha256,
} from "../security/crypto";

export interface OAuthTokenSet {
  accessToken: string;
  refreshToken: string | null;
  tokenType: string;
  scope: string | null;
  expiresIn: number;
}

export interface OAuthSessionSummary {
  authenticated: boolean;
  source: "oauth" | null;
  scope: string | null;
  expiresAt: string | null;
  canRefresh: boolean;
}

export class OAuthService {
  private readonly refreshes = new Map<string, Promise<SessionRow>>();

  constructor(private readonly db: AppDatabase) {}

  isConfigured(): boolean {
    return Boolean(config.oauth.clientId);
  }

  createAuthorizationUrl(): string {
    if (!config.oauth.clientId) {
      throw configError(
        "OAuth 尚未配置。请在服务端 .env 设置 OAUTH_CLIENT_ID、OAUTH_REDIRECT_URI，并在 LXNS 开发者面板登记同一回调地址。",
        "OAUTH_NOT_CONFIGURED",
      );
    }
    const state = randomToken(32);
    const verifier = randomToken(64);
    const now = Date.now();
    this.db.saveOAuthState({
      state,
      codeVerifier: verifier,
      redirectUri: config.oauth.redirectUri,
      createdAt: now,
      expiresAt: now + 10 * 60 * 1000,
    });
    const url = new URL(config.oauth.authorizeUrl);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", config.oauth.clientId);
    url.searchParams.set("redirect_uri", config.oauth.redirectUri);
    url.searchParams.set("scope", config.oauth.scopes.join(" "));
    url.searchParams.set("state", state);
    url.searchParams.set("code_challenge", pkceChallenge(verifier));
    url.searchParams.set("code_challenge_method", "S256");
    return url.toString();
  }

  async completeAuthorization(code: string, state: string): Promise<string> {
    if (!config.oauth.clientId) throw configError("OAuth 尚未配置。", "OAUTH_NOT_CONFIGURED");
    if (!code || !state) throw authorizationError("OAuth 回调缺少 code 或 state。");
    const saved = this.db.consumeOAuthState(state);
    if (!saved) {
      throw authorizationError("OAuth state 无效或已过期，请重新发起授权。");
    }
    const tokenSet = await this.exchangeToken({
      client_id: config.oauth.clientId,
      ...(config.oauth.clientSecret ? { client_secret: config.oauth.clientSecret } : {}),
      grant_type: "authorization_code",
      code,
      redirect_uri: saved.redirectUri,
      code_verifier: saved.codeVerifier,
    });
    return this.createSession(tokenSet);
  }

  /**
   * Returns an opaque cookie token. Only its hash is stored in SQLite, and tokens
   * are AES-256-GCM encrypted at rest.
   */
  private createSession(tokens: OAuthTokenSet): string {
    const cookieToken = randomToken(32);
    const idHash = sha256(cookieToken);
    const now = Date.now();
    this.db.saveSession({
      idHash,
      provider: "oauth",
      accessToken: encryptText(tokens.accessToken, config.sessionSecret),
      refreshToken: tokens.refreshToken
        ? encryptText(tokens.refreshToken, config.sessionSecret)
        : null,
      tokenType: tokens.tokenType,
      scope: tokens.scope,
      expiresAt: now + tokens.expiresIn * 1000,
      createdAt: now,
      updatedAt: now,
      lastUsedAt: now,
    });
    return cookieToken;
  }

  getSession(cookieToken: string | null): SessionRow | null {
    if (!cookieToken) return null;
    const session = this.db.getSession(sha256(cookieToken));
    if (!session) return null;
    const maxIdle = 30 * 24 * 60 * 60 * 1000;
    if (session.updatedAt <= Date.now() - maxIdle) {
      this.db.deleteSession(session.idHash);
      return null;
    }
    return session;
  }

  getSummary(cookieToken: string | null): OAuthSessionSummary {
    const session = this.getSession(cookieToken);
    if (!session) {
      return {
        authenticated: false,
        source: null,
        scope: null,
        expiresAt: null,
        canRefresh: false,
      };
    }
    return {
      authenticated: true,
      source: "oauth",
      scope: session.scope,
      expiresAt: new Date(session.expiresAt).toISOString(),
      canRefresh: Boolean(session.refreshToken),
    };
  }

  async getAccessToken(cookieToken: string, forceRefresh = false): Promise<string> {
    const session = this.getSession(cookieToken);
    if (!session) {
      throw authorizationError("OAuth 会话不存在或已失效，请重新连接 LXNS。");
    }
    if (!forceRefresh && session.expiresAt > Date.now() + 30_000) {
      this.db.touchSession(session.idHash);
      return decryptText(session.accessToken, config.sessionSecret);
    }

    let pending = this.refreshes.get(session.idHash);
    if (!pending) {
      pending = this.refreshSession(session).finally(() => {
        this.refreshes.delete(session.idHash);
      });
      this.refreshes.set(session.idHash, pending);
    }
    const refreshed = await pending;
    return decryptText(refreshed.accessToken, config.sessionSecret);
  }

  /**
   * Cache scope is derived from the official issuer + subject, not the browser
   * session. Re-authorizing the same LXNS account can therefore reuse cached
   * score history without sharing cache entries with another account.
   */
  async getAccountCacheScope(cookieToken: string): Promise<string> {
    const token = await this.getAccessToken(cookieToken);
    try {
      const payload = JSON.parse(
        Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"),
      ) as { iss?: unknown; sub?: unknown };
      const issuer = typeof payload.iss === "string" ? payload.iss : "";
      const subject = typeof payload.sub === "string" ? payload.sub : "";
      if (subject) return `account:${sha256(`${issuer}|${subject}`).slice(0, 32)}`;
    } catch {
      // Fall back to the opaque browser session hash if the token has no readable subject.
    }
    return `session:${sha256(cookieToken).slice(0, 32)}`;
  }

  private async refreshSession(session: SessionRow): Promise<SessionRow> {
    if (!session.refreshToken || !config.oauth.clientId) {
      this.db.deleteSession(session.idHash);
      throw authorizationError("OAuth 访问令牌已过期，且无可用的刷新令牌，请重新连接 LXNS。");
    }
    const refreshToken = decryptText(session.refreshToken, config.sessionSecret);
    let tokens: OAuthTokenSet;
    try {
      tokens = await this.exchangeToken({
        client_id: config.oauth.clientId,
        ...(config.oauth.clientSecret ? { client_secret: config.oauth.clientSecret } : {}),
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      });
    } catch (error) {
      // invalid_grant means the rotating refresh token is no longer usable.
      this.db.deleteSession(session.idHash);
      throw error;
    }

    const now = Date.now();
    const updated: SessionRow = {
      ...session,
      accessToken: encryptText(tokens.accessToken, config.sessionSecret),
      // Some servers may not rotate refresh tokens; preserve the prior one only when omitted.
      refreshToken: tokens.refreshToken
        ? encryptText(tokens.refreshToken, config.sessionSecret)
        : session.refreshToken,
      tokenType: tokens.tokenType,
      scope: tokens.scope ?? session.scope,
      expiresAt: now + tokens.expiresIn * 1000,
      updatedAt: now,
      lastUsedAt: now,
    };
    this.db.saveSession(updated);
    return updated;
  }

  private async exchangeToken(parameters: Record<string, string>): Promise<OAuthTokenSet> {
    let response: Response;
    try {
      response = await fetch(config.oauth.tokenUrl, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "User-Agent": "CHUNITHM-AnnualReport/0.1 (+LXNS OAuth)",
        },
        body: JSON.stringify(parameters),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      throw upstreamError("无法连接 LXNS OAuth 令牌端点，请稍后重试。", 502, error);
    }

    let body: Record<string, unknown>;
    try {
      body = (await response.json()) as Record<string, unknown>;
    } catch (error) {
      throw upstreamError("LXNS OAuth 返回了无法解析的响应。", 502, error);
    }

    if (!response.ok || typeof body.error === "string") {
      const description =
        typeof body.error_description === "string"
          ? body.error_description
          : typeof body.error === "string"
            ? body.error
            : `HTTP ${response.status}`;
      if (
        body.error === "invalid_grant" ||
        body.error === "invalid_client" ||
        response.status === 400 ||
        response.status === 401
      ) {
        throw authorizationError(`OAuth 授权失败：${description}`);
      }
      throw upstreamError(`LXNS OAuth 暂时不可用：${description}`, 502);
    }

    if (typeof body.access_token !== "string" || body.access_token.length === 0) {
      throw upstreamError("LXNS OAuth 响应缺少 access_token。", 502);
    }
    const expiresIn =
      typeof body.expires_in === "number" && Number.isFinite(body.expires_in)
        ? Math.max(60, body.expires_in)
        : 900;
    return {
      accessToken: body.access_token,
      refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : null,
      tokenType: typeof body.token_type === "string" ? body.token_type : "Bearer",
      scope: typeof body.scope === "string" ? body.scope : null,
      expiresIn,
    };
  }
}
