import { config } from "../config";
import { upstreamError, validationError } from "../errors";
import type { RequestScheduler } from "./rateLimiter";

const ASSET_KINDS = new Set(["jacket", "character", "trophy", "plate", "icon"]);

interface CachedAsset {
  buffer: Buffer;
  contentType: string;
  expiresAt: number;
}

export class AssetService {
  private readonly cache = new Map<string, CachedAsset>();
  private readonly maxEntries = 128;

  constructor(private readonly scheduler: RequestScheduler) {}

  async get(kind: string, rawId: string): Promise<{ buffer: Buffer; contentType: string }> {
    if (!ASSET_KINDS.has(kind) || !/^\d{1,12}$/.test(rawId)) {
      throw validationError("资源类型或资源 ID 无效。");
    }
    const key = `${kind}:${rawId}`;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      // Refresh insertion order for lightweight LRU behavior.
      this.cache.delete(key);
      this.cache.set(key, cached);
      return { buffer: cached.buffer, contentType: cached.contentType };
    }

    let response: Response;
    try {
      response = await this.scheduler.run(() =>
        fetch(`${config.lxns.assetsBaseUrl}/${kind}/${rawId}.png`, {
          headers: {
            Accept: "image/png,image/*;q=0.8",
            "User-Agent": "CHUNITHM-AnnualReport/0.1 (+LXNS assets)",
          },
          signal: AbortSignal.timeout(10_000),
        }),
      );
    } catch (error) {
      if (kind === "jacket") {
        return this.placeholder(kind, rawId, "timeout");
      }
      throw upstreamError("无法连接 LXNS 官方资源服务。", 502, error);
    }
    if (!response.ok) {
      if (kind === "jacket") {
        return this.placeholder(kind, rawId, response.status === 404 ? "missing" : "unavailable");
      }
      throw upstreamError(`LXNS 资源请求失败（HTTP ${response.status}）。`, 502);
    }
    const contentType = response.headers.get("content-type")?.split(";")[0] || "image/png";
    if (!contentType.startsWith("image/")) {
      throw upstreamError("LXNS 资源响应不是图片。", 502);
    }
    let buffer: Buffer;
    try {
      buffer = Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (kind === "jacket") {
        return this.placeholder(kind, rawId, "timeout");
      }
      throw upstreamError("读取 LXNS 官方资源响应时中断。", 502, error);
    }
    if (buffer.byteLength > 8 * 1024 * 1024) {
      throw upstreamError("LXNS 资源文件超出预期大小。", 502);
    }
    this.cache.set(key, { buffer, contentType, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
    while (this.cache.size > this.maxEntries) {
      const first = this.cache.keys().next().value as string | undefined;
      if (first) this.cache.delete(first);
    }
    return { buffer, contentType };
  }

  private placeholder(kind: string, rawId: string, reason: string): { buffer: Buffer; contentType: string } {
    const label = kind === "jacket" ? "NO ART" : kind.toUpperCase();
    const safeId = rawId.replace(/[^0-9A-Za-z_-]/g, "").slice(0, 12) || "?";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="720" viewBox="0 0 720 720">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="${reason === "invalid" ? "#421b4d" : "#0d3151"}"/>
          <stop offset="1" stop-color="#111329"/>
        </linearGradient>
        <radialGradient id="r" cx="50%" cy="45%" r="55%">
          <stop offset="0" stop-color="#54f4ff" stop-opacity=".32"/>
          <stop offset="1" stop-color="#54f4ff" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="720" height="720" fill="url(#g)"/>
      <rect width="720" height="720" fill="url(#r)"/>
      <g fill="none" stroke="#7df7ff" stroke-opacity=".55" stroke-width="3">
        <circle cx="360" cy="330" r="149"/><circle cx="360" cy="330" r="117"/>
        <path d="M100 510h520M100 548h520"/>
      </g>
      <g fill="#f5f8ff" font-family="Arial, sans-serif" text-anchor="middle">
        <text x="360" y="318" font-size="46" font-weight="800" letter-spacing="8">${label}</text>
        <text x="360" y="374" font-size="28" fill="#8ebdff" letter-spacing="4">ID ${safeId}</text>
      </g>
    </svg>`;
    return { buffer: Buffer.from(svg, "utf8"), contentType: "image/svg+xml; charset=utf-8" };
  }
}
