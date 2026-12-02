"use client";

/**
 * "Already in Kuber" list of the Excel import report. Shown ONLY to members with leads:all
 * (the server omits `existing_leads` for everyone else). Lets a manager see where each
 * duplicate lives and move the free ones to another lead owner (POST /leads/bulk-assign,
 * manual, skip_in_campaign). The server re-checks the campaign lock; this UI only hides.
 */
import { useMemo, useState } from "react";
import { CheckCircle2, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { AppCheckbox } from "@/components/ui/app-checkbox";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/leads/lead-ui";
import { bulkAssignLeads, type Profile } from "@/lib/api-client";
import { LEAD_STATUS_MAP } from "@/lib/mappers";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import type { ExistingLead } from "@/lib/import-review-types";

const NONE = "__none"; // owner-filter key for unassigned leads
const ownerKey = (l: ExistingLead) => l.assigned_to ?? NONE;
const ownerLabel = (l: ExistingLead) => l.owner_name || (l.assigned_to ? "Unknown member" : "Unassigned");
const isLocked = (l: ExistingLead) => l.campaigns.length > 0;
// bulk-assign refuses anything that is not enriched / input_required (skipped_not_ready).
const isNotReady = (l: ExistingLead) => l.status !== "enriched" && l.status !== "input_required";
// open / closed = already replied or won: also refused, but NOT "being enriched".
const isConversation = (l: ExistingLead) => l.status === "open" || l.status === "closed";
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const plural = (n: number) => (n === 1 ? "" : "s");

export function ExistingLeadsPanel({
  leads, total, canAssign, employees, onChanged,
}: {
  leads: ExistingLead[];
  /** skipped_duplicate_in_db: bigger than leads.length when the list was cut. */
  total: number;
  /** useAccess().can("leads:assign"). Without it the list is read-only. */
  canAssign: boolean;
  /** Active lead owners for the "Assign to" picker (the Excel form already loads them). */
  employees: Profile[];
  /** Called after a successful reassign so lists behind the report refresh. */
  onChanged?: () => void;
}) {
  const [rows, setRows] = useState<ExistingLead[]>(leads);
  const [filter, setFilter] = useState("all");
  const [target, setTarget] = useState("");
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ main: string; muted: string } | null>(null);

  const controls = canAssign && employees.length > 0;
  const targetName = (() => {
    const e = employees.find((x) => x.id === target);
    return e ? e.full_name || e.email : "";
  })();

  const movable = (l: ExistingLead) => controls && !!target && !isLocked(l) && !isNotReady(l) && l.assigned_to !== target;
  // Derived, so a row that became "already theirs" after a target change never counts.

  const chips = useMemo(() => {
    const m = new Map<string, { label: string; count: number }>();
    for (const l of rows) {
      const k = ownerKey(l);
      m.set(k, { label: ownerLabel(l), count: (m.get(k)?.count ?? 0) + 1 });
    }
    return [...m.entries()].sort((a, b) => b[1].count - a[1].count);
  }, [rows]);

  const activeFilter = filter === "all" || chips.some(([k]) => k === filter) ? filter : "all";
  const shown = activeFilter === "all" ? rows : rows.filter((l) => ownerKey(l) === activeFilter);
  const movableShown = shown.filter(movable);
  // Only rows on screen count, so a filter change can never move hidden leads.
  const selIds = shown.filter((l) => sel.has(l.id) && movable(l)).map((l) => l.id);
  const allOn = movableShown.length > 0 && movableShown.every((l) => sel.has(l.id));
  const someOn = movableShown.some((l) => sel.has(l.id));

  const lockedCount = rows.filter(isLocked).length;
  const convoCount = rows.filter((l) => !isLocked(l) && isConversation(l)).length;
  const notReadyCount = rows.filter((l) => !isLocked(l) && isNotReady(l) && !isConversation(l)).length;
  const nothingMovable = rows.every((l) => isLocked(l) || isNotReady(l));

  function toggle(id: string) {
    setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function toggleAll() {
    setSel((s) => {
      const n = new Set(s);
      for (const l of movableShown) { if (allOn) n.delete(l.id); else n.add(l.id); }
      return n;
    });
  }
  function pickTarget(id: string) {
    setTarget(id);
    setDone(null);
    setSel((s) => new Set([...s].filter((x) => rows.find((l) => l.id === x)?.assigned_to !== id)));
  }

  async function reassign() {
    if (busy || selIds.length === 0 || !target) return;
    const ids = [...selIds];
    setBusy(true);
    try {
      const { data } = await supabase.auth.getSession();
      const summary = await bulkAssignLeads(data.session?.access_token ?? "", ids, "manual", target, false, true);
      const moved = summary.newly_assigned + summary.reassigned;
      const skipped = [
        summary.skipped_in_campaign && `${summary.skipped_in_campaign} in a campaign`,
        summary.skipped_not_ready && `${summary.skipped_not_ready} not ready to move`,
        summary.skipped_already_assigned && `${summary.skipped_already_assigned} already theirs`,
      ].filter(Boolean).join(", ");
      // The server names exactly which leads moved and which it found locked (joined a campaign
      // after the report), so every row can be updated in place.
      const movedSet = new Set(summary.moved_ids);
      const lockedSet = new Set(summary.locked_ids);
      setRows((rs) => rs.map((l) =>
        movedSet.has(l.id) ? { ...l, assigned_to: target, owner_name: targetName }
        : lockedSet.has(l.id) ? { ...l, campaigns: [{ id: "", name: "In a campaign", status: "" }] }
        : l));
      setDone({
        main: moved > 0 ? `${moved} lead${plural(moved)} reassigned to ${targetName}.` : "No leads were reassigned.",
        muted: skipped && `Not moved: ${skipped}.`,
      });
      setSel(new Set());
      if (moved > 0) onChanged?.();
    } catch (e) {
      toast.error((e as Error).message || "Could not reassign the leads");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="text-[13px] font-semibold">Already in Kuber <span className="tabular-nums text-muted-foreground">({total})</span></p>
        <p className="text-xs text-muted-foreground mt-0.5">
          These leads were not imported again. You can see this because you can see all leads.
          {total > leads.length && <> Showing the first <span className="tabular-nums">{leads.length}</span> of <span className="tabular-nums">{total}</span>.</>}
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by owner">
        <Button type="button" size="sm" variant={activeFilter === "all" ? "secondary" : "outline"} onClick={() => setFilter("all")}>
          All <span className="tabular-nums text-muted-foreground">{rows.length}</span>
        </Button>
        {chips.map(([k, c]) => (
          <Button key={k} type="button" size="sm" variant={activeFilter === k ? "secondary" : "outline"} onClick={() => setFilter(k)}>
            {c.label} <span className="tabular-nums text-muted-foreground">{c.count}</span>
          </Button>
        ))}
      </div>

      {done && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] dark:border-emerald-500/25 dark:bg-emerald-500/10">
          <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <p><span className="font-medium">{done.main}</span>{done.muted && <span className="text-muted-foreground"> {done.muted}</span>}</p>
        </div>
      )}

      <div className="rounded-lg border border-border bg-card">
        <div className="max-h-[392px] overflow-auto rounded-t-lg">
          <Table scroll={false} className="min-w-[680px] table-fixed">
            <colgroup>
              <col className="w-10" /><col /><col className="w-[120px]" /><col className="w-[130px]" /><col className="w-[220px]" />
            </colgroup>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {["", "Lead", "Owner", "Status", "Campaign"].map((h, i) => (
                  <TableHead key={h || "sel"} className="sticky top-0 z-10 bg-card shadow-[inset_0_-1px_0_var(--border)]">
                    {i === 0 && controls ? (
                      <AppCheckbox
                        checked={allOn ? true : someOn ? "indeterminate" : false}
                        disabled={movableShown.length === 0}
                        onClick={toggleAll}
                        title="Select all movable leads"
                      />
                    ) : h}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={5} className="h-16 text-center text-muted-foreground">No leads for this owner.</TableCell>
                </TableRow>
              )}
              {shown.map((l) => {
                const locked = isLocked(l);
                const notReady = isNotReady(l);
                const convo = isConversation(l);
                const same = !!target && l.assigned_to === target;
                const dim = locked || notReady || same;
                const camp = l.campaigns[0];
                return (
                  <TableRow key={l.id} data-state={sel.has(l.id) && movable(l) ? "selected" : undefined}>
                    <TableCell>
                      {controls && (
                        <AppCheckbox
                          checked={sel.has(l.id) && movable(l)}
                          disabled={!movable(l)}
                          onClick={() => toggle(l.id)}
                          title={locked ? "In a campaign. Cannot be moved." : convo ? "Already in a conversation or closed. Cannot be moved." : notReady ? "Still being enriched." : same ? `Already ${targetName}'s.` : undefined}
                        />
                      )}
                    </TableCell>
                    <TableCell className="overflow-hidden">
                      <div className="truncate" title={[l.email, [l.name, l.company].filter(Boolean).join(" · ")].filter(Boolean).join("  ")}>
                        <span className={cn(dim && "text-muted-foreground")}>{l.email}</span>
                        {(l.name || l.company) && (
                          <span className="ml-1.5 text-xs text-muted-foreground">{[l.name, l.company].filter(Boolean).join(" · ")}</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="overflow-hidden"><div className="truncate" title={ownerLabel(l)}>{ownerLabel(l)}</div></TableCell>
                    <TableCell className="overflow-hidden"><StatusBadge status={LEAD_STATUS_MAP[l.status] ?? "New"} /></TableCell>
                    <TableCell className="overflow-hidden">
                      {locked ? (
                        <div className="flex items-center gap-1.5 min-w-0" title={l.campaigns.map((c) => (c.status ? `${c.name} (${c.status})` : c.name)).join(", ")}>
                          <Pill color="cyan" shape="sm" className="min-w-0 max-w-full"
                            icon={<Lock className="size-2.5 shrink-0" />}>
                            <span className="truncate">{camp.name}</span>
                          </Pill>
                          {l.campaigns.length > 1 && <span className="text-xs text-muted-foreground shrink-0">+{l.campaigns.length - 1}</span>}
                          <span className="text-[11px] text-muted-foreground shrink-0">{cap(camp.status)}</span>
                        </div>
                      ) : convo ? (
                        <span className="text-muted-foreground truncate block">Cannot be reassigned</span>
                      ) : notReady ? (
                        <Pill color="amber" shape="sm">Still being enriched</Pill>
                      ) : same ? (
                        <span className="text-muted-foreground truncate block">Already {targetName}&rsquo;s</span>
                      ) : (
                        <span className="text-muted-foreground">Not in a campaign</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        {controls ? (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border px-3 py-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
              <span className="tabular-nums"><span className="font-medium">{selIds.length}</span> selected</span>
              <Button type="button" variant="link" className="h-auto p-0 text-[13px] text-foreground underline" disabled={movableShown.length === 0 || allOn} onClick={toggleAll}>
                {`Select all movable (${movableShown.length})`}
              </Button>
              <Button type="button" variant="link" className="h-auto p-0 text-[13px] text-foreground underline" disabled={selIds.length === 0} onClick={() => setSel(new Set())}>
                Clear
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-muted-foreground">Assign to</span>
              <Select value={target} onValueChange={pickTarget} disabled={busy}>
                <SelectTrigger className="w-[160px] text-[13px]" aria-label="Assign to"><SelectValue placeholder="Pick a person" /></SelectTrigger>
                <SelectContent>
                  {employees.map((e) => <SelectItem key={e.id} value={e.id}>{e.full_name || e.email}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button type="button" disabled={busy || selIds.length === 0 || !target} onClick={reassign}>
                {busy && <Loader2 className="size-3.5 animate-spin" />}
                {selIds.length > 0 ? `Reassign ${selIds.length}` : "Reassign"}
              </Button>
            </div>
          </div>
        ) : (
          <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
            {canAssign ? "No active team members to assign to." : "You can see these leads but not reassign them."}
          </p>
        )}
      </div>

      {controls && nothingMovable && (
        <p className="text-xs text-muted-foreground">
          None of these leads can be reassigned here: <span className="tabular-nums">{lockedCount}</span> in a campaign
          {notReadyCount > 0 && <>, <span className="tabular-nums">{notReadyCount}</span> still being enriched</>}
          {convoCount > 0 && <>, <span className="tabular-nums">{convoCount}</span> already in a conversation or closed</>}.
        </p>
      )}
      {lockedCount > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
          <Pill color="cyan" shape="sm" icon={<Lock className="size-2.5" />}>In campaign</Pill>
          <span>Locked. <span className="tabular-nums">{lockedCount}</span> lead{plural(lockedCount)} in a campaign cannot be moved, so a running email sequence is not broken.</span>
        </div>
      )}
    </div>
  );
}
