// Health hub: Whoop, Hevy, Withings and trampoline training in one place, in
// the style of a sports watch app (Today, Health, Journal, Workouts,
// Trampoline, plus detail pages). The pages themselves are the hub's own DOM
// + d3 code (see src/health/); this component mounts it, feeds it
// /api/health/data, and manages the Hevy and Withings links underneath.

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Loader2 } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { withingsAuthUrl } from "@/lib/native-app";
import { useToast } from "@/hooks/use-toast";
import { mountHub, type HealthData, type MountedHub } from "@/health/health-runtime";
import hubHtml from "@/health/hub.html?raw";
import "@/health/hub.css";

interface Links {
  whoop: boolean;
  hevy: boolean;
  withings: { linked: boolean; configured: boolean };
}

const WITHINGS_RESULT: Record<string, { title: string; description?: string; bad?: boolean }> = {
  connected: { title: "Withings connected", description: "Your weigh-ins are loading." },
  denied: { title: "Withings wasn't connected", description: "Access was declined." },
  state_mismatch: { title: "Withings sign-in expired", description: "Try connecting again.", bad: true },
  link_failed: { title: "Couldn't connect Withings", description: "Try again in a minute.", bad: true },
  not_configured: { title: "Withings isn't set up on the server yet", bad: true },
};

export default function HealthPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const hubRef = useRef<MountedHub | null>(null);
  const qc = useQueryClient();
  const { toast } = useToast();

  const { data, isError, isLoading } = useQuery<HealthData>({ queryKey: ["/api/health/data"], staleTime: 5 * 60 * 1000 });
  const links = useQuery<Links>({ queryKey: ["/api/health/links"] });

  useEffect(() => {
    if (!rootRef.current) return;
    const hub = mountHub(rootRef.current, hubHtml, async (day, row) => {
      const res = await apiRequest("PUT", `/api/health/journal/${day}`, row);
      return (await res.json()) as Record<string, unknown>;
    });
    hubRef.current = hub;
    return () => {
      hub.destroy();
      hubRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (data && hubRef.current) void hubRef.current.feed(data);
  }, [data]);

  // Result of "Sign in with Withings" comes back as ?withings=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const r = params.get("withings");
    if (!r) return;
    const msg = WITHINGS_RESULT[r];
    if (msg) toast({ title: msg.title, description: msg.description, variant: msg.bad ? "destructive" : undefined });
    params.delete("withings");
    const q = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (q ? `?${q}` : ""));
    void qc.invalidateQueries({ queryKey: ["/api/health/links"] });
    void qc.invalidateQueries({ queryKey: ["/api/health/data"] });
  }, [qc, toast]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["/api/health/links"] });
    void qc.invalidateQueries({ queryKey: ["/api/health/data"] });
  };

  return (
    <div className="health-hub" data-testid="page-health">
      {(isLoading || isError) && (
        <div className="pw-status" role="status">
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          <span>{isLoading ? "Loading your data…" : "Your health data didn't load. Try again in a minute."}</span>
        </div>
      )}
      <div ref={rootRef} />
      <Connections links={links.data} onChange={refresh} />
    </div>
  );
}

function Connections({ links, onChange }: { links?: Links; onChange: () => void }) {
  const { toast } = useToast();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  if (!links) return null;

  const saveKey = async () => {
    setBusy(true);
    try {
      await apiRequest("POST", "/api/hevy/key", { apiKey: key.trim() });
      setKey("");
      toast({ title: "Hevy connected", description: "Your gym sessions are loading." });
      onChange();
    } catch (err) {
      const text = err instanceof Error ? err.message.replace(/^\d+:\s*/, "") : "";
      let msg = "Couldn't connect Hevy.";
      try {
        msg = (JSON.parse(text) as { message?: string }).message ?? msg;
      } catch {}
      toast({ title: msg, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };
  const remove = async (url: string, method: "DELETE" | "POST", what: string) => {
    setBusy(true);
    try {
      await apiRequest(method, url);
      toast({ title: `${what} disconnected` });
      onChange();
    } catch {
      toast({ title: `Couldn't disconnect ${what}`, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="pw-links" aria-labelledby="pw-links-h" data-testid="health-connections">
      <h2 id="pw-links-h">Connections</h2>
      <div className="pw-link">
        <div>
          <b>WHOOP</b>
          <span>Recovery, sleep, strain and workouts</span>
        </div>
        {links.whoop ? <em className="on">Connected</em> : <Link href="/whoop" className="pw-btn">Connect</Link>}
      </div>
      <div className="pw-link">
        <div>
          <b>Hevy</b>
          <span>Gym sessions and muscle load. Needs Hevy Pro: copy your API key from hevy.com → Settings → Developer.</span>
        </div>
        {links.hevy ? (
          <button type="button" className="pw-btn ghost" disabled={busy} onClick={() => remove("/api/hevy/key", "DELETE", "Hevy")} data-testid="button-hevy-disconnect">
            Disconnect
          </button>
        ) : null}
      </div>
      {!links.hevy && (
        <form
          className="pw-key"
          onSubmit={(e) => {
            e.preventDefault();
            if (key.trim()) void saveKey();
          }}
        >
          <input
            type="password"
            autoComplete="off"
            placeholder="Hevy API key"
            aria-label="Hevy API key"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            data-testid="input-hevy-key"
          />
          <button type="submit" className="pw-btn" disabled={busy || !key.trim()} data-testid="button-hevy-connect">
            Connect
          </button>
        </form>
      )}
      <div className="pw-link">
        <div>
          <b>Withings</b>
          <span>Weight from your scale</span>
        </div>
        {links.withings.linked ? (
          <button type="button" className="pw-btn ghost" disabled={busy} onClick={() => remove("/api/withings/disconnect", "POST", "Withings")} data-testid="button-withings-disconnect">
            Disconnect
          </button>
        ) : links.withings.configured ? (
          <a href={withingsAuthUrl()} className="pw-btn" data-testid="button-withings-connect">
            Connect
          </a>
        ) : (
          <em>Not set up yet</em>
        )}
      </div>
    </section>
  );
}
