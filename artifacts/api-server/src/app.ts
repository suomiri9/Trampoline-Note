import express, { type Express } from "express";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { setupAuth } from "./auth";
import { registerRoutes } from "./routes/routes";
import { appCors, isAppRequest } from "./app-client";
import { serveStatic } from "./static";
import { ensureFileStore } from "./file-store";
import { seedFigDictionary } from "./dictionary-fig-seed";
import { ensureConnectorTokenTable } from "./claude-connector-tokens";
import { registerClaudeConnectorRoutes } from "./routes/claude-connector";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
// trampolinenote.com is being retired. While it still points here, send
// people who open a page there to the same page on APP_BASE_URL, so bookmarks
// keep working. Only page loads move: API calls are left alone so nothing
// already in flight (a sign-in, a save) breaks.
const RETIRED_HOSTS = new Set(["trampolinenote.com", "www.trampolinenote.com"]);
app.use((req, res, next) => {
  if (!["GET", "HEAD"].includes(req.method) || req.path.startsWith("/api/")) return next();
  const host = (req.get("x-forwarded-host")?.split(",")[0] ?? req.get("host") ?? "")
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "");
  const target = process.env.APP_BASE_URL?.replace(/\/+$/, "");
  if (!RETIRED_HOSTS.has(host) || !target) return next();
  try {
    if (new URL(target).hostname === host) return next();
  } catch {
    return next();
  }
  res.redirect(301, `${target}${req.originalUrl}`);
});
app.use(appCors);
app.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (isAppRequest(req)) return next();
  // The Claude connector authenticates with the token in its URL, never with
  // the session cookie, so a cross-origin POST there can't ride a login.
  if (req.path.startsWith("/api/mcp/")) return next();
  const origin = req.get("origin");
  if (!origin) return next();
  const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
  const expectedHost = forwardedHost || req.get("host");
  try {
    if (expectedHost && new URL(origin).host === expectedHost) return next();
  } catch {
    // Invalid origins are rejected below.
  }
  res.status(403).json({ message: "Cross-origin request rejected" });
});
app.use(express.json({ limit: "20mb" }));
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

export async function initializeApp(): Promise<Express> {
  await ensureFileStore();
  await seedFigDictionary();
  await ensureConnectorTokenTable();
  await setupAuth(app);
  registerRoutes(app);
  registerClaudeConnectorRoutes(app);
  if (process.env["SERVE_STATIC"] === "true") {
    logger.info({ mounted: serveStatic(app) }, "Serving web app builds");
  }
  return app;
}
