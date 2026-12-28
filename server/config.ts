import { existsSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { isValidTimeZone } from "./utils/time";

loadDotEnv();

function loadDotEnv(): void {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!existsSync(envPath)) return;
  const contents = readFileSync(envPath, "utf8");
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator <= 0) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function integer(name: string, fallback: number, minimum = 0, maximum = Number.MAX_SAFE_INTEGER): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value >= minimum && value <= maximum ? value : fallback;
}

function stringValue(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value || fallback;
}

function optionalValue(name: string): string | null {
  const value = process.env[name]?.trim();
  return value || null;
}

function parseVersionList(raw: string | undefined): number[] {
  const parsed = (raw ?? "24000")
    .split(",")
    .map((item) => Number.parseInt(item.trim(), 10))
    .filter((value) => Number.isFinite(value) && value > 0);
  return parsed.length > 0 ? [...new Set(parsed)] : [24000];
}

const env = process.env;
const reportYear = integer("REPORT_YEAR", 2026, 2024, 2100);
const timezone = stringValue("REPORT_TIMEZONE", "Asia/Shanghai");
if (!isValidTimeZone(timezone)) {
  throw new Error(`Invalid REPORT_TIMEZONE: ${timezone}`);
}

const secretFromEnv = optionalValue("SESSION_SECRET");
const sessionSecret = secretFromEnv ?? randomBytes(48).toString("base64url");
const port = integer("PORT", 8787, 1, 65535);
const host = stringValue("HOST", "127.0.0.1");
const baseUrl = stringValue("LXNS_BASE_URL", "https://maimai.lxns.net/api/v0").replace(/\/+$/, "");
const assetsBaseUrl = stringValue("LXNS_ASSETS_BASE_URL", "https://assets2.lxns.net/chunithm").replace(
  /\/+$/,
  "",
);

export const config = {
  env: stringValue("NODE_ENV", "development"),
  isProduction: env.NODE_ENV === "production",
  host,
  port,
  trustProxy: env.TRUST_PROXY === "true" || env.TRUST_PROXY === "1" ? 1 : false,
  publicUrl: stringValue("PUBLIC_URL", "http://localhost:5173").replace(/\/+$/, ""),
  reportYear,
  timezone,
  databasePath: path.resolve(process.cwd(), stringValue("DATABASE_PATH", "./data/annual-report.sqlite")),
  sessionSecret,
  sessionSecretWasGenerated: secretFromEnv === null,
  lxns: {
    baseUrl,
    assetsBaseUrl,
    developerApiKey: optionalValue("LXNS_DEVELOPER_API_KEY"),
    minRequestIntervalMs: integer("LXNS_MIN_REQUEST_INTERVAL_MS", 225, 50, 10_000),
    trendVersions: parseVersionList(env.TREND_VERSIONS),
  },
  oauth: {
    clientId: optionalValue("OAUTH_CLIENT_ID"),
    clientSecret: optionalValue("OAUTH_CLIENT_SECRET"),
    redirectUri: optionalValue("OAUTH_REDIRECT_URI") ?? `http://localhost:${port}/api/auth/oauth/callback`,
    scopes: stringValue("OAUTH_SCOPES", "read_player read_user_profile openid profile")
      .split(/\s+/)
      .filter(Boolean),
    authorizeUrl: stringValue("OAUTH_AUTHORIZE_URL", "https://maimai.lxns.net/oauth/authorize"),
    tokenUrl: stringValue("OAUTH_TOKEN_URL", "https://maimai.lxns.net/api/v0/oauth/token"),
  },
  cacheTtl: {
    player: integer("CACHE_TTL_PLAYER", 180, 0, 86_400),
    scores: integer("CACHE_TTL_SCORES", 300, 0, 86_400),
    history: integer("CACHE_TTL_HISTORY", 86_400, 0, 604_800),
    songs: integer("CACHE_TTL_SONGS", 86_400, 0, 2_592_000),
    heatmap: integer("CACHE_TTL_HEATMAP", 900, 0, 604_800),
    trend: integer("CACHE_TTL_TREND", 900, 0, 604_800),
  },
  historySampleSize: integer("HISTORY_SAMPLE_SIZE", 16, 0, 64),
  historyFullScan: (env.HISTORY_FULL_SCAN ?? "true").toLowerCase() !== "false",
} as const;

export type AppConfig = typeof config;
