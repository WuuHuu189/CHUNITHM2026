import { accessSync, constants, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const errors = [];
const warnings = [];
const env = process.env;

function fail(message) {
  errors.push(message);
}

function warn(message) {
  warnings.push(message);
}

function looksLikePlaceholder(value) {
  return /example\.com|替换|your[-_]|changeme|placeholder/i.test(value ?? "");
}

function parseHttpsUrl(name) {
  const raw = env[name]?.trim() ?? "";
  if (!raw) {
    fail(`${name} 未设置`);
    return null;
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    fail(`${name} 不是合法 URL`);
    return null;
  }
  if (url.protocol !== "https:") {
    fail(`${name} 必须使用公网 HTTPS`);
  }
  if (looksLikePlaceholder(raw)) {
    fail(`${name} 仍是示例域名`);
  }
  return url;
}

if (env.NODE_ENV !== "production") {
  fail("NODE_ENV 必须为 production");
}

const secret = env.SESSION_SECRET?.trim() ?? "";
if (secret.length < 32) {
  fail("SESSION_SECRET 至少需要 32 个字符");
} else if (looksLikePlaceholder(secret) || /^(.)\1+$/.test(secret)) {
  fail("SESSION_SECRET 仍是示例值或重复字符");
}

const publicUrl = parseHttpsUrl("PUBLIC_URL");
const redirectUrl = parseHttpsUrl("OAUTH_REDIRECT_URI");

if (publicUrl && redirectUrl) {
  if (redirectUrl.origin !== publicUrl.origin) {
    fail("OAUTH_REDIRECT_URI 必须与 PUBLIC_URL 使用相同域名和端口");
  }
  const publicPath = publicUrl.pathname.replace(/\/+$/, "") || "/";
  if (publicPath !== "/") {
    fail("当前单站点部署要求 PUBLIC_URL 不带子路径");
  }
  if (redirectUrl.pathname !== "/api/auth/oauth/callback") {
    fail("OAUTH_REDIRECT_URI 的路径必须为 /api/auth/oauth/callback");
  }
}

const clientId = env.OAUTH_CLIENT_ID?.trim() ?? "";
if (!clientId) {
  fail("OAUTH_CLIENT_ID 未设置；公开授权登录需要 OAuth 应用");
} else if (looksLikePlaceholder(clientId)) {
  fail("OAUTH_CLIENT_ID 仍是示例值");
}

const scopes = (env.OAUTH_SCOPES ?? "").split(/\s+/).filter(Boolean);
for (const requiredScope of ["read_player", "read_user_profile", "openid", "profile"]) {
  if (!scopes.includes(requiredScope)) {
    fail(`OAUTH_SCOPES 必须包含 ${requiredScope}`);
  }
}

if (!["1", "true"].includes((env.TRUST_PROXY ?? "").toLowerCase())) {
  fail("公网 HTTPS 反向代理部署需要 TRUST_PROXY=true，限流才能识别真实访客 IP");
}

const publicHost = publicUrl?.hostname;
const appDomain = env.APP_DOMAIN?.trim();
if (appDomain && publicHost && appDomain !== publicHost) {
  fail("APP_DOMAIN 必须与 PUBLIC_URL 的主机名一致");
}

const host = env.HOST?.trim() ?? "";
if (host && !["0.0.0.0", "::"].includes(host)) {
  warn("HOST 不是容器通配监听地址；请确认反向代理能够访问后端端口");
}

if (env.VALIDATE_DATA_DIR === "true" || env.DATABASE_PATH?.startsWith("/app/data")) {
  const databasePath = env.DATABASE_PATH || "/app/data/annual-report.sqlite";
  const directory = path.dirname(databasePath);
  try {
    if (!existsSync(directory)) mkdirSync(directory, { recursive: true });
    accessSync(directory, constants.W_OK | constants.R_OK);
  } catch {
    if (env.VALIDATE_DATA_DIR === "true") {
      fail(`DATABASE_PATH 目录不可读写：${directory}`);
    }
  }
}

for (const warning of warnings) console.warn(`[preflight][warn] ${warning}`);
if (errors.length > 0) {
  console.error("[preflight] 生产环境检查未通过：");
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      publicOrigin: publicUrl.origin,
      oauthCallback: redirectUrl.href,
      scopes,
      reportYear: env.REPORT_YEAR ?? "2026",
      timezone: env.REPORT_TIMEZONE ?? "Asia/Shanghai",
    },
    null,
    2,
  ),
);
