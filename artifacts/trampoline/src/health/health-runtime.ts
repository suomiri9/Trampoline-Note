// Runs the Health hub (hub-legacy.js) inside the app. The hub is plain DOM +
// d3 code written against a small `dash` API:
//   dash.loader(id, { fn })  turns a raw API answer into rows
//   dash.calc(id, { inputs, fn })  derives rows from other datasets
//   dash.draw(name, fn) registers a drawing; dash.draw(name) re-runs it on every
//                       visible [data-draw=name] element
//   dash.data(id) → { status: 'loading' | 'ok' | 'error', data }
// This file provides that API, feeds it /api/health/data, redraws when a pane
// is shown or the screen resizes, and tears everything down on unmount.

import * as d3 from "d3";
import { installHub } from "./hub-legacy.js";

export interface HealthData {
  whoop: unknown;
  notes: unknown;
  scores: unknown;
  skills: unknown;
  hevy: { workouts: unknown[]; templates: { name: string; primary_muscle_group: string | null }[] } | null;
  withings: unknown;
  journal: Record<string, unknown>[] | null;
  errors: Record<string, string>;
}

type State = { status: "loading" | "ok" | "error"; data: unknown };
type Calc = { inputs: string[]; fn: (...a: unknown[]) => unknown };

// Which part of the API answer each loader reads, and which error key fails it.
const SOURCES: Record<string, keyof HealthData> = {
  recovery: "whoop",
  sleep: "whoop",
  strain: "whoop",
  whoop_workouts: "whoop",
  weight: "withings",
  gym: "hevy",
  scores: "scores",
  tramp_load: "notes",
  muscle_sets: "hevy",
};

export interface MountedHub {
  feed(data: HealthData): Promise<void>;
  destroy(): void;
}

export function mountHub(root: HTMLElement, html: string, saveJournal: (day: string, row: Record<string, unknown>) => Promise<Record<string, unknown>>): MountedHub {
  root.innerHTML = html;
  const loaders: Record<string, (a: { answer: unknown; call: (tool: string, args: Record<string, unknown>) => Promise<unknown> }) => unknown> = {};
  const calcs: Record<string, Calc> = {};
  const draws: Record<string, (el: Element) => void> = {};
  const state: Record<string, State> = {};
  const cleanups: (() => void)[] = [];
  let alive = true;

  const visible = (el: Element) => !el.closest("[hidden]");
  const run = (name: string) => {
    if (!alive || !draws[name]) return;
    for (const el of root.querySelectorAll(`[data-draw="${name}"]`)) {
      if (!visible(el)) continue;
      try {
        draws[name](el);
      } catch (err) {
        console.error(`Health hub drawing ${name} failed`, err);
      }
    }
  };
  const redrawAll = () => Object.keys(draws).forEach(run);
  let frame = 0;
  const scheduleRedraw = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(redrawAll);
  };

  const dash = {
    loader: (id: string, o: { fn: (typeof loaders)[string] }) => {
      loaders[id] = o.fn;
    },
    calc: (id: string, o: Calc) => {
      calcs[id] = o;
    },
    draw: (name: string, fn?: (el: Element) => void) => {
      if (fn) draws[name] = fn;
      else run(name);
    },
    data: (id: string): State => state[id] ?? { status: "loading", data: id in calcs ? null : [] },
    setLink: () => {},
  };

  // The hub listens on `document` and `window`; record those so unmount removes them.
  const tracked = <T extends EventTarget>(target: T): T =>
    new Proxy(target, {
      get(t, prop) {
        if (prop === "addEventListener") {
          return (type: string, fn: EventListener, opts?: AddEventListenerOptions) => {
            t.addEventListener(type, fn, opts);
            cleanups.push(() => t.removeEventListener(type, fn, opts));
          };
        }
        const v = Reflect.get(t, prop, t);
        return typeof v === "function" ? v.bind(t) : v;
      },
    });

  installHub(tracked(document), tracked(window), dash, d3);
  const HUB = (window as unknown as { HUB: Record<string, unknown> }).HUB;

  const computeCalcs = () => {
    let left = Object.keys(calcs);
    for (let pass = 0; pass < 8 && left.length; pass++) {
      left = left.filter((id) => {
        const c = calcs[id];
        if (c.inputs.some((i) => state[i]?.status !== "ok")) {
          if (c.inputs.some((i) => state[i]?.status === "error")) state[id] = { status: "error", data: null };
          return true;
        }
        try {
          state[id] = { status: "ok", data: c.fn(...c.inputs.map((i) => state[i].data)) };
        } catch (err) {
          console.error(`Health hub calc ${id} failed`, err);
          state[id] = { status: "error", data: null };
        }
        return false;
      });
    }
  };

  HUB.saveJournal = async (day: string, row: Record<string, unknown>) => {
    const saved = await saveJournal(day, row);
    const rows = ((state.journal?.data as Record<string, unknown>[]) ?? []).filter((r) => r.id !== day);
    state.journal = { status: "ok", data: [saved, ...rows] };
    computeCalcs();
    scheduleRedraw();
  };

  // Redraw when a pane is shown (drawings skip hidden elements) and on resize.
  const mo = new MutationObserver((list) => {
    if (list.some((m) => m.attributeName === "hidden")) scheduleRedraw();
  });
  mo.observe(root, { attributes: true, attributeFilter: ["hidden"], subtree: true });
  let lastW = root.clientWidth;
  const ro = new ResizeObserver(() => {
    if (Math.abs(root.clientWidth - lastW) < 2) return;
    lastW = root.clientWidth;
    scheduleRedraw();
  });
  ro.observe(root);
  redrawAll();

  return {
    async feed(data) {
      const hevy = data.hevy;
      const call = async (tool: string, args: Record<string, unknown>) => {
        if (tool === "get_skill_library") return data.skills ?? { skills: [], routines: [] };
        if (tool === "hevy_get_exercise_templates") {
          const want = new Set((args.names as string[]) ?? []);
          return { results: (hevy?.templates ?? []).filter((t) => want.has(t.name)) };
        }
        if (tool === "hevy_get_workouts") return { workouts: [] }; // the server already sent every page
        return null;
      };
      for (const [id, fn] of Object.entries(loaders)) {
        const key = SOURCES[id];
        if (!key) continue;
        if (data.errors[key]) {
          state[id] = { status: "error", data: [] };
          continue;
        }
        const raw = data[key];
        const answer = key === "hevy" ? (raw ? { workouts: hevy!.workouts, page_count: 1 } : { workouts: [] }) : raw;
        try {
          state[id] = { status: "ok", data: await fn({ answer, call }) };
        } catch (err) {
          console.error(`Health hub loader ${id} failed`, err);
          state[id] = { status: "error", data: [] };
        }
      }
      state.journal = data.errors.journal ? { status: "error", data: [] } : { status: "ok", data: data.journal ?? [] };
      computeCalcs();
      if (alive) redrawAll();
    },
    destroy() {
      alive = false;
      cancelAnimationFrame(frame);
      mo.disconnect();
      ro.disconnect();
      cleanups.forEach((c) => c());
      d3.selectAll(".tip").remove();
      root.innerHTML = "";
    },
  };
}
