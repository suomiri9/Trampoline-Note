// "Connect to Claude": a personal, read-only MCP endpoint the athlete adds to
// Claude as a custom connector, plus the signed-in endpoints the Settings page
// uses to make, check and remove that link.
//
//   POST   /api/mcp/:token          MCP (Streamable HTTP, JSON replies)
//   GET    /api/claude-connector    { connected, createdAt, lastUsedAt }
//   POST   /api/claude-connector    make/replace the link → { url } (shown once)
//   DELETE /api/claude-connector    remove the link

import type { Express, Request } from "express";
import { isAuthenticated, getUserId, getBaseUrl } from "../auth";
import { storage } from "../storage";
import { getWhoopDashboardDataCached, WhoopNotConnectedError } from "../whoop";
import { handleMcpBody } from "../claude-connector-mcp";
import { buildConnectorTools, type ConnectorSource } from "../claude-connector-tools";
import {
  getConnectorTokenStatus,
  revokeConnectorToken,
  rotateConnectorToken,
  userIdForConnectorToken,
} from "../claude-connector-tokens";

export function connectorSourceFor(userId: string): ConnectorSource {
  return {
    getNotes: () => storage.getNotes(userId),
    getSkills: () => storage.getSkills(userId),
    getRoutines: () => storage.getRoutines(userId),
    getScores: () => storage.getScores(userId),
    getTofSessions: () => storage.getTofSessions(userId),
    getExecutionSessions: () => storage.getExecutionSessions(userId),
    getWhoop: async (days) => {
      try {
        return await getWhoopDashboardDataCached(userId, days);
      } catch (err) {
        if (err instanceof WhoopNotConnectedError) return null;
        throw err;
      }
    },
  };
}

function connectorUrl(req: Request, token: string): string {
  return `${getBaseUrl(req)}/api/mcp/${token}`;
}

export function registerClaudeConnectorRoutes(app: Express): void {
  app.post("/api/mcp/:token", async (req, res) => {
    // Never cache, and never let the token-bearing URL leak via Referer.
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    try {
      const userId = await userIdForConnectorToken(String(req.params.token));
      if (!userId) {
        return res.status(404).json({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32001, message: "This Trampoline Note link is no longer valid. Make a new one in Settings." },
        });
      }
      const reply = await handleMcpBody(req.body, buildConnectorTools(connectorSourceFor(userId)));
      if (reply === null) return res.status(202).end();
      res.json(reply);
    } catch (err) {
      console.error("Claude connector error:", err);
      res.status(500).json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Internal error" } });
    }
  });

  // Stateless server: no server-to-client stream and no sessions to end.
  app.all("/api/mcp/:token", (_req, res) => {
    res.setHeader("Allow", "POST");
    res.status(405).end();
  });

  app.get("/api/claude-connector", isAuthenticated, async (req, res) => {
    try {
      res.json(await getConnectorTokenStatus(getUserId(req)));
    } catch (err) {
      console.error("Claude connector status error:", err);
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.post("/api/claude-connector", isAuthenticated, async (req, res) => {
    try {
      const token = await rotateConnectorToken(getUserId(req));
      res.setHeader("Cache-Control", "no-store");
      res.json({ url: connectorUrl(req, token) });
    } catch (err) {
      console.error("Claude connector create error:", err);
      res.status(500).json({ message: "Internal server error" });
    }
  });

  app.delete("/api/claude-connector", isAuthenticated, async (req, res) => {
    try {
      await revokeConnectorToken(getUserId(req));
      res.status(204).end();
    } catch (err) {
      console.error("Claude connector delete error:", err);
      res.status(500).json({ message: "Internal server error" });
    }
  });
}
