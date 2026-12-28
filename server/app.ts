import { existsSync } from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { config } from "./config";
import type { AppDatabase } from "./db";
import {
  AppError,
  authorizationError,
  errorToBody,
  isAppError,
  validationError,
} from "./errors";
import { AssetService } from "./services/assetService";
import {
  InMemoryRateLimiter,
  type RequestScheduler,
} from "./services/rateLimiter";
import { ReportService, normalizeFriendCode } from "./services/reportService";
import type { ReportSource } from "../shared/report";

const SESSION_COOKIE = "chunithm_report_session";

export function createApp(
  db: AppDatabase,
  scheduler: RequestScheduler,
): express.Express {
  const app = express();
  const reportService = new ReportService(db, scheduler);
  const assets = new AssetService(scheduler);
  const generalLimiter = new InMemoryRateLimiter(180, 60_000);
  const reportLimiter = new InMemoryRateLimiter(40, 60_000);
  const authLimiter = new InMemoryRateLimiter(20, 10 * 60_000);

  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);
  app.use(
    helmet({
      contentSecurityPolicy: config.isProduction
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", "data:", "blob:"],
              fontSrc: ["'self'", "data:"],
              connectSrc: ["'self'"],
              objectSrc: ["'none'"],
              frameAncestors: ["'none'"],
              baseUri: ["'self'"],
              formAction: ["'self'"],
            },
          }
        : false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: "same-origin" },
    }),
  );
  app.use(express.json({ limit: "32kb" }));
  app.use(express.urlencoded({ extended: false, limit: "16kb" }));

  app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    const limited = generalLimiter.consume(req.ip ?? "unknown");
    if (!limited.allowed) {
      res.setHeader("Retry-After", String(limited.retryAfter));
      res.status(429).json(
        errorToBody(
          new AppError({
            status: 429,
            code: "APP_RATE_LIMITED",
            category: "rate_limit",
            message: "请求过于频繁，请稍后再试。",
            retryAfter: limited.retryAfter,
          }),
        ),
      );
      return;
    }
    next();
  });

  app.get("/api/health", (_req, res) => {
    res.json({ success: true, data: reportService.health() });
  });

  app.get("/api/auth/session", (req, res) => {
    res.json({
      success: true,
      data: reportService.session(readCookie(req, SESSION_COOKIE)),
    });
  });

  app.get("/api/auth/oauth/start", (req, res, next) => {
    try {
      enforceLimit(authLimiter, req, res);
      const url = reportService.oauth.createAuthorizationUrl();
      res.redirect(302, url);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/auth/oauth/callback", async (req, res) => {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    try {
      enforceRateWithoutRequest(authLimiter, req, res);
      const cookieToken = await reportService.oauth.completeAuthorization(code, state);
      res.cookie(SESSION_COOKIE, cookieToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: config.publicUrl.startsWith("https://"),
        maxAge: 30 * 24 * 60 * 60 * 1000,
        path: "/",
      });
      res.redirect(302, `${config.publicUrl}/?auth=success`);
    } catch (error) {
      const message = isAppError(error) ? error.message : "OAuth 授权没有完成，请重试。";
      res.redirect(302, `${config.publicUrl}/?auth_error=${encodeURIComponent(message)}`);
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    const cookieToken = readCookie(req, SESSION_COOKIE);
    const session = reportService.oauth.getSession(cookieToken);
    if (session) db.deleteSession(session.idHash);
    res.clearCookie(SESSION_COOKIE, { path: "/" });
    res.json({ success: true, data: { authenticated: false } });
  });

  app.get("/api/report", async (req, res, next) => {
    try {
      enforceLimit(reportLimiter, req, res);
      const cookieToken = readCookie(req, SESSION_COOKIE);
      const requestedSource = typeof req.query.source === "string" ? req.query.source : undefined;
      const friendCode =
        typeof req.query.friendCode === "string" ? req.query.friendCode : undefined;
      const source = resolveSource(requestedSource, friendCode, cookieToken, reportService);
      const envelope = await reportService.getReport({
        source,
        friendCode,
        cookieToken,
        refresh: req.query.refresh === "1" || req.query.refresh === "true",
      });
      res.json({ success: true, data: envelope });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/report/refresh", async (req, res, next) => {
    try {
      enforceLimit(reportLimiter, req, res);
      const cookieToken = readCookie(req, SESSION_COOKIE);
      const body = req.body as Record<string, unknown>;
      const requestedSource = typeof body.source === "string" ? body.source : undefined;
      const friendCode = typeof body.friendCode === "string" ? body.friendCode : undefined;
      const source = resolveSource(requestedSource, friendCode, cookieToken, reportService);
      const envelope = await reportService.getReport({
        source,
        friendCode,
        cookieToken,
        refresh: true,
      });
      res.json({ success: true, data: envelope });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/report/demo", async (req, res, next) => {
    try {
      enforceLimit(reportLimiter, req, res);
      const envelope = await reportService.getReport({
        source: "demo",
        refresh: req.query.refresh === "1" || req.query.refresh === "true",
      });
      res.json({ success: true, data: envelope });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/assets/:kind/:id", async (req, res, next) => {
    try {
      const rawId = req.params.id.replace(/\.png$/i, "");
      const asset = await assets.get(req.params.kind, rawId);
      res.setHeader("Content-Type", asset.contentType);
      res.setHeader("Cache-Control", "public, max-age=86400, immutable");
      res.send(asset.buffer);
    } catch (error) {
      next(error);
    }
  });

  app.use("/api", (_req, _res, next) => {
    next(
      new AppError({
        status: 404,
        code: "API_NOT_FOUND",
        category: "not_found",
        message: "API 路径不存在。",
      }),
    );
  });

  if (config.isProduction) {
    const distPath = path.resolve(process.cwd(), "dist");
    if (existsSync(distPath)) {
      app.use(express.static(distPath, { index: false, maxAge: "1h" }));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    const appError = isAppError(error)
      ? error
      : new AppError({
          status: 500,
          code: "INTERNAL_ERROR",
          category: "internal",
          message: "服务内部发生错误，请稍后重试。",
          cause: error,
        });
    if (
      appError.status >= 500 &&
      (appError.category === "internal" || appError.category === "upstream")
    ) {
      console.error("[api] internal error", {
        code: appError.code,
        message: appError.message,
        cause: appError.cause instanceof Error ? appError.cause.message : undefined,
      });
    }
    if (appError.retryAfter !== undefined) {
      res.setHeader("Retry-After", String(appError.retryAfter));
    }
    res.status(appError.status).json(errorToBody(appError));
  });

  return app;
}

function resolveSource(
  requested: string | undefined,
  friendCode: string | undefined,
  cookieToken: string | null,
  reportService: ReportService,
): ReportSource {
  if (requested) {
    if (requested !== "oauth" && requested !== "developer" && requested !== "demo") {
      throw validationError("source 必须是 oauth、developer 或 demo。");
    }
    return requested;
  }
  if (reportService.oauth.getSession(cookieToken)) return "oauth";
  if (friendCode) {
    normalizeFriendCode(friendCode);
    return "developer";
  }
  throw authorizationError("请先通过 OAuth 连接，或使用开发者 API 模式输入好友码。");
}

function enforceLimit(limiter: InMemoryRateLimiter, req: Request, res: Response): void {
  enforceRateWithoutRequest(limiter, req, res);
}

function enforceRateWithoutRequest(limiter: InMemoryRateLimiter, req: Request, res: Response): void {
  const limited = limiter.consume(req.ip ?? "unknown");
  if (!limited.allowed) {
    res.setHeader("Retry-After", String(limited.retryAfter));
    throw new AppError({
      status: 429,
      code: "APP_RATE_LIMITED",
      category: "rate_limit",
      message: "请求过于频繁，请稍后再试。",
      retryAfter: limited.retryAfter,
    });
  }
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) {
      try {
        return decodeURIComponent(part.slice(separator + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}
