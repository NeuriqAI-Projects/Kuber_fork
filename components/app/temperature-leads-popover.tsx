"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Flame } from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { StatTile } from "@/components/ui/stat-tile";
import { fetchTemperatureLeads, getAccessToken, type LeadTemperature, type TemperatureLeadRow } from "@/lib/api-client";
import { cn } from "@/lib/utils";

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";

type Data = { leads: TemperatureLeadRow[]; total: number; scope: "all" | "mine"; failed?: boolean };

/**
 * Wraps a dashboard number (the Hot leads card, a Reply temperature row). Hover or click opens the
 * list of leads behind it; each line opens the lead. The owner and managers see every lead of
 * that temperature; anyone else sees only those on the leads assigned to them (the API decides,
 * see app/api/v1/dashboard/temperature-leads).
 */
export function TemperatureLeadsPopover({
  temperature, title, className, children,
}: {
  temperature: LeadTemperature;
  /** "Hot", "Cold", "Out of office", "Unsubscribed". */
  title: string;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const byHover = useRef(false); // hover-opened: keep focus on the card; press / key-opened: focus moves into the list so Tab reaches the leads

  // Hover opens after a short pause and closes after a short one, so moving from the trigger into the list keeps it open.
  const later = (next: boolean, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { byHover.current = true; setOpen(next); }, ms);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // Fresh list every time it opens.
  useEffect(() => {
    if (!open) return;
    let live = true;
    setData(null);
    void (async () => {
      try {
        const r = await fetchTemperatureLeads(await getAccessToken(), temperature, 25);
        if (live) setData(r);
      } catch (e) {
        if (live) { setData({ leads: [], total: 0, scope: "mine", failed: true }); toast.error((e as Error).message); }
      }
    })();
    return () => { live = false; };
  }, [open, temperature]);

  return (
    <Popover open={open} onOpenChange={(o) => { if (timer.current) clearTimeout(timer.current); if (!o) setData(null); setOpen(o); }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn("block w-full text-left", className)}
          // A press always opens (Radix would toggle it shut when hover already opened it).
          onClick={(e) => { e.preventDefault(); if (timer.current) clearTimeout(timer.current); byHover.current = false; setOpen(true); }}
          onPointerEnter={(e) => { if (e.pointerType === "mouse") later(true, 150); }}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") later(false, 200); }}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start" className="w-80 p-0"
        onOpenAutoFocus={(e) => { if (byHover.current) e.preventDefault(); }}
        onPointerEnter={() => { if (timer.current) clearTimeout(timer.current); }}
        onPointerLeave={() => later(false, 200)}
      >
        <div className="border-b border-border px-3 py-2.5">
          <p className="text-[13px] font-semibold">{title} leads</p>
          <p className="text-xs text-muted-foreground">
            {data === null ? "Loading…" : data.scope === "all" ? `Every ${title.toLowerCase()} lead in the company` : `${title} leads on your assigned leads`}
          </p>
        </div>
        <div className="max-h-80 overflow-y-auto">
          {data === null ? (
            <div className="space-y-2 p-3">
              {[0, 1, 2].map((i) => <div key={i} className="h-9 animate-pulse rounded bg-secondary" />)}
            </div>
          ) : data.failed ? (
            <p className="px-3 py-6 text-center text-sm text-destructive">Could not load the leads. Close and open again.</p>
          ) : data.leads.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">No {title.toLowerCase()} leads.</p>
          ) : data.leads.map((l) => (
            <Link
              key={l.campaign_lead_id}
              href={`/leads/${l.lead_id}`}
              onClick={() => setOpen(false)}
              className="flex items-center justify-between gap-3 border-b border-border px-3 py-2 last:border-b-0 hover:bg-hover"
            >
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-medium">{l.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[l.organization, l.campaign].filter(Boolean).join(" · ") || "No company"}
                </span>
              </span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{day(l.last_reply_at)}</span>
            </Link>
          ))}
        </div>
        {data !== null && data.total > data.leads.length && (
          <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground tabular-nums">
            Showing {data.leads.length} of {data.total}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** The dashboard's Hot leads card. */
export function HotLeadsTile({ value, sub }: { value: ReactNode; sub: string }) {
  return (
    <TemperatureLeadsPopover temperature="hot" title="Hot">
      <StatTile
        label="Hot leads" icon={Flame} tone="red" value={value} sub={sub}
        className="h-full cursor-pointer transition-colors hover:bg-hover"
      />
    </TemperatureLeadsPopover>
  );
}
