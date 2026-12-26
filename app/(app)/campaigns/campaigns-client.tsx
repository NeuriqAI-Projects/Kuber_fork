"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useApp } from "@/lib/app-context";
import { useAccess } from "@/lib/access-context";
import {
  deleteCampaign, pauseCampaign, resumeCampaign, prefetchCampaign, prefetch,
  useCached, cacheKeys, cachedFetchers, type Profile,
} from "@/lib/api-client";
import { CampaignsSkeleton } from "@/components/app/page-skeletons";
import type { Campaign } from "@/components/app/create-campaign-modal";
import { AlertTriangle, Megaphone, Pause, Play, Plus, Trash2 } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { ServiceHealthBanner } from "@/components/app/service-health-banner";
import { StoppedCampaignsModal } from "@/components/app/stopped-campaigns-modal";
import { bounceRatePct, bounceWarning } from "@/lib/campaign-health";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { PageHeader, Toolbar } from "@/components/ui/page-header";
import { Pill, type PillColor } from "@/components/ui/pill";
import { Avatar } from "@/components/leads/lead-ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

type CampaignStatus = "Draft" | "Live" | "Paused";

// Status tag colour + the dot before the campaign name.
const CAMPAIGN_STATUS_STYLES: Record<string, { color: PillColor; dot: string }> = {
  Draft:     { color: "neutral", dot: "bg-zinc-400" },
  Scheduled: { color: "blue",    dot: "bg-blue-500" },
  Live:      { color: "green",   dot: "bg-green-500" },
  Paused:    { color: "amber",   dot: "bg-amber-500" },
};

/** createdAt is a yyyy-mm-dd day; show it the way the rest of the app does. */
function formatCreated(day: string): string {
  const d = new Date(`${day}T00:00:00`);
  return Number.isNaN(d.getTime()) ? day : format(d, "d MMM yyyy");
}

export function CampaignsClient() {
  const router = useRouter();
  // The list is the shared campaigns cache: instant on revisit, refreshed in
  // the background, and updated in place after pause/resume/delete (no
  // router.refresh(), which threw the whole router cache away).
  const { campaigns, setCampaigns, campaignsLoaded, loadCampaigns, session } = useApp();
  const { can, seesAll } = useAccess();
  // Owner filter + column: only with campaigns:all (the users list itself needs team:read).
  const showOwners = seesAll("campaigns");
  const list = campaigns;

  // The cached list paints at once; refresh it quietly on a visit when it is
  // over 30 s old (list -> campaign -> back was 3 list loads in a minute). Any
  // write marks it stale, and a stale list reloads whatever its age.
  useEffect(() => {
    if (session) prefetch(cacheKeys.campaigns, cachedFetchers.campaigns, { maxAgeMs: 30_000 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit
  }, []);

  const [search, setSearch] = useState("");
  // /campaigns?status=Live (the dashboard's Live campaigns card) opens on that filter.
  const searchParams = useSearchParams();
  const [statusFilter, setStatusFilter] = useState<CampaignStatus | "All">(() => {
    const s = searchParams.get("status");
    return s === "Draft" || s === "Live" || s === "Paused" ? s : "All";
  });
  const [ownerFilter, setOwnerFilter] = useState<string>("all");
  const usersQuery = useCached<Profile[]>(
    showOwners && can("team:read") && session ? cacheKeys.users : null,
    cachedFetchers.users,
  );
  const users = usersQuery.data ?? [];
  const [deletingCampaign, setDeletingCampaign] = useState<Campaign | null>(null);
  const [deleteCampaignLoading, setDeleteCampaignLoading] = useState(false);
  const [pausingCampaign, setPausingCampaign] = useState<Campaign | null>(null);
  const [pauseLoading, setPauseLoading] = useState(false);
  const [resumingId, setResumingId] = useState<string | null>(null);
  // "Review & resume" modal: open, and the campaign it was opened from (null = banner).
  const [stoppedOpen, setStoppedOpen] = useState(false);
  const [stoppedFocus, setStoppedFocus] = useState<string | null>(null);
  const openStopped = (focus: string | null) => { setStoppedFocus(focus); setStoppedOpen(true); };

  const userMap = new Map(users.map((u) => [u.id, u]));

  function displayName(userId: string | null | undefined): string | null {
    if (!userId) return null;
    const u = userMap.get(userId);
    return u ? (u.full_name || u.email) : null;
  }

  const filtered = list.filter((c) => {
    const matchesSearch = c.name.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "All" || c.status === statusFilter;
    const matchesOwner = ownerFilter === "all" || c.createdBy === ownerFilter || c.assignedTo === ownerFilter;
    return matchesSearch && matchesStatus && matchesOwner;
  });

  const counts: Record<CampaignStatus | "All", number> = {
    All:    list.length,
    Draft:  list.filter((c) => c.status === "Draft").length,
    Live:   list.filter((c) => c.status === "Live").length,
    Paused: list.filter((c) => c.status === "Paused").length,
  };

  // Same reach rule as the row buttons: campaign-wide actions on a campaign
  // shared with a teammate's leads need campaigns:all.
  const canSendFor = (c: Campaign) => (seesAll("campaigns") || c.canEditSettings === true) && can("campaigns:send");
  // Resuming a stopped campaign: owner / managers, or the person who created it.
  const canResumeFor = (c: Campaign) => can("campaigns:send") && (seesAll("campaigns") || c.createdBy === session?.user.id);
  const isBlocked = (c: Campaign) => c.status === "Live" && !c.sendingHeldAt && (c.blockedParts?.length ?? 0) > 0;
  const blockedCount = list.filter((c) => isBlocked(c) && canResumeFor(c)).length;
  const pausedCount = list.filter((c) => !isBlocked(c) && c.status === "Paused" && canResumeFor(c)).length;
  const stoppedCount = blockedCount + pausedCount;

  async function handleResume(c: Campaign) {
    if (!session || resumingId) return;
    setResumingId(c.id);
    try {
      const res = await resumeCampaign(session.access_token, c.id);
      if (res.errors.length > 0) {
        toast.warning(`Resumed ${res.resumed} region(s); ${res.errors.length} failed. Try again for the rest.`);
      } else {
        toast.success("Campaign resumed — Instantly is sending again");
      }
      setCampaigns((prev) => prev.map((x) => (x.id === c.id ? { ...x, status: "Live" } : x)));
      void loadCampaigns(session.access_token);
    } catch (e) {
      toast.error((e as Error).message || "Failed to resume campaign");
    } finally {
      setResumingId(null);
    }
  }

  // First visit only — afterwards the cached list renders immediately.
  if (!campaignsLoaded) return <CampaignsSkeleton />;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Campaigns"
        icon={<Megaphone />}
        actions={
          // A campaign is created from a lead selection, so this starts there:
          // the Leads screen's "Create campaign" opens the modal with the
          // ticked leads (the modal can't create a campaign with none).
          <Button size="sm" onClick={() => router.push("/leads")} title="Pick leads on the Leads screen, then Create campaign">
            <Plus />
            New campaign
          </Button>
        }
      />

      {/* Drafts are written here, so a dead LLM key has to be visible here. It
          was only on Leads and Dashboard, which is why a whole campaign could
          show "No draft" on every row with no explanation anywhere. The banner
          renders nothing when healthy, so empty:hidden drops the spacing. */}
      <div className="shrink-0 px-4 pt-3 empty:hidden">
        <ServiceHealthBanner />
      </div>

      {/* Instantly can stop a part by itself (Bounce Protect) while the row
          still says Live, so silence must be visible here. */}
      {can("campaigns:send") && stoppedCount > 0 && (
        <div className="shrink-0 px-4 pt-3">
          <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 dark:border-red-500/30 dark:bg-red-500/10">
            <AlertTriangle className="size-4 shrink-0 text-red-700 dark:text-red-400" />
            <div className="min-w-0 text-[13px]">
              <p className="font-medium text-red-800 dark:text-red-300">
                {stoppedCount} campaign{stoppedCount === 1 ? "" : "s"} stopped sending
              </p>
              <p className="text-red-700/90 dark:text-red-300/80">
                {blockedCount} blocked by Instantly · {pausedCount} paused in Kuber
              </p>
            </div>
            <Button size="sm" className="ml-auto" onClick={() => openStopped(null)}>
              Review &amp; resume
            </Button>
          </div>
        </div>
      )}

      <Toolbar>
        <SegmentedTabs
          value={statusFilter}
          onValueChange={setStatusFilter}
          options={(["All", "Draft", "Live", "Paused"] as const).map((s) => ({
            value: s, label: s, count: counts[s],
          }))}
        />
        {showOwners && users.length > 0 && (
          <Select value={ownerFilter} onValueChange={setOwnerFilter}>
            <SelectTrigger className="h-8 w-40">
              <SelectValue placeholder="Owner" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All owners</SelectItem>
              {users.map((u) => (
                <SelectItem key={u.id} value={u.id}>{u.full_name || u.email}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search campaigns…"
          size="sm"
          wrapperClassName="ml-auto w-56"
        />
      </Toolbar>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Megaphone}
              title={list.length === 0 ? "No campaigns yet" : "No campaigns found"}
              message={
                list.length === 0
                  ? "Create one from the Leads screen to start sending outreach emails."
                  : "No campaigns match your filters."
              }
            >
              {list.length === 0 && (
                <Button size="sm" onClick={() => router.push("/leads")}>
                  <Plus />
                  New campaign
                </Button>
              )}
            </EmptyState>
          </div>
        ) : (
          <Table className="border-b border-border">
            <TableHeader className="sticky top-0 z-10 bg-background">
              <TableRow>
                <TableHead className="min-w-[220px]">Campaign</TableHead>
                <TableHead className="w-44">Status</TableHead>
                <TableHead className="w-28">Mode</TableHead>
                {showOwners && <TableHead className="w-44">Owner</TableHead>}
                <TableHead className="w-20 text-right">Leads</TableHead>
                <TableHead className="w-20 text-right">Sent</TableHead>
                <TableHead className="w-20 text-right">Replied</TableHead>
                <TableHead className="w-24 text-right">Reply rate</TableHead>
                <TableHead className="w-28">Created</TableHead>
                <TableHead className="w-[88px]"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((c) => {
                const style = CAMPAIGN_STATUS_STYLES[c.status] ?? CAMPAIGN_STATUS_STYLES.Draft;
                // c.sent deliberately EXCLUDES anyone who has since replied or
                // bounced (see campaignOutcomes) — a narrower "no reply yet"
                // figure, not the delivered total. The row should read the same
                // as the Analytics tab: Sent = delivered (reached an inbox,
                // replies/bounces included), reply rate against that same total.
                const replyRate = c.delivered > 0 ? Math.round((c.replied / c.delivered) * 100) : 0;
                const ownerName = displayName(c.assignedTo) ?? displayName(c.createdBy);
                const open = () => router.push(`/campaigns/${c.id}`);
                // Campaign-wide actions on a campaign shared with a teammate's leads need
                // campaigns:all (the server refuses otherwise, can_edit_settings mirrors it).
                const wide = seesAll("campaigns") || c.canEditSettings === true;
                const canSend = canSendFor(c);
                const blocked = isBlocked(c);
                const parts = c.blockedParts ?? [];
                const warnBounces = !blocked && c.status === "Live" && canResumeFor(c) && bounceWarning(c.bounced, c.delivered);
                return (
                  <TableRow
                    key={c.id}
                    role="link"
                    tabIndex={0}
                    onClick={open}
                    onKeyDown={(e) => { if (e.key === "Enter") open(); }}
                    onMouseEnter={() => prefetchCampaign(c.id, () => router.prefetch(`/campaigns/${c.id}`))}
                    className="group/row cursor-pointer"
                  >
                    <TableCell>
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={cn("size-2 shrink-0 rounded-full", style.dot)} />
                        <span className="truncate font-medium text-foreground">{c.name}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      {blocked ? (
                        <div className="min-w-0">
                          <Pill shape="sm" color="red" dot>Blocked</Pill>
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">
                            {parts[0].country ?? "Other"} part · {parts[0].reason}
                            {parts.length > 1 && ` +${parts.length - 1} more`}
                          </p>
                        </div>
                      ) : (
                        <div className="min-w-0">
                          <Pill shape="sm" color={style.color}>{c.status}</Pill>
                          {warnBounces && (
                            <p className="mt-0.5 truncate text-xs text-amber-700 dark:text-amber-400">
                              Bounces {bounceRatePct(c.bounced, c.delivered)}% — check leads
                            </p>
                          )}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {c.humanInLoop ? "Human review" : "Auto-send"}
                    </TableCell>
                    {showOwners && (
                      <TableCell>
                        {ownerName ? (
                          <span className="flex min-w-0 items-center gap-2">
                            <Avatar name={ownerName} size="sm" />
                            <span className="truncate">{ownerName}</span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    )}
                    <TableCell className="text-right tabular-nums">{c.leads}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.delivered}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.replied}</TableCell>
                    <TableCell className={cn("text-right tabular-nums", replyRate > 0 ? "text-green-700 dark:text-green-400" : "text-muted-foreground")}>
                      {replyRate}%
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">
                      {formatCreated(c.createdAt)}
                    </TableCell>
                    <TableCell className="py-0" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
                        {canSend && c.status === "Live" && (
                          <Button
                            type="button" variant="ghost" size="icon-sm"
                            title="Pause campaign (stops all sending, incl. follow-ups)"
                            onClick={() => setPausingCampaign(c)}
                            className="text-muted-foreground hover:text-amber-700 dark:hover:text-amber-400"
                          >
                            <Pause className="size-3.5" />
                          </Button>
                        )}
                        {canResumeFor(c) && blocked && (
                          <Button
                            type="button" variant="ghost" size="icon-sm"
                            title="Fix & resume"
                            onClick={() => openStopped(c.id)}
                            className="text-muted-foreground hover:text-green-700 dark:hover:text-green-400"
                          >
                            <Play className="size-3.5" />
                          </Button>
                        )}
                        {(canSend || canResumeFor(c)) && !blocked && c.status === "Paused" && (
                          <Button
                            type="button" variant="ghost" size="icon-sm"
                            title="Resume campaign"
                            disabled={resumingId === c.id}
                            onClick={() => void handleResume(c)}
                            className="text-muted-foreground hover:text-green-700 dark:hover:text-green-400"
                          >
                            <Play className="size-3.5" />
                          </Button>
                        )}
                        {wide && can("campaigns:delete") && (
                          <Button
                            type="button" variant="ghost" size="icon-sm"
                            title="Delete campaign"
                            onClick={() => setDeletingCampaign(c)}
                            className="text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>

      <ConfirmDialog
        open={!!deletingCampaign}
        title={`Delete "${deletingCampaign?.name}"?`}
        description="This will permanently delete the campaign and all its leads, drafts, and send history. This cannot be undone."
        loading={deleteCampaignLoading}
        onClose={() => { if (!deleteCampaignLoading) setDeletingCampaign(null); }}
        onConfirm={async () => {
          if (!deletingCampaign || !session || deleteCampaignLoading) return;
          const id = deletingCampaign.id;
          setDeleteCampaignLoading(true);
          try {
            await deleteCampaign(session.access_token, id);
            setCampaigns((prev) => prev.filter((c) => c.id !== id));
            setDeletingCampaign(null);
            toast.success("Campaign deleted");
            void loadCampaigns(session.access_token);
          } catch (e) {
            toast.error((e as Error).message || "Failed to delete campaign");
          } finally {
            setDeleteCampaignLoading(false);
          }
        }}
      />

      <ConfirmDialog
        open={!!pausingCampaign}
        title={`Pause "${pausingCampaign?.name}"?`}
        description="Instantly stops sending this campaign, including scheduled follow-ups, until you resume it. Conversations already started are unaffected."
        confirmLabel="Pause"
        tone="warning"
        loading={pauseLoading}
        onClose={() => { if (!pauseLoading) setPausingCampaign(null); }}
        onConfirm={async () => {
          if (!pausingCampaign || !session || pauseLoading) return;
          const id = pausingCampaign.id;
          setPauseLoading(true);
          try {
            const res = await pauseCampaign(session.access_token, id);
            if (res.errors.length > 0) {
              toast.warning(`Paused ${res.paused} region(s); ${res.errors.length} failed. Try again for the rest.`);
            } else {
              toast.success("Campaign paused — Instantly has stopped sending");
            }
            setCampaigns((prev) => prev.map((c) => (c.id === id ? { ...c, status: "Paused" } : c)));
            setPausingCampaign(null);
            void loadCampaigns(session.access_token);
          } catch (e) {
            toast.error((e as Error).message || "Failed to pause campaign");
          } finally {
            setPauseLoading(false);
          }
        }}
      />

      <StoppedCampaignsModal
        open={stoppedOpen}
        onOpenChange={setStoppedOpen}
        focusCampaignId={stoppedFocus}
        onDone={() => { if (session) void loadCampaigns(session.access_token); }}
      />
    </div>
  );
}
