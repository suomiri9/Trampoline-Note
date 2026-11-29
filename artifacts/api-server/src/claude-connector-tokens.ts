// Personal "Connect to Claude" links. Each user can have ONE active connector
// token; the raw token only ever lives in the URL the user pastes into Claude
// (shown once, right after it's made). The database stores a SHA-256 hash,
// so a database leak can't be turned into working links. Making a new link
// replaces the old one, and "Disconnect" deletes it.

import crypto from "crypto";
import { sql } from "drizzle-orm";
import { db } from "./db";

// Creates the table on existing databases (same pattern as file-store.ts).
export async function ensureConnectorTokenTable(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS claude_connector_tokens (
      user_id varchar PRIMARY KEY,
      token_hash varchar NOT NULL UNIQUE,
      created_at timestamp DEFAULT now() NOT NULL,
      last_used_at timestamp
    )
  `);
}

export function hashConnectorToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

// 32 random bytes, URL-safe. Prefixed so it's recognisable if it ever leaks.
export function newConnectorToken(): string {
  return `tn_${crypto.randomBytes(32).toString("base64url")}`;
}

export function looksLikeConnectorToken(raw: unknown): raw is string {
  return typeof raw === "string" && /^tn_[A-Za-z0-9_-]{43}$/.test(raw);
}

/** Make (or replace) the user's connector token. Returns the RAW token. */
export async function rotateConnectorToken(userId: string): Promise<string> {
  const raw = newConnectorToken();
  const hash = hashConnectorToken(raw);
  await db.execute(sql`
    INSERT INTO claude_connector_tokens (user_id, token_hash, created_at, last_used_at)
    VALUES (${userId}, ${hash}, now(), NULL)
    ON CONFLICT (user_id) DO UPDATE
      SET token_hash = EXCLUDED.token_hash, created_at = now(), last_used_at = NULL
  `);
  return raw;
}

export async function revokeConnectorToken(userId: string): Promise<void> {
  await db.execute(sql`DELETE FROM claude_connector_tokens WHERE user_id = ${userId}`);
}

export async function getConnectorTokenStatus(
  userId: string,
): Promise<{ connected: boolean; createdAt: string | null; lastUsedAt: string | null }> {
  const result = await db.execute(sql`
    SELECT created_at, last_used_at FROM claude_connector_tokens WHERE user_id = ${userId}
  `);
  const row = result.rows[0] as { created_at?: Date | string; last_used_at?: Date | string | null } | undefined;
  if (!row) return { connected: false, createdAt: null, lastUsedAt: null };
  const iso = (v: Date | string | null | undefined) =>
    v == null ? null : v instanceof Date ? v.toISOString() : new Date(v).toISOString();
  return { connected: true, createdAt: iso(row.created_at), lastUsedAt: iso(row.last_used_at) };
}

/** The user a raw token belongs to, or null. Also stamps last_used_at. */
export async function userIdForConnectorToken(raw: string): Promise<string | null> {
  if (!looksLikeConnectorToken(raw)) return null;
  const result = await db.execute(sql`
    UPDATE claude_connector_tokens SET last_used_at = now()
    WHERE token_hash = ${hashConnectorToken(raw)}
    RETURNING user_id
  `);
  const row = result.rows[0] as { user_id?: string } | undefined;
  return row?.user_id ?? null;
}
