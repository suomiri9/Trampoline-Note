// The Health hub: one read for everything its pages show, the journal, and
// linking Hevy (API key) and Withings (OAuth).
//
//   GET    /api/health/data            everything the hub needs (see below)
//   GET    /api/health/links           { whoop, hevy, withings: { linked, configured } }
//   PUT    /api/health/journal/:day    save one journal day
//   POST   /api/hevy/key               { apiKey } → checks it with Hevy, then saves
//   DELETE /api/hevy/key
//   GET    /api/withings/auth          start "Sign in with Withings"
//   GET    /api/withings/callback
//   POST   /api/withings/disconnect

import crypto from "crypto";
import type { Express, Request } from "express";
import { isAuthenticated, getUserId, getBaseUrl } from "../auth";
import { APP_ORIGIN } from "../app-client";
import { buildConnectorTools } from "../claude-connector-tools";
import { connectorSourceFor } from "./claude-connector";
import { isWhoopLinked } from "../whoop";
import {
  LinkApiError,
  buildWithingsAuthUrl,
  completeWithingsLink,
  disconnectWithings,
  getHevyData,
  getHevyKey,
  getJournal,
  getWithingsData,
  isWithingsConfigured,
  isWithingsLinked,
  removeHevyKey,
  saveJournalDay,
  setHevyKey,
} from "../health-links";

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export function registerHealthHubRoutes(app: Express): void {
  app.get("/api/health/data", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const tools = new Map(buildConnectorTools(connectorSourceFor(userId)).map((t) => [t.name, t]));
    const run = (name: string, args: Record<string, unknown>) => tools.get(name)!.run(args);
    const errors: Record<string, string> = {};
    const safe = async <T>(key: string, p: Promise<T>): Promise<T | null> => {
      try {
        return await p;
      } catch (err) {
        errors[key] = err instanceof Error ? err.message : "failed";
        return null;
      }
    };
    const from = isoDay(new Date(Date.now() - 92 * 864e5));
    const [whoop, notes, scores, skills, hevy, withings, journal] = await Promise.all([
      safe("whoop", run("get_whoop", { days: 180 })),
      safe("notes", run("get_training_notes", { from, limit: 200 })),
      safe("scores", run("get_scores", { limit: 300 })),
      safe("skills", run("get_skill_library", {})),
      safe("hevy", getHevyData(userId)),
      safe("withings", getWithingsData(userId)),
      safe("journal", getJournal(userId)),
    ]);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      whoop,
      notes,
      scores,
      skills,
      // null = not linked
      hevy,
      withings,
      journal,
      errors,
    });
  });

  app.get("/api/health/links", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    try {
      const [whoop, hevy, withings] = await Promise.all([isWhoopLinked(userId), getHevyKey(userId), isWithingsLinked(userId)]);
      res.json({ whoop, hevy: !!hevy, withings: { linked: withings, configured: isWithingsConfigured() } });
    } catch {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.put("/api/health/journal/:day", isAuthenticated, async (req, res) => {
    try {
      const row = await saveJournalDay(getUserId(req), String(req.params.day), req.body);
      if (!row) return res.status(400).json({ message: "Invalid journal entry" });
      res.json(row);
    } catch {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post("/api/hevy/key", isAuthenticated, async (req, res) => {
    const apiKey = typeof req.body?.apiKey === "string" ? req.body.apiKey.trim() : "";
    if (!/^[A-Za-z0-9-]{16,100}$/.test(apiKey)) return res.status(400).json({ message: "That doesn't look like a Hevy API key." });
    try {
      await setHevyKey(getUserId(req), apiKey);
      res.status(204).end();
    } catch (err) {
      if (err instanceof LinkApiError && err.status === 401) return res.status(400).json({ message: err.message });
      res.status(502).json({ message: "Couldn't reach Hevy. Try again in a minute." });
    }
  });

  app.delete("/api/hevy/key", isAuthenticated, async (req, res) => {
    try {
      await removeHevyKey(getUserId(req));
      res.status(204).end();
    } catch {
      res.status(500).json({ message: "Internal server error" });
    }
  });

  // Same set-up as WHOOP: the iOS app's session lives on APP_API_ORIGIN, so a
  // sign-in started there must come back there. Register both callback URLs
  // with Withings.
  const redirectUri = (req: Request) => {
    const appOrigin = process.env.APP_API_ORIGIN?.replace(/\/+$/, "");
    const base = req.session.withingsReturnToApp && appOrigin ? appOrigin : getBaseUrl(req);
    return `${base}/api/withings/callback`;
  };
  const resultUrl = (req: Request, result: string) =>
    `${req.session.withingsReturnToApp ? APP_ORIGIN : ""}/health?withings=${result}`;

  app.get("/api/withings/auth", isAuthenticated, (req, res) => {
    req.session.withingsReturnToApp = typeof req.query.app_token === "string";
    if (!isWithingsConfigured()) return res.redirect(resultUrl(req, "not_configured"));
    const state = crypto.randomBytes(16).toString("hex");
    req.session.withingsOauthState = { value: state, expiresAt: Date.now() + 10 * 60 * 1000 };
    req.session.save(() => res.redirect(buildWithingsAuthUrl(redirectUri(req), state)));
  });

  app.get("/api/withings/callback", isAuthenticated, async (req, res) => {
    const expected = req.session.withingsOauthState;
    req.session.withingsOauthState = undefined;
    const { code, state, error } = req.query as Record<string, string | undefined>;
    if (error) return res.redirect(resultUrl(req, "denied"));
    if (!code || !state || !expected || expected.value !== state || Date.now() > expected.expiresAt) {
      return res.redirect(resultUrl(req, "state_mismatch"));
    }
    try {
      await completeWithingsLink(getUserId(req), code, redirectUri(req));
      res.redirect(resultUrl(req, "connected"));
    } catch (err) {
      console.error("Withings link error:", err);
      res.redirect(resultUrl(req, "link_failed"));
    }
  });

  app.post("/api/withings/disconnect", isAuthenticated, async (req, res) => {
    try {
      await disconnectWithings(getUserId(req));
      res.status(204).end();
    } catch {
      res.status(500).json({ message: "Internal server error" });
    }
  });
}
