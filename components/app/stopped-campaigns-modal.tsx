"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Loader2, PlayCircle, RotateCcw } from "lucide-react";
import { useApp } from "@/lib/app-context";
import { fixResumeCampaign, getStoppedCampaigns, resumeCampaign } from "@/lib/api-client";
import { bounceRatePct, INSTANTLY_STATUS, type StoppedCampaign, type StoppedCampaignsResponse } from "@/lib/campaign-health";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AppCheckbox } from "@/components/ui/app-checkbox";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Pill } from "@/components/ui/pill";

/**
 * "Review & resume": every campaign that stopped sending, blocked by Instantly
 * (Bounce Protect, broken mailbox) or paused in Kuber, with one button to
 * restart the ticked ones. Blocked ones go through fix-resume (optionally
 * removing risky never-mailed catch-all leads first); paused ones through the
 * normal resume. No credits are spent.
 */
export function StoppedCampaignsModal({
  open, onOpenChange, focusCampaignId = null, onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Opened from one campaign: only that one starts ticked. */
  focusCampaignId?: string | null;
  onDone: () => void;
}) {
  const { session } = useApp();
  const token = session?.access_token ?? "";
  const [data, setData] = useState<StoppedCampaignsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [removeRisky, setRemoveRisky] = useState(false);
  const [running, setRunning] = useState(false);

  async function load() {
    setData(null);
    setError(null);
    try {
      const res = await getStoppedCampaigns(token, { refresh: true });
      setData(res);
      // Blocked: all ticked (or only the focus one). Paused: someone did it on
      // purpose, so off unless it is the focus one.
      setTicked(new Set(res.campaigns
        .filter((c) => (focusCampaignId ? c.id === focusCampaignId : c.kind === "blocked"))
        .map((c) => c.id)));
    } catch (e) {
      setError((e as Error).message || "Could not load stopped campaigns");
    }
  }

  useEffect(() => {
    if (!open || !token) return;
    setRemoveRisky(false);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload on each open, not on a token refresh
  }, [open, !!token, focusCampaignId]);

  const campaigns = data?.campaigns ?? [];
  const blocked = campaigns.filter((c) => c.kind === "blocked");
  const paused = campaigns.filter((c) => c.kind === "paused");
  const chosen = campaigns.filter((c) => ticked.has(c.id));
  const sumParts = (list: StoppedCampaign[], key: "riskyUnmailed" | "neverMailed") =>
    list.reduce((n, c) => n + c.parts.reduce((m, p) => m + p[key], 0), 0);
  const risky = sumParts(chosen.filter((c) => c.kind === "blocked"), "riskyUnmailed");
  const removing = removeRisky ? risky : 0;
  const firstEmails = Math.max(0, sumParts(chosen, "neverMailed") - removing);

  function toggle(id: string) {
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function run() {
    if (running || chosen.length === 0) return;
    setRunning(true);
    const failures: string[] = [];
    const notes: string[] = [];
    let removed = 0;
    // One at a time: each call already fans out over the campaign's parts.
    for (const c of chosen) {
      try {
        if (c.kind === "blocked") {
          const res = await fixResumeCampaign(token, c.id, removeRisky && risky > 0);
          removed += res.removed;
          // Sending restarted: a failed risky-lead delete is a note, not a failed resume.
          if (res.resumed === 0 && res.errors.length) failures.push(`${c.name}: ${res.errors[0]}`);
          else if (res.errors.length) notes.push(`${c.name}: ${res.errors.length} lead(s) could not be removed`);
        } else {
          const res = await resumeCampaign(token, c.id);
          if (res.errors.length) failures.push(`${c.name}: ${res.errors[0]}`);
        }
      } catch (e) {
        // Another tab (or a double click) already fixed it: that is done, not failed.
        if ((e as { code?: string }).code === "NOT_BLOCKED") continue;
        failures.push(`${c.name}: ${(e as Error).message || "failed"}`);
      }
    }
    setRunning(false);
    const ok = chosen.length - failures.length;
    if (failures.length || notes.length) {
      toast.warning(`Resumed ${ok} of ${chosen.length}.${failures.length ? ` Failed: ${failures.join("; ")}.` : ""}${notes.length ? ` ${notes.join("; ")}.` : ""}`);
    } else {
      toast.success(`Resumed ${ok} campaign${ok === 1 ? "" : "s"}${removed ? ` · ${removed} risky lead${removed === 1 ? "" : "s"} removed` : ""}`);
    }
    onDone();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!running) onOpenChange(o); }}>
      <DialogContent className="max-w-xl gap-0 p-0">
        <DialogHeader className="border-b border-border px-5 py-4">
          <DialogTitle className="text-[15px]">Resume stopped campaigns</DialogTitle>
          <DialogDescription>Tick the campaigns to restart.</DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-5 overflow-y-auto px-5 py-4 text-[13px]">
          {error ? (
            <div className="flex items-center gap-3">
              <p className="text-destructive">{error}</p>
              <Button size="sm" variant="outline" className="ml-auto" onClick={() => void load()}>
                <RotateCcw /> Try again
              </Button>
            </div>
          ) : !data ? (
            <div className="flex items-center gap-2 py-8 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Checking Instantly…
            </div>
          ) : campaigns.length === 0 ? (
            <EmptyState boxed={false} icon={PlayCircle} message="Nothing is stopped right now." />
          ) : (
            <>
              {blocked.length > 0 && (
                <section className="space-y-2">
                  <h3 className="font-semibold text-foreground">Blocked by Instantly</h3>
                  {blocked.map((c) => (
                    <div key={c.id} className="flex gap-2.5 rounded-lg border border-border px-3 py-2.5">
                      <AppCheckbox checked={ticked.has(c.id)} disabled={running} onClick={() => toggle(c.id)} className="mt-0.5" />
                      <div className="min-w-0 space-y-1">
                        <p className="truncate font-medium text-foreground">{c.name}</p>
                        {c.parts.map((p) => (
                          <p key={p.subId} className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-muted-foreground">
                            <span>{p.country ?? "Other"}</span>
                            {p.senderEmail && <span>· {p.senderEmail}</span>}
                            <span>·</span>
                            {p.instantlyStatus === INSTANTLY_STATUS.bounceProtect ? (
                              <Pill shape="sm" color={p.mailed > 0 ? "red" : "neutral"}>
                                {p.bounced} of {p.mailed} bounced ({bounceRatePct(p.bounced, p.mailed)}%)
                              </Pill>
                            ) : (
                              <Pill shape="sm" color="red">{p.reason}</Pill>
                            )}
                            <span>· <span className="tabular-nums">{p.neverMailed}</span> never got email 1</span>
                          </p>
                        ))}
                      </div>
                    </div>
                  ))}
                  {risky > 0 && (
                    <div className="flex gap-2.5 px-1 pt-1">
                      <AppCheckbox checked={removeRisky} disabled={running} onClick={() => setRemoveRisky((v) => !v)} className="mt-0.5" />
                      <div>
                        <p className="text-foreground">
                          Also remove <span className="tabular-nums">{risky}</span> risky lead{risky === 1 ? "" : "s"} not mailed yet (catch-all domains)
                        </p>
                        <p className="text-xs text-muted-foreground">Most bounces come from these. Leads already mailed are kept.</p>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {paused.length > 0 && (
                <section className="space-y-2">
                  <h3 className="font-semibold text-foreground">Paused in Kuber</h3>
                  {paused.map((c) => (
                    <div key={c.id} className="flex gap-2.5 rounded-lg border border-border px-3 py-2.5">
                      <AppCheckbox checked={ticked.has(c.id)} disabled={running} onClick={() => toggle(c.id)} className="mt-0.5" />
                      <div className="min-w-0 space-y-0.5">
                        <p className="truncate font-medium text-foreground">{c.name}</p>
                        <p className="text-muted-foreground">
                          {c.pausedByName ? `Paused by ${c.pausedByName}` : "Paused"}
                          {c.pausedAt ? ` on ${format(new Date(c.pausedAt), "d MMM")}` : ""}
                          {" · "}<span className="tabular-nums">{c.leads}</span> lead{c.leads === 1 ? "" : "s"}
                        </p>
                        <p className="text-xs text-amber-700 dark:text-amber-400">Someone paused this on purpose.</p>
                      </div>
                    </div>
                  ))}
                </section>
              )}

              <section className="space-y-1.5 rounded-lg border border-border bg-secondary px-3 py-2.5">
                <SummaryRow label="Campaigns to resume" value={chosen.length} />
                <SummaryRow label="Risky leads removed" value={removing} />
                <SummaryRow label="Leads who get email 1" value={firstEmails} />
                <p className="pt-1 text-xs text-muted-foreground">
                  Instantly sends in each campaign&apos;s next send window. If more emails bounce, Instantly may block it again.
                </p>
              </section>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-border px-5 py-3">
          <span className="text-xs text-muted-foreground">No credits used.</span>
          <Button size="sm" variant="outline" className="ml-auto" disabled={running} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button size="sm" disabled={running || chosen.length === 0} onClick={() => void run()}>
            {running ? <Loader2 className="animate-spin" /> : <PlayCircle />}
            Resume {chosen.length} campaign{chosen.length === 1 ? "" : "s"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SummaryRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums text-foreground">{value}</span>
    </div>
  );
}
