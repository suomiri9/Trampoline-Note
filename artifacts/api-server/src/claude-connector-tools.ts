// The tools the Claude connector offers. Each one reads the athlete's own
// data through a ConnectorSource (storage + WHOOP in production, fakes in
// tests) and returns compact JSON with skill ids resolved to names, so Claude
// never has to join tables itself.

import type { Skill, RoutineWithVersions, Score, TofSession, ExecutionSession, NoteResponse } from "@workspace/db";
import { parseNoteSkills, type SkillItem } from "@shared/dd";
import { lineupOnDate } from "@shared/routine-versions";
import type { ToolDef } from "./claude-connector-mcp";

export interface ConnectorSource {
  getNotes(): Promise<NoteResponse[]>;
  getSkills(): Promise<Skill[]>;
  getRoutines(): Promise<RoutineWithVersions[]>;
  getScores(): Promise<Score[]>;
  getTofSessions(): Promise<TofSession[]>;
  getExecutionSessions(): Promise<ExecutionSession[]>;
  /** Resolves null when WHOOP isn't linked. */
  getWhoop(days: 7 | 30 | 90 | 180): Promise<unknown | null>;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function dayArg(args: Record<string, unknown>, key: string): string | null {
  const v = args[key];
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string" || !DAY.test(v)) throw new Error(`${key} must be a yyyy-mm-dd date`);
  return v;
}

function limitArg(args: Record<string, unknown>, fallback: number, max: number): number {
  const v = args["limit"];
  if (v === undefined || v === null) return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 1) throw new Error("limit must be a positive number");
  return Math.min(Math.floor(n), max);
}

/** Keep rows whose date is within [from, to] (inclusive), newest first. */
export function inRange<T extends { date: string }>(rows: T[], from: string | null, to: string | null): T[] {
  return rows
    .filter((r) => {
      const d = String(r.date).slice(0, 10);
      return (!from || d >= from) && (!to || d <= to);
    })
    .sort((a, b) => (String(a.date) < String(b.date) ? 1 : String(a.date) > String(b.date) ? -1 : 0));
}

const round = (n: number, dp = 3) => Math.round(n * 10 ** dp) / 10 ** dp;

const rangeSchema = {
  from: { type: "string", description: "First day to include, yyyy-mm-dd (optional)" },
  to: { type: "string", description: "Last day to include, yyyy-mm-dd (optional)" },
};

interface Lookup {
  skill(id: number | null | undefined): Skill | undefined;
  label(id: number | null | undefined): string;
  routine(id: number | null | undefined): RoutineWithVersions | undefined;
}

function makeLookup(skills: Skill[], routines: RoutineWithVersions[]): Lookup {
  const sMap = new Map(skills.map((s) => [s.id, s]));
  const rMap = new Map(routines.map((r) => [r.id, r]));
  return {
    skill: (id) => (id == null ? undefined : sMap.get(id)),
    label: (id) => {
      const s = id == null ? undefined : sMap.get(id);
      return s ? (s.code && s.code !== s.name ? `${s.name} (${s.code})` : s.name) : `skill #${id}`;
    },
    routine: (id) => (id == null ? undefined : rMap.get(id)),
  };
}

const ITEM_TYPE = ["skill", "drill", "connection", "routine part"];

/** Target name and the skill performed at each position, for ToF/execution sessions. */
export function describeTarget(
  s: { date: string; routineId: number | null; skillId: number | null; skillIds: number[] | null },
  lk: Lookup,
): { target: string; targetType: string; positions: number[] | null } {
  if (s.routineId != null) {
    const r = lk.routine(s.routineId);
    if (!r) return { target: `routine #${s.routineId}`, targetType: "routine", positions: null };
    return {
      target: r.name,
      targetType: r.category ? `routine (${r.category})` : "routine",
      positions: lineupOnDate(r.skillIds, r.versions, s.date),
    };
  }
  if (s.skillIds && s.skillIds.length) {
    return { target: s.skillIds.map((id) => lk.label(id)).join(" → "), targetType: "connected skills", positions: s.skillIds };
  }
  const item = lk.skill(s.skillId);
  if (!item) return { target: `skill #${s.skillId}`, targetType: "skill", positions: null };
  const type = ITEM_TYPE[item.isDrill] ?? "skill";
  if ((item.isDrill === 2 || item.isDrill === 3) && item.skillIds?.length) {
    return { target: lk.label(item.id), targetType: type, positions: item.skillIds };
  }
  // Single skill/drill: every value is another attempt of the same thing.
  return { target: lk.label(item.id), targetType: `${type} (repeated attempts)`, positions: null };
}

export function summarizeTof(s: TofSession, lk: Lookup) {
  const t = describeTarget(s, lk);
  const vals = (s.tofValues ?? []).filter((v) => typeof v === "number" && Number.isFinite(v));
  const total = vals.reduce((a, b) => a + b, 0);
  return {
    id: s.id,
    date: s.date,
    context: s.context,
    compName: s.compName ?? undefined,
    target: t.target,
    targetType: t.targetType,
    jumps: vals.map((tof, i) => ({
      n: i + 1,
      skill: t.positions ? lk.label(t.positions[i]) : undefined,
      tof,
    })),
    totalTof: round(total),
    maxTof: vals.length ? Math.max(...vals) : null,
    avgTof: vals.length ? round(total / vals.length) : null,
    preJumpTof: s.preJumpTof ?? undefined,
    note: s.note || undefined,
  };
}

export function summarizeExecution(s: ExecutionSession, lk: Lookup) {
  const t = describeTarget(s, lk);
  const deds = s.deductions ?? [];
  const sum = deds.reduce((a, b) => a + (Number(b) || 0), 0);
  return {
    id: s.id,
    date: s.date,
    context: s.context,
    compName: s.compName ?? undefined,
    category: s.routineId != null ? s.category : undefined,
    target: t.target,
    targetType: t.targetType,
    deductions: deds.map((d, i) => ({ n: i + 1, skill: t.positions ? lk.label(t.positions[i]) : undefined, deduction: d })),
    landingDeduction: s.landingDeduction ?? null,
    totalDeduction: round(sum + (s.landingDeduction ?? 0), 2),
    impliedExecution: s.routineId != null ? round(20 - sum - (s.landingDeduction ?? 0), 2) : undefined,
    note: s.note || undefined,
  };
}

export function summarizeScore(s: Score, lk: Lookup) {
  const name = (id: number | null) => (id == null ? undefined : lk.routine(id)?.name ?? `routine #${id}`);
  const hasVol = s.category === "both" || s.category === "vol_vol";
  return {
    id: s.id,
    date: s.date,
    type: s.type,
    category: s.category,
    competition: s.competitionName ?? undefined,
    round: s.round ?? undefined,
    rank: s.rank ?? undefined,
    synchro: s.synchro || undefined,
    routine: name(s.routineId),
    execution: s.execution,
    executionTwo: s.executionTwo ?? undefined,
    difficulty: s.difficulty,
    horizontal: s.horizontal,
    timeOfFlight: s.timeOfFlight,
    total: s.total,
    attempt: s.attempt ?? undefined,
    vol: hasVol
      ? {
          routine: name(s.routineIdVol),
          execution: s.executionVol,
          difficulty: s.difficultyVol,
          horizontal: s.horizontalVol,
          timeOfFlight: s.timeOfFlightVol,
          total: s.totalVol,
          attempt: s.attemptVol ?? undefined,
        }
      : undefined,
  };
}

/** A note's skill list as rows (the app splits rows with {id:-1}). */
export function noteRows(items: SkillItem[], lk: Lookup, date: string) {
  const rows: Array<{ items: string[]; note?: string }> = [];
  let cur: { items: string[]; note?: string } = { items: [] };
  const push = () => {
    if (cur.items.length || cur.note) rows.push(cur);
    cur = { items: [] };
  };
  for (const it of items) {
    if (it.id === -1) {
      push();
      continue;
    }
    let label: string;
    if (it.routineId != null) {
      const r = lk.routine(it.routineId);
      label = r ? `routine: ${r.name}` : `routine: ${it.routineName ?? `#${it.routineId}`}`;
      if (it.customSkillIds?.length) label += ` [${it.customSkillIds.map((id) => lk.label(id)).join(", ")}]`;
      else if (r) label += ` [${lineupOnDate(r.skillIds, r.versions, date).map((id) => lk.label(id)).join(", ")}]`;
      if (it.attempt) label += ` (first ${it.attempt} skills)`;
    } else if (it.fcId != null || it.fcName) {
      label = `connection: ${it.fcName ?? lk.label(it.fcId)}`;
    } else {
      label = lk.label(it.id);
    }
    if (it.reps && it.reps > 1) label += ` ×${it.reps}`;
    cur.items.push(label);
    if (it.note) cur.note = cur.note ? `${cur.note} | ${it.note}` : it.note;
  }
  push();
  return rows;
}

export function summarizeNote(n: NoteResponse, lk: Lookup) {
  return {
    id: n.id,
    date: n.date,
    start: n.startTime ?? undefined,
    end: n.endTime ?? undefined,
    rating: n.rating ?? undefined,
    sleepScore: n.sleepScore ?? undefined,
    text: n.content,
    rows: noteRows(parseNoteSkills(n.skills), lk, n.date),
  };
}

export function buildConnectorTools(src: ConnectorSource): ToolDef[] {
  const lookup = async () => {
    const [skills, routines] = await Promise.all([src.getSkills(), src.getRoutines()]);
    return makeLookup(skills, routines);
  };

  return [
    {
      name: "get_overview",
      description:
        "Summary of what's in the athlete's Trampoline Note: how many notes, ToF sessions, scores and execution sessions, their date ranges, the latest of each, and whether WHOOP is linked. Call this first.",
      inputSchema: { type: "object", properties: {} },
      run: async () => {
        const [lk, notes, tof, scores, exec, whoop] = await Promise.all([
          lookup(),
          src.getNotes(),
          src.getTofSessions(),
          src.getScores(),
          src.getExecutionSessions(),
          src.getWhoop(7).catch(() => null),
        ]);
        const span = <T extends { date: string }>(rows: T[]) => {
          const ds = rows.map((r) => String(r.date).slice(0, 10)).sort();
          return { count: rows.length, first: ds[0] ?? null, last: ds[ds.length - 1] ?? null };
        };
        const latest = <T extends { date: string }>(rows: T[]) => inRange(rows, null, null)[0];
        const lt = latest(tof);
        const ls = latest(scores);
        return {
          notes: span(notes),
          tofSessions: span(tof),
          scores: span(scores),
          executionSessions: span(exec),
          latestTof: lt ? summarizeTof(lt, lk) : null,
          latestScore: ls ? summarizeScore(ls, lk) : null,
          whoopLinked: whoop !== null,
        };
      },
    },
    {
      name: "get_training_notes",
      description:
        "Training-log entries (one per session): date, start/end time, the athlete's written note, 1-5 rating, sleep score, and the skills/routines done in each row with that row's note. The athlete often writes ToF numbers in row notes. Newest first.",
      inputSchema: {
        type: "object",
        properties: { ...rangeSchema, limit: { type: "number", description: "Max entries (default 30, max 200)" } },
      },
      run: async (args) => {
        const from = dayArg(args, "from");
        const to = dayArg(args, "to");
        const limit = limitArg(args, 30, 200);
        const [lk, notes] = await Promise.all([lookup(), src.getNotes()]);
        const rows = inRange(notes, from, to);
        return { total: rows.length, notes: rows.slice(0, limit).map((n) => summarizeNote(n, lk)) };
      },
    },
    {
      name: "get_tof_sessions",
      description:
        "Time-of-flight sessions from the ToF tracker: per-jump ToF in seconds with the skill at each position, plus total, max and average. Includes straight-jump test series. Newest first.",
      inputSchema: {
        type: "object",
        properties: {
          ...rangeSchema,
          context: { type: "string", enum: ["practice", "comp"], description: "Only practice or only competition runs (optional)" },
          limit: { type: "number", description: "Max sessions (default 50, max 300)" },
        },
      },
      run: async (args) => {
        const from = dayArg(args, "from");
        const to = dayArg(args, "to");
        const limit = limitArg(args, 50, 300);
        const ctx = args["context"];
        const [lk, tof] = await Promise.all([lookup(), src.getTofSessions()]);
        const rows = inRange(tof, from, to).filter((s) => !ctx || s.context === ctx);
        return { total: rows.length, sessions: rows.slice(0, limit).map((s) => summarizeTof(s, lk)) };
      },
    },
    {
      name: "get_scores",
      description:
        "Routine scores (practice and competition): execution, difficulty, horizontal displacement, time of flight and total, with competition name, round and rank. Newest first.",
      inputSchema: {
        type: "object",
        properties: {
          ...rangeSchema,
          type: { type: "string", enum: ["practice", "competition"], description: "Optional filter" },
          limit: { type: "number", description: "Max scores (default 50, max 300)" },
        },
      },
      run: async (args) => {
        const from = dayArg(args, "from");
        const to = dayArg(args, "to");
        const limit = limitArg(args, 50, 300);
        const type = args["type"];
        const [lk, scores] = await Promise.all([lookup(), src.getScores()]);
        const rows = inRange(scores, from, to).filter((s) => !type || s.type === type);
        return { total: rows.length, scores: rows.slice(0, limit).map((s) => summarizeScore(s, lk)) };
      },
    },
    {
      name: "get_execution_sessions",
      description:
        "Execution deduction sessions: per-skill deductions in points (0.1 = one tenth) with the skill at each position, landing deduction, and the implied E score for routines. Newest first.",
      inputSchema: {
        type: "object",
        properties: { ...rangeSchema, limit: { type: "number", description: "Max sessions (default 50, max 300)" } },
      },
      run: async (args) => {
        const from = dayArg(args, "from");
        const to = dayArg(args, "to");
        const limit = limitArg(args, 50, 300);
        const [lk, exec] = await Promise.all([lookup(), src.getExecutionSessions()]);
        const rows = inRange(exec, from, to);
        return { total: rows.length, sessions: rows.slice(0, limit).map((s) => summarizeExecution(s, lk)) };
      },
    },
    {
      name: "get_skill_library",
      description:
        "The athlete's skills, drills, connections and routines: names, codes, difficulty (DD), and each routine's current 10-skill lineup.",
      inputSchema: {
        type: "object",
        properties: { includeArchived: { type: "boolean", description: "Include archived items (default false)" } },
      },
      run: async (args) => {
        const all = args["includeArchived"] === true;
        const [skills, routines] = await Promise.all([src.getSkills(), src.getRoutines()]);
        const lk = makeLookup(skills, routines);
        return {
          skills: skills
            .filter((s) => all || !s.archived)
            .map((s) => ({
              id: s.id,
              name: s.name,
              code: s.code,
              difficulty: s.difficulty,
              type: ITEM_TYPE[s.isDrill] ?? "skill",
              shape: s.shape ?? undefined,
              parts: s.skillIds?.length ? s.skillIds.map((id) => lk.label(id)) : undefined,
              archived: s.archived ? true : undefined,
            })),
          routines: routines
            .filter((r) => all || !r.archived)
            .map((r) => ({
              id: r.id,
              name: r.name,
              category: r.category ?? undefined,
              lineup: r.skillIds.map((id) => lk.label(id)),
              totalDD: round(r.skillIds.reduce((a, id) => a + (lk.skill(id)?.difficulty ?? 0), 0), 1),
              archived: r.archived ? true : undefined,
            })),
        };
      },
    },
    {
      name: "get_whoop",
      description:
        "WHOOP data the app has linked for the last 7, 30, 90 or 180 days: daily recovery (score, resting HR, HRV, blood oxygen, skin temperature), sleep (hours asleep, light/deep/REM/awake stages, sleep cycles, disturbances, respiratory rate, consistency, efficiency and WHOOP's own sleep need split into baseline, debt, strain and nap credit), day strain and energy, and workouts (strain, average and max heart rate, energy and minutes in heart-rate zones 0–5).",
      inputSchema: {
        type: "object",
        properties: { days: { type: "number", enum: [7, 30, 90, 180], description: "Window in days (default 30)" } },
      },
      run: async (args) => {
        const d = args["days"] === undefined ? 30 : Number(args["days"]);
        if (![7, 30, 90, 180].includes(d)) throw new Error("days must be 7, 30, 90 or 180");
        const data = await src.getWhoop(d as 7 | 30 | 90 | 180);
        if (data === null) return { connected: false, message: "WHOOP isn't linked in Trampoline Note. Link it on the app's WHOOP page." };
        return { connected: true, ...(data as object) };
      },
    },
  ];
}
