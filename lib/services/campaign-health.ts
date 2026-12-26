import type { createAdminClient } from "@/lib/supabase/admin";
import { listInstantlyCampaignStatuses, activateInstantlyCampaign, deleteInstantlyLead } from "@/lib/services/instantly";
import { mapLimited, retry429, SUB_CONCURRENCY } from "@/lib/services/campaign-lifecycle";
import { logLeadEvents } from "@/lib/services/lead-events";
import {
  BLOCKED_INSTANTLY_STATUSES, INSTANTLY_STATUS, countPart, instantlyStopReason, isRiskyUnmailed, statusChanges,
  type FixResumeResult, type PartLeadRow, type StoppedCampaign, type StoppedPart,
} from "@/lib/campaign-health";

type Db = ReturnType<typeof createAdminClient>;

const SYNC_KEY = "instantly_status_sync";
/** Ids per `.in()`: the list travels in the URL (see lead-removal ID_CHUNK). */
const ID_CHUNK = 100;

function chunks<T>(list: T[], size = ID_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Copy Instantly's own status code onto every instantly_campaigns row, so the
 * UI can tell a part Instantly stopped (Bounce Protect etc.) from one sending.
 * Pass the admin client: Instantly is one workspace shared by every company,
 * so this mirror is deliberately cross-company.
 */
export async function syncInstantlyStatuses(db: Db): Promise<{ checked: number; changed: number }> {
  const remote = await listInstantlyCampaignStatuses();
  const rows: Array<{ id: string; instantly_campaign_id: string; instantly_status: number | null }> = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("instantly_campaigns")
      .select("id, instantly_campaign_id, instantly_status")
      .not("instantly_campaign_id", "is", null)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`instantly_campaigns read: ${error.message}`);
    rows.push(...((data ?? []) as typeof rows));
    if ((data?.length ?? 0) < 1000) break;
  }

  const now = new Date().toISOString();
  let changed = 0;
  for (const [status, ids] of statusChanges(rows, remote)) {
    for (const c of chunks(ids)) {
      const { error } = await db.from("instantly_campaigns").update({ instantly_status: status, last_synced_at: now }).in("id", c);
      if (error) throw new Error(`instantly_campaigns update: ${error.message}`);
      changed += c.length;
    }
  }
  const result = { checked: rows.length, changed };
  await db.from("system_state").upsert(
    { key: SYNC_KEY, value: JSON.stringify({ ...result, at: now }), updated_at: now },
    { onConflict: "key" },
  );
  return result;
}

/** Sync unless one ran (or started) within `maxAgeMs`. Never throws. */
export async function syncInstantlyStatusesIfStale(db: Db, maxAgeMs: number): Promise<{ checked: number; changed: number } | null> {
  try {
    const { data } = await db.from("system_state").select("value, updated_at").eq("key", SYNC_KEY).maybeSingle();
    if (data && Date.now() - new Date(data.updated_at as string).getTime() < maxAgeMs) return null;
    // Claim before calling Instantly so parallel page loads don't all sync.
    // The old value stays, so lastSyncedAt still means the last finished sync.
    // ponytail: read-then-write claim, two loads in the same instant can both sync (harmless, same result).
    await db.from("system_state").upsert(
      { key: SYNC_KEY, value: (data?.value as string | undefined) ?? "{}", updated_at: new Date().toISOString() },
      { onConflict: "key" },
    );
    return await syncInstantlyStatuses(db);
  } catch (e) {
    console.error("[campaign-health] Instantly status sync failed:", (e as Error).message);
    return null;
  }
}

/** When the last sync finished (null = never). */
export async function lastInstantlySyncAt(db: Db): Promise<string | null> {
  const { data } = await db.from("system_state").select("value").eq("key", SYNC_KEY).maybeSingle();
  try { return (JSON.parse((data?.value as string) ?? "{}") as { at?: string }).at ?? null; } catch { return null; }
}

type BlockedRow = { id: string; campaign_id: string; instantly_campaign_id: string; country: string | null; sender_email: string | null; instantly_status: number };

/** instantly_campaigns rows of these campaigns that Instantly has stopped. */
export async function blockedParts(db: Db, campaignIds: string[]): Promise<BlockedRow[]> {
  const out: BlockedRow[] = [];
  for (const c of chunks(campaignIds)) {
    const { data, error } = await db.from("instantly_campaigns")
      .select("id, campaign_id, instantly_campaign_id, country, sender_email, instantly_status")
      .in("campaign_id", c)
      .in("instantly_status", [...BLOCKED_INSTANTLY_STATUSES])
      .not("instantly_campaign_id", "is", null);
    if (error) throw new Error(`instantly_campaigns read: ${error.message}`);
    out.push(...((data ?? []) as BlockedRow[]));
  }
  return out;
}

async function partLeads(db: Db, partId: string, cols: string): Promise<Array<PartLeadRow & Record<string, unknown>>> {
  const rows: Array<PartLeadRow & Record<string, unknown>> = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("campaign_leads")
      .select(`${cols}, crm_status, first_sent_at, leads!lead_id(email_domain_catchall)`)
      .eq("instantly_campaign_id", partId)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`campaign_leads read: ${error.message}`);
    rows.push(...((data ?? []) as unknown as typeof rows));
    if ((data?.length ?? 0) < 1000) break;
  }
  return rows;
}

/**
 * Of `campaignIds`, the ones that stopped sending: blocked (Instantly stopped
 * at least one part of a live master) first, then paused in Kuber. A paused or
 * held master with blocked parts shows as paused: the normal Resume brings back
 * every part, and a Manager's pause is never undone by default.
 */
export async function loadStoppedCampaigns(db: Db, campaignIds: string[]): Promise<StoppedCampaign[]> {
  type Camp = { id: string; name: string; status: string; total_leads: number | null; sending_held_at: string | null; sending_held_by: string | null; updated_at: string | null };
  const camps: Camp[] = [];
  for (const c of chunks(campaignIds)) {
    const { data, error } = await db.from("campaigns")
      .select("id, name, status, total_leads, sending_held_at, sending_held_by, updated_at")
      .in("id", c)
      .eq("is_deleted", false)
      .neq("status", "draft");
    if (error) throw new Error(`campaigns read: ${error.message}`);
    camps.push(...((data ?? []) as Camp[]));
  }
  if (camps.length === 0) return [];

  const parts = await blockedParts(db, camps.map((c) => c.id));
  const partsByCampaign = new Map<string, StoppedPart[]>();
  for (const p of parts) {
    const counts = countPart(await partLeads(db, p.id, "id"));
    const list = partsByCampaign.get(p.campaign_id) ?? [];
    list.push({
      subId: p.id, country: p.country, senderEmail: p.sender_email, instantlyStatus: p.instantly_status,
      reason: instantlyStopReason(p.instantly_status) ?? "Stopped by Instantly", ...counts,
    });
    partsByCampaign.set(p.campaign_id, list);
  }

  const live = (c: Camp) => c.status === "active" && !c.sending_held_at;
  const paused = camps.filter((c) => c.status === "paused" || (!!c.sending_held_at && partsByCampaign.has(c.id)));
  const holderIds = [...new Set(paused.map((c) => c.sending_held_by).filter((id): id is string => !!id))];
  const names = new Map<string, string | null>();
  if (holderIds.length) {
    const { data } = await db.from("profiles").select("id, full_name").in("id", holderIds);
    for (const p of data ?? []) names.set(p.id as string, (p.full_name as string | null) ?? null);
  }

  const blocked: StoppedCampaign[] = camps.filter((c) => live(c) && partsByCampaign.has(c.id)).map((c) => ({
    id: c.id, name: c.name, kind: "blocked", parts: partsByCampaign.get(c.id)!,
    pausedAt: null, pausedByName: null, leads: c.total_leads ?? 0,
  }));
  return [...blocked, ...paused.map((c): StoppedCampaign => ({
    id: c.id, name: c.name, kind: "paused", parts: [],
    pausedAt: c.sending_held_at ?? c.updated_at,
    pausedByName: c.sending_held_by ? names.get(c.sending_held_by) ?? null : null,
    leads: c.total_leads ?? 0,
  }))];
}

/**
 * Re-activate the parts Instantly stopped, optionally taking out the risky
 * never-mailed leads (catch-all domains) first. Only blocked parts are touched:
 * a master someone paused or held on purpose is refused ("paused") so this
 * never starts sending behind a Manager's pause. Returns null when nothing is
 * blocked (already fixed, e.g. a double click or a second tab).
 */
export async function fixAndResumeCampaign(
  db: Db, campaignId: string, removeRisky: boolean, actorId: string,
): Promise<FixResumeResult | null | "paused"> {
  const { data: master, error: masterErr } = await db.from("campaigns")
    .select("status, sending_held_at").eq("id", campaignId).maybeSingle();
  if (masterErr) throw new Error(`campaigns read: ${masterErr.message}`);
  if (master && (master.status === "paused" || master.sending_held_at)) return "paused";
  const parts = await blockedParts(db, [campaignId]);
  if (parts.length === 0) return null;
  const errors: string[] = [];
  const now = new Date().toISOString();
  const label = (p: BlockedRow) => `${p.country ?? "Other"} part`;

  let removed = 0;
  if (removeRisky) {
    const { data: camp } = await db.from("campaigns").select("name").eq("id", campaignId).maybeSingle();
    const risky: Array<{ id: string; lead_id: string; instantly_lead_id: string }> = [];
    for (const p of parts) {
      for (const r of await partLeads(db, p.id, "id, lead_id, instantly_lead_id")) {
        if (r.instantly_lead_id && isRiskyUnmailed(r)) risky.push(r as unknown as (typeof risky)[number]);
      }
    }
    // Instantly first, then our rows only for the ones it confirmed gone, so a
    // failed delete never leaves a lead "closed" here but still queued there.
    const gone = (await mapLimited(risky, 5, async (r) => {
      try { await retry429(() => deleteInstantlyLead(r.instantly_lead_id)); return r; } catch (e) {
        errors.push(`lead ${r.lead_id}: ${(e as Error).message}`);
        return null;
      }
    })).filter((r): r is (typeof risky)[number] => r !== null);
    for (const c of chunks(gone.map((r) => r.id))) {
      const { error } = await db.from("campaign_leads").update({ crm_status: "closed", updated_at: now }).in("id", c);
      if (error) errors.push(`campaign_leads update: ${error.message}`);
    }
    await logLeadEvents(db, gone.map((r) => ({
      leadId: r.lead_id, event: "removed_from_campaign" as const, actorId,
      detail: `Removed from "${(camp?.name as string | undefined) ?? "a campaign"}" before resuming — risky email (catch-all domain), never mailed`,
      metadata: { campaign_id: campaignId },
    })));
    removed = gone.length;
  }

  const ok = await mapLimited(parts, SUB_CONCURRENCY, async (p) => {
    try {
      await retry429(() => activateInstantlyCampaign(p.instantly_campaign_id));
      await db.from("instantly_campaigns").update({
        status: "active", instantly_status: INSTANTLY_STATUS.active, last_synced_at: now, updated_at: now,
      }).eq("id", p.id);
      return true;
    } catch (e) {
      errors.push(`${label(p)}: ${(e as Error).message}`);
      return false;
    }
  });
  return { resumed: ok.filter(Boolean).length, removed, errors };
}
