import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Copy, Loader2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";

interface ConnectorStatus {
  connected: boolean;
  createdAt: string | null;
  lastUsedAt: string | null;
}

const STATUS_KEY = ["/api/claude-connector"];

// Settings card: make a private, read-only link that lets Claude read this
// account's training data (added in Claude as a custom connector). The link
// is shown once, right after it's made; the server only keeps a hash.
export function ClaudeConnectorCard({ isOnline }: { isOnline: boolean }) {
  const { toast } = useToast();
  const [freshUrl, setFreshUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState<"replace" | "remove" | null>(null);

  const { data: status, isLoading } = useQuery<ConnectorStatus>({ queryKey: STATUS_KEY, enabled: isOnline });

  const create = useMutation({
    mutationFn: async () => (await (await apiRequest("POST", "/api/claude-connector")).json()) as { url: string },
    onSuccess: ({ url }) => {
      setFreshUrl(url);
      setCopied(false);
      queryClient.invalidateQueries({ queryKey: STATUS_KEY });
    },
    onError: () => toast({ title: "Couldn't make the link", description: "Try again in a moment.", variant: "destructive" }),
  });

  const remove = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", "/api/claude-connector");
    },
    onSuccess: () => {
      setFreshUrl(null);
      queryClient.invalidateQueries({ queryKey: STATUS_KEY });
      toast({ title: "Claude disconnected", description: "The old link no longer works." });
    },
    onError: () => toast({ title: "Couldn't disconnect", description: "Try again in a moment.", variant: "destructive" }),
  });

  const copy = async () => {
    if (!freshUrl) return;
    try {
      await navigator.clipboard.writeText(freshUrl);
      setCopied(true);
    } catch {
      toast({ title: "Copy failed", description: "Press and hold the link to copy it." });
    }
  };

  const busy = create.isPending || remove.isPending;
  const connected = !!status?.connected;

  return (
    <div className="p-5 space-y-3" id="claude" data-testid="card-claude-connector">
      <div className="min-w-0">
        <p className="text-sm font-medium">Connect to Claude</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          Lets Claude read your notes, ToF, scores, execution and WHOOP data so it can analyse them with your other apps. Read-only: Claude can't change anything.
        </p>
      </div>

      {freshUrl ? (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            In Claude, go to Settings → Connectors → Add custom connector, name it "Trampoline Note" and paste this link. It's only shown once and works like a password, so don't share it.
          </p>
          <div className="flex items-center gap-2">
            <code
              className="flex-1 min-w-0 truncate rounded-lg bg-white/[0.05] px-2.5 py-2 text-[11px] font-mono select-all"
              data-testid="text-claude-connector-url"
            >
              {freshUrl}
            </code>
            <Button size="sm" variant="outline" className="rounded-lg shrink-0" onClick={copy} data-testid="btn-copy-claude-connector">
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </Button>
          </div>
        </div>
      ) : connected ? (
        <p className="text-xs text-muted-foreground" data-testid="text-claude-connector-status">
          Connected{status?.createdAt ? ` since ${format(new Date(status.createdAt), "d MMM yyyy")}` : ""}
          {status?.lastUsedAt ? ` · last read ${format(new Date(status.lastUsedAt), "d MMM, HH:mm")}` : " · not used yet"}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          className="rounded-xl"
          disabled={busy || !isOnline || isLoading}
          onClick={() => (connected && !freshUrl ? setConfirm("replace") : create.mutate())}
          data-testid="btn-create-claude-connector"
        >
          {create.isPending && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
          {connected ? "Make a new link" : "Make link"}
        </Button>
        {connected && (
          <Button
            size="sm"
            variant="outline"
            className="rounded-xl"
            disabled={busy || !isOnline}
            onClick={() => setConfirm("remove")}
            data-testid="btn-remove-claude-connector"
          >
            Disconnect
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={confirm === "remove" ? "Disconnect Claude?" : "Make a new link?"}
        description={
          confirm === "remove"
            ? "Claude will stop being able to read your data. You can make a new link any time."
            : "Your current link will stop working, so you'll need to paste the new one into Claude."
        }
        confirmLabel={confirm === "remove" ? "Disconnect" : "Make new link"}
        variant={confirm === "remove" ? "destructive" : "default"}
        onConfirm={() => {
          if (confirm === "remove") remove.mutate();
          else create.mutate();
          setConfirm(null);
        }}
      />
    </div>
  );
}
