import { describe, expect, it } from "vitest";
import {
  decryptText,
  encryptText,
  pkceChallenge,
  randomToken,
  safeEqual,
} from "../server/security/crypto";
import { InMemoryRateLimiter } from "../server/services/rateLimiter";

describe("安全基础设施", () => {
  it("AES-256-GCM 加密可逆且密文被篡改时失败", () => {
    const secret = randomToken(48);
    const plain = "refresh-token-sensitive-value";
    const encrypted = encryptText(plain, secret);
    expect(encrypted).not.toContain(plain);
    expect(decryptText(encrypted, secret)).toBe(plain);
    expect(() => decryptText(`${encrypted}x`, secret)).toThrow();
  });

  it("PKCE S256 符合 RFC 7636 测试向量", () => {
    expect(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
    expect(safeEqual(randomToken(), randomToken())).toBe(false);
  });

  it("入站限流按窗口拒绝超额请求", () => {
    const limiter = new InMemoryRateLimiter(2, 1000);
    expect(limiter.consume("ip", 100).allowed).toBe(true);
    expect(limiter.consume("ip", 101).allowed).toBe(true);
    expect(limiter.consume("ip", 102)).toMatchObject({ allowed: false, retryAfter: 1 });
    expect(limiter.consume("ip", 1101).allowed).toBe(true);
  });
});
