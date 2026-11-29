import { describe, expect, it } from "vitest";
import type { Skill, RoutineWithVersions, TofSession, NoteResponse, Score, ExecutionSession } from "@workspace/db";
import { handleMcpBody, handleMcpMessage } from "./claude-connector-mcp";
import { buildConnectorTools, type ConnectorSource } from "./claude-connector-tools";
import { looksLikeConnectorToken, newConnectorToken, hashConnectorToken } from "./claude-connector-tokens";

const skill = (id: number, name: string, code: string, difficulty: number, extra: Partial<Skill> = {}): Skill =>
  ({
    id, userId: "u1", name, code, difficulty, isDrill: 0, skillIds: null, sortOrder: null, archived: 0,
    parentSkillId: null, shape: null, sourceRoutineId: null, dictionaryEntryId: null, ...extra,
  }) as Skill;

const skills: Skill[] = [
  skill(1, "Straight jump", "SJ", 0),
  skill(2, "Rudy", "51/", 0.8),
  skill(3, "Barani", "41/", 0.6),
  skill(4, "Rudy to Barani", "RB", 0, { isDrill: 2, skillIds: [2, 3] }),
];

const routines: RoutineWithVersions[] = [
  {
    id: 10, userId: "u1", name: "Vol A", code: null, category: "vol", skillIds: [2, 3], archived: 0,
    createdAt: new Date("2026-01-01"),
    versions: [{ id: 1, skillIds: [3, 2], effectiveUntil: "2026-11-10" }],
  } as unknown as RoutineWithVersions,
];

const tof = (id: number, date: string, extra: Partial<TofSession>): TofSession =>
  ({ id, userId: "u1", date, routineId: null, skillId: null, skillIds: null, tofValues: [], preJumpTof: null, note: null, context: "practice", compName: null, ...extra }) as TofSession;

const tofSessions: TofSession[] = [
  tof(1, "2026-11-03", { skillId: 1, tofValues: [1.7, 1.78, 1.75] }),
  tof(2, "2026-11-05", { routineId: 10, tofValues: [1.6, 1.62] }),
  tof(3, "2026-11-20", { routineId: 10, tofValues: [1.61, 1.63], context: "comp", compName: "Nats" }),
  tof(4, "2026-11-21", { skillId: 4, tofValues: [1.5, 1.55] }),
];

const notes: NoteResponse[] = [
  {
    id: 7, userId: "u1", date: "2026-11-24", startTime: "09:00", endTime: "11:00", content: "Good day",
    skills: JSON.stringify([{ id: 2, reps: 3, note: "ToF 1.62" }, { id: -1 }, { id: 0, routineId: 10 }]),
    rating: 4, sleepScore: 80,
  } as NoteResponse,
];

function source(whoop: unknown | null = null): ConnectorSource {
  return {
    getNotes: async () => notes,
    getSkills: async () => skills,
    getRoutines: async () => routines,
    getScores: async () => [] as Score[],
    getTofSessions: async () => tofSessions,
    getExecutionSessions: async () => [] as ExecutionSession[],
    getWhoop: async () => whoop,
  };
}

async function call(name: string, args: Record<string, unknown> = {}, whoop: unknown | null = null) {
  const reply = await handleMcpMessage(
    { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
    buildConnectorTools(source(whoop)),
  );
  const result = reply?.result as { content: { text: string }[]; isError: boolean };
  return { isError: result.isError, data: result.isError ? result.content[0].text : JSON.parse(result.content[0].text) };
}

describe("MCP protocol", () => {
  const tools = buildConnectorTools(source());

  it("initializes with the client's protocol version when supported", async () => {
    const r = await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-03-26" } }, tools);
    expect(r?.result).toMatchObject({ protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "trampoline-note" } });
  });

  it("falls back to the latest version for unknown ones", async () => {
    const r = await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "1999-01-01" } }, tools);
    expect((r?.result as { protocolVersion: string }).protocolVersion).toBe("2025-06-18");
  });

  it("returns nothing for notifications", async () => {
    expect(await handleMcpBody({ jsonrpc: "2.0", method: "notifications/initialized" }, tools)).toBeNull();
  });

  it("lists only read-only tools", async () => {
    const r = await handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" }, tools);
    const list = (r?.result as { tools: { name: string; annotations: { readOnlyHint: boolean } }[] }).tools;
    expect(list.map((t) => t.name)).toContain("get_tof_sessions");
    expect(list.every((t) => t.annotations.readOnlyHint)).toBe(true);
  });

  it("rejects unknown methods, tools and malformed messages", async () => {
    expect((await handleMcpMessage({ jsonrpc: "2.0", id: 3, method: "resources/list" }, tools))?.error?.code).toBe(-32601);
    expect((await handleMcpMessage({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "delete_all" } }, tools))?.error?.code).toBe(-32602);
    expect((await handleMcpMessage({ hello: 1 }, tools))?.error?.code).toBe(-32600);
  });

  it("answers batches", async () => {
    const r = await handleMcpBody(
      [{ jsonrpc: "2.0", id: 1, method: "ping" }, { jsonrpc: "2.0", method: "notifications/initialized" }],
      tools,
    );
    expect(r).toEqual([{ jsonrpc: "2.0", id: 1, result: {} }]);
  });
});

describe("connector tools", () => {
  it("summarises a straight-jump test with total and highest", async () => {
    const { data } = await call("get_tof_sessions", { to: "2026-11-03" });
    expect(data.total).toBe(1);
    expect(data.sessions[0]).toMatchObject({ totalTof: 5.23, maxTof: 1.78, targetType: "skill (repeated attempts)" });
  });

  it("names each jump from the routine lineup in effect that day", async () => {
    const { data } = await call("get_tof_sessions", { from: "2026-11-05", to: "2026-11-20" });
    const early = data.sessions.find((s: { id: number }) => s.id === 2);
    const late = data.sessions.find((s: { id: number }) => s.id === 3);
    expect(early.jumps.map((j: { skill: string }) => j.skill)).toEqual(["Barani (41/)", "Rudy (51/)"]);
    expect(late.jumps.map((j: { skill: string }) => j.skill)).toEqual(["Rudy (51/)", "Barani (41/)"]);
  });

  it("filters by context and returns newest first", async () => {
    const comp = await call("get_tof_sessions", { context: "comp" });
    expect(comp.data.sessions.map((s: { id: number }) => s.id)).toEqual([3]);
    const all = await call("get_tof_sessions");
    expect(all.data.sessions.map((s: { id: number }) => s.id)).toEqual([4, 3, 2, 1]);
  });

  it("uses a connection's parts as positions", async () => {
    const { data } = await call("get_tof_sessions", { from: "2026-11-21" });
    expect(data.sessions[0].jumps.map((j: { skill: string }) => j.skill)).toEqual(["Rudy (51/)", "Barani (41/)"]);
  });

  it("keeps row notes on training notes", async () => {
    const { data } = await call("get_training_notes");
    expect(data.notes[0].rows[0]).toEqual({ items: ["Rudy (51/) ×3"], note: "ToF 1.62" });
    expect(data.notes[0].rows[1].items[0]).toBe("routine: Vol A [Rudy (51/), Barani (41/)]");
  });

  it("validates dates", async () => {
    const r = await call("get_tof_sessions", { from: "last week" });
    expect(r.isError).toBe(true);
  });

  it("reports WHOOP as not linked instead of failing", async () => {
    expect((await call("get_whoop")).data).toMatchObject({ connected: false });
    expect((await call("get_whoop", { days: 7 }, { recovery: [] })).data).toMatchObject({ connected: true, recovery: [] });
    expect((await call("get_whoop", { days: 5 })).isError).toBe(true);
  });

  it("gives an overview", async () => {
    const { data } = await call("get_overview");
    expect(data.tofSessions).toEqual({ count: 4, first: "2026-11-03", last: "2026-11-21" });
    expect(data.latestTof.id).toBe(4);
    expect(data.whoopLinked).toBe(false);
  });
});

describe("connector tokens", () => {
  it("makes unguessable, well-formed tokens and hashes them", () => {
    const a = newConnectorToken();
    const b = newConnectorToken();
    expect(a).not.toBe(b);
    expect(looksLikeConnectorToken(a)).toBe(true);
    expect(looksLikeConnectorToken("tn_short")).toBe(false);
    expect(hashConnectorToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashConnectorToken(a)).not.toContain(a);
  });
});
