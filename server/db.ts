import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface CacheRow {
  value: string;
  expiresAt: number;
}

export interface OAuthStateRow {
  state: string;
  codeVerifier: string;
  redirectUri: string;
  createdAt: number;
  expiresAt: number;
}

export interface SessionRow {
  idHash: string;
  provider: string;
  accessToken: string;
  refreshToken: string | null;
  tokenType: string;
  scope: string | null;
  expiresAt: number;
  createdAt: number;
  updatedAt: number;
  lastUsedAt: number;
}

export class AppDatabase {
  readonly raw: DatabaseSync;

  constructor(databasePath: string) {
    if (databasePath !== ":memory:") {
      mkdirSync(path.dirname(databasePath), { recursive: true });
    }
    this.raw = new DatabaseSync(databasePath);
    this.raw.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    this.migrate();
  }

  private migrate(): void {
    this.raw.exec(`
      CREATE TABLE IF NOT EXISTS http_cache (
        cache_key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS oauth_states (
        state TEXT PRIMARY KEY,
        code_verifier TEXT NOT NULL,
        redirect_uri TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id_hash TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        access_token TEXT NOT NULL,
        refresh_token TEXT,
        token_type TEXT NOT NULL,
        scope TEXT,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        last_used_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_http_cache_expires ON http_cache(expires_at);
      CREATE INDEX IF NOT EXISTS idx_oauth_states_expires ON oauth_states(expires_at);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
    `);
  }

  getCache(key: string, now = Date.now(), allowExpired = false): CacheRow | null {
    const row = this.raw
      .prepare("SELECT value, expires_at FROM http_cache WHERE cache_key = ?")
      .get(key) as { value: string; expires_at: number } | undefined;
    if (!row) return null;
    if (!allowExpired && row.expires_at <= now) return null;
    return { value: row.value, expiresAt: row.expires_at };
  }

  setCache(key: string, value: string, ttlSeconds: number, now = Date.now()): void {
    const expiresAt = now + Math.max(0, ttlSeconds) * 1000;
    this.raw
      .prepare(
        `INSERT INTO http_cache(cache_key, value, expires_at, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET
           value = excluded.value,
           expires_at = excluded.expires_at,
           created_at = excluded.created_at`,
      )
      .run(key, value, expiresAt, now);
  }

  deleteCache(key: string): void {
    this.raw.prepare("DELETE FROM http_cache WHERE cache_key = ?").run(key);
  }

  saveOAuthState(state: OAuthStateRow): void {
    this.raw
      .prepare(
        `INSERT OR REPLACE INTO oauth_states
         (state, code_verifier, redirect_uri, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(state.state, state.codeVerifier, state.redirectUri, state.createdAt, state.expiresAt);
  }

  consumeOAuthState(state: string, now = Date.now()): OAuthStateRow | null {
    const row = this.raw
      .prepare(
        `SELECT state, code_verifier, redirect_uri, created_at, expires_at
         FROM oauth_states WHERE state = ?`,
      )
      .get(state) as
      | {
          state: string;
          code_verifier: string;
          redirect_uri: string;
          created_at: number;
          expires_at: number;
        }
      | undefined;
    this.raw.prepare("DELETE FROM oauth_states WHERE state = ?").run(state);
    if (!row || row.expires_at <= now) return null;
    return {
      state: row.state,
      codeVerifier: row.code_verifier,
      redirectUri: row.redirect_uri,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    };
  }

  saveSession(session: SessionRow): void {
    this.raw
      .prepare(
        `INSERT INTO sessions
         (id_hash, provider, access_token, refresh_token, token_type, scope, expires_at, created_at, updated_at, last_used_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id_hash) DO UPDATE SET
           provider = excluded.provider,
           access_token = excluded.access_token,
           refresh_token = excluded.refresh_token,
           token_type = excluded.token_type,
           scope = excluded.scope,
           expires_at = excluded.expires_at,
           updated_at = excluded.updated_at,
           last_used_at = excluded.last_used_at`,
      )
      .run(
        session.idHash,
        session.provider,
        session.accessToken,
        session.refreshToken,
        session.tokenType,
        session.scope,
        session.expiresAt,
        session.createdAt,
        session.updatedAt,
        session.lastUsedAt,
      );
  }

  getSession(idHash: string): SessionRow | null {
    const row = this.raw
      .prepare(
        `SELECT id_hash, provider, access_token, refresh_token, token_type, scope,
                expires_at, created_at, updated_at, last_used_at
         FROM sessions WHERE id_hash = ?`,
      )
      .get(idHash) as
      | {
          id_hash: string;
          provider: string;
          access_token: string;
          refresh_token: string | null;
          token_type: string;
          scope: string | null;
          expires_at: number;
          created_at: number;
          updated_at: number;
          last_used_at: number;
        }
      | undefined;
    if (!row) return null;
    return {
      idHash: row.id_hash,
      provider: row.provider,
      accessToken: row.access_token,
      refreshToken: row.refresh_token,
      tokenType: row.token_type,
      scope: row.scope,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lastUsedAt: row.last_used_at,
    };
  }

  touchSession(idHash: string, now = Date.now()): void {
    this.raw.prepare("UPDATE sessions SET last_used_at = ? WHERE id_hash = ?").run(now, idHash);
  }

  deleteSession(idHash: string): void {
    this.raw.prepare("DELETE FROM sessions WHERE id_hash = ?").run(idHash);
  }

  cleanup(now = Date.now()): void {
    this.raw.prepare("DELETE FROM http_cache WHERE expires_at <= ?").run(now);
    this.raw.prepare("DELETE FROM oauth_states WHERE expires_at <= ?").run(now);
    // Refresh tokens are valid for 30 days; keep sessions until then.
    this.raw.prepare("DELETE FROM sessions WHERE updated_at <= ?").run(now - 30 * 24 * 60 * 60 * 1000);
  }

  close(): void {
    this.raw.close();
  }
}
