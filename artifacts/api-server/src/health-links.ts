// Health hub data links that aren't WHOOP: Hevy (gym log, read with the
// athlete's own Hevy Pro API key) and Withings (scale, "Sign in with
// Withings" OAuth). Plus the hub's journal. Everything is per user, kept
// server-side only, and read-only towards Hevy and Withings.
//
// Tables are created on start (same pattern as claude-connector-tokens.ts):
//   hevy_links       one API key per user
//   withings_tokens  OAuth tokens per user (refresh tokens rotate on use)
//   health_journal   one row per user per day: ticked habits + note

import { sql } from "drizzle-orm";
import { db } from "./db";

export async function ensureHealthTables(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS hevy_links (
      user_id varchar PRIMARY KEY,
      api_key text NOT NULL,
      updated_at timestamp DEFAULT now() NOT NULL
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS withings_tokens (
      user_id varchar PRIMARY KEY,
      access_token text NOT NULL,
      refresh_token text NOT NULL,
      expires_at timestamp NOT NULL,
      updated_at timestamp DEFAULT now() NOT NULL
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS health_journal (
      user_id varchar NOT NULL,
      day varchar(10) NOT NULL,
      data jsonb NOT NULL,
      updated_at timestamp DEFAULT now() NOT NULL,
      PRIMARY KEY (user_id, day)
    )
  `);
}

type Row = Record<string, unknown>;
const rows = (r: { rows: unknown[] }) => r.rows as Row[];

// ── Hevy ────────────────────────────────────────────────────────────
const HEVY_API = "https://api.hevyapp.com/v1";

export class LinkApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "LinkApiError";
    this.status = status;
  }
}

async function hevyGet(apiKey: string, path: string): Promise<any> {
  const res = await fetch(`${HEVY_API}${path}`, { headers: { "api-key": apiKey, accept: "application/json" } });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) throw new LinkApiError(401, "Hevy didn't accept the API key.");
  if (!res.ok) throw new LinkApiError(502, `Hevy API error (${res.status}): ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

export async function getHevyKey(userId: string): Promise<string | null> {
  const r = rows(await db.execute(sql`SELECT api_key FROM hevy_links WHERE user_id = ${userId}`));
  return (r[0]?.api_key as string) ?? null;
}

/** Checks the key against Hevy before saving it. */
export async function setHevyKey(userId: string, apiKey: string): Promise<void> {
  await hevyGet(apiKey, "/workouts?page=1&pageSize=1");
  await db.execute(sql`
    INSERT INTO hevy_links (user_id, api_key, updated_at) VALUES (${userId}, ${apiKey}, now())
    ON CONFLICT (user_id) DO UPDATE SET api_key = EXCLUDED.api_key, updated_at = now()
  `);
  hevyCache.delete(userId);
}

export async function removeHevyKey(userId: string): Promise<void> {
  await db.execute(sql`DELETE FROM hevy_links WHERE user_id = ${userId}`);
  hevyCache.delete(userId);
}

export interface HevyData {
  workouts: unknown[];
  templates: { name: string; primary_muscle_group: string | null }[];
}

const hevyCache = new Map<string, { at: number; data: HevyData }>();
const templateCache = new Map<string, { at: number; byId: Map<string, string | null> }>();
const CACHE_MS = 5 * 60 * 1000;

/** Hevy workouts from the last `days` days (newest first) and the main muscle of each exercise done. */
export async function getHevyData(userId: string, days = 92): Promise<HevyData | null> {
  const key = await getHevyKey(userId);
  if (!key) return null;
  const hit = hevyCache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const cutoff = Date.now() - days * 864e5;
  const workouts: any[] = [];
  for (let page = 1; page <= 20; page++) {
    const body = await hevyGet(key, `/workouts?page=${page}&pageSize=10`);
    const got: any[] = body.workouts ?? [];
    workouts.push(...got);
    const last = got[got.length - 1];
    if (!got.length || page >= (body.page_count ?? 1) || (last && Date.parse(last.start_time) < cutoff)) break;
  }
  const recent = workouts.filter((w) => Date.parse(w.start_time) >= cutoff);
  // Main muscle per exercise template (the exercise library rarely changes: cache a day).
  let tc = templateCache.get(userId);
  if (!tc || Date.now() - tc.at > 24 * 3600 * 1000) {
    const byId = new Map<string, string | null>();
    for (let page = 1; page <= 20; page++) {
      const body = await hevyGet(key, `/exercise_templates?page=${page}&pageSize=100`);
      for (const t of body.exercise_templates ?? []) byId.set(String(t.id), t.primary_muscle_group ?? null);
      if (page >= (body.page_count ?? 1)) break;
    }
    tc = { at: Date.now(), byId };
    templateCache.set(userId, tc);
  }
  const names = new Map<string, string | null>();
  for (const w of recent) for (const e of w.exercises ?? []) {
    if (!names.has(e.title)) names.set(e.title, tc.byId.get(String(e.exercise_template_id)) ?? null);
  }
  const data: HevyData = {
    workouts: recent,
    templates: [...names].map(([name, primary_muscle_group]) => ({ name, primary_muscle_group })),
  };
  hevyCache.set(userId, { at: Date.now(), data });
  return data;
}

// ── Withings ────────────────────────────────────────────────────────
const WITHINGS_AUTH_URL = "https://account.withings.com/oauth2_user/authorize2";
const WITHINGS_TOKEN_URL = "https://wbsapi.withings.net/v2/oauth2";
const WITHINGS_MEASURE_URL = "https://wbsapi.withings.net/measure";

export function isWithingsConfigured(): boolean {
  return !!(process.env.WITHINGS_CLIENT_ID && process.env.WITHINGS_CLIENT_SECRET);
}

export function buildWithingsAuthUrl(redirectUri: string, state: string): string {
  const p = new URLSearchParams({
    response_type: "code",
    client_id: process.env.WITHINGS_CLIENT_ID!,
    scope: "user.metrics",
    redirect_uri: redirectUri,
    state,
  });
  return `${WITHINGS_AUTH_URL}?${p}`;
}

async function withingsToken(form: Record<string, string>): Promise<{ access_token: string; refresh_token: string; expires_in: number }> {
  const res = await fetch(WITHINGS_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      action: "requesttoken",
      client_id: process.env.WITHINGS_CLIENT_ID!,
      client_secret: process.env.WITHINGS_CLIENT_SECRET!,
      ...form,
    }).toString(),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok || body.status !== 0 || !body.body?.access_token) {
    throw new LinkApiError(502, `Withings token error (status ${body.status ?? res.status}).`);
  }
  return body.body;
}

async function saveWithingsToken(userId: string, t: { access_token: string; refresh_token: string; expires_in: number }) {
  const expires = new Date(Date.now() + t.expires_in * 1000);
  await db.execute(sql`
    INSERT INTO withings_tokens (user_id, access_token, refresh_token, expires_at, updated_at)
    VALUES (${userId}, ${t.access_token}, ${t.refresh_token}, ${expires}, now())
    ON CONFLICT (user_id) DO UPDATE SET access_token = EXCLUDED.access_token,
      refresh_token = EXCLUDED.refresh_token, expires_at = EXCLUDED.expires_at, updated_at = now()
  `);
}

export async function completeWithingsLink(userId: string, code: string, redirectUri: string): Promise<void> {
  const t = await withingsToken({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
  await saveWithingsToken(userId, t);
  withingsCache.delete(userId);
}

export async function disconnectWithings(userId: string): Promise<void> {
  await db.execute(sql`DELETE FROM withings_tokens WHERE user_id = ${userId}`);
  withingsCache.delete(userId);
}

export async function isWithingsLinked(userId: string): Promise<boolean> {
  return rows(await db.execute(sql`SELECT 1 FROM withings_tokens WHERE user_id = ${userId}`)).length > 0;
}

async function withingsAccessToken(userId: string): Promise<string | null> {
  const r = rows(await db.execute(sql`SELECT access_token, refresh_token, expires_at FROM withings_tokens WHERE user_id = ${userId}`))[0];
  if (!r) return null;
  if (new Date(r.expires_at as string).getTime() - Date.now() > 2 * 60 * 1000) return r.access_token as string;
  try {
    const t = await withingsToken({ grant_type: "refresh_token", refresh_token: r.refresh_token as string });
    await saveWithingsToken(userId, t);
    return t.access_token;
  } catch {
    // Refresh token no longer valid: the athlete has to sign in again.
    await disconnectWithings(userId);
    return null;
  }
}

const withingsCache = new Map<string, { at: number; data: { measurements: { date: string; weight_kg: number; fat_ratio: number | null }[] } }>();

/** Weigh-ins from the last `days` days. `date` is the scale's local time (yyyy-mm-ddThh:mm). */
export async function getWithingsData(userId: string, days = 400) {
  const token = await withingsAccessToken(userId);
  if (!token) return null;
  const hit = withingsCache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const measurements: { date: string; weight_kg: number; fat_ratio: number | null }[] = [];
  let offset: number | undefined;
  for (let i = 0; i < 10; i++) {
    const form: Record<string, string> = {
      action: "getmeas",
      meastypes: "1,6",
      category: "1",
      startdate: String(Math.floor(Date.now() / 1000) - days * 86400),
      enddate: String(Math.floor(Date.now() / 1000)),
    };
    if (offset) form.offset = String(offset);
    const res = await fetch(WITHINGS_MEASURE_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form).toString(),
    });
    const body: any = await res.json().catch(() => ({}));
    if (body.status !== 0) throw new LinkApiError(502, `Withings measure error (status ${body.status ?? res.status}).`);
    const tz: string = body.body?.timezone || "UTC";
    const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    for (const g of body.body?.measuregrps ?? []) {
      const val = (type: number) => {
        const m = (g.measures ?? []).find((x: any) => x.type === type);
        return m ? m.value * 10 ** m.unit : null;
      };
      const w = val(1);
      if (w == null) continue;
      const p = Object.fromEntries(fmt.formatToParts(new Date(g.date * 1000)).map((x) => [x.type, x.value]));
      measurements.push({ date: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`, weight_kg: Math.round(w * 100) / 100, fat_ratio: val(6) });
    }
    if (!body.body?.more) break;
    offset = body.body.offset;
  }
  const data = { measurements };
  withingsCache.set(userId, { at: Date.now(), data });
  return data;
}

// ── Journal ─────────────────────────────────────────────────────────
export const JOURNAL_KEYS = ["alcohol", "late_meal", "caffeine", "screens", "stress", "sore", "sick", "travel", "competition", "stretch", "hydrated", "nap"] as const;

export async function getJournal(userId: string): Promise<Record<string, unknown>[]> {
  const r = rows(await db.execute(sql`SELECT day, data FROM health_journal WHERE user_id = ${userId} ORDER BY day DESC LIMIT 400`));
  return r.map((x) => ({ ...(x.data as object), id: x.day as string }));
}

/** Validates and saves one day. Returns the stored row, or null if the input is invalid. */
export async function saveJournalDay(userId: string, day: string, input: unknown): Promise<Record<string, unknown> | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || typeof input !== "object" || input === null) return null;
  const src = input as Record<string, unknown>;
  const data: Record<string, unknown> = { at: new Date().toISOString() };
  for (const k of JOURNAL_KEYS) data[k] = src[k] === true;
  data.note = typeof src.note === "string" ? src.note.slice(0, 300) : "";
  await db.execute(sql`
    INSERT INTO health_journal (user_id, day, data, updated_at) VALUES (${userId}, ${day}, ${JSON.stringify(data)}::jsonb, now())
    ON CONFLICT (user_id, day) DO UPDATE SET data = EXCLUDED.data, updated_at = now()
  `);
  return { ...data, id: day };
}
