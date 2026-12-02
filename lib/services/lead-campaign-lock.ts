import type { createAdminClient } from "@/lib/supabase/admin";
import type { ExistingLeadCampaign } from "@/lib/import-review-types";

type Db = ReturnType<typeof createAdminClient>;

/** Ids per .in() filter (URL length). */
const LOCK_CHUNK = 100;

type LockCampaign = { id: string; name: string | null; status: string | null; is_deleted?: boolean | null };
type LockRow = {
  lead_id: string;
  campaign_id: string;
  campaigns: LockCampaign | LockCampaign[] | null;
};

/** Pure: campaign_leads rows -> lead id -> campaigns (deduped, first-seen order). Soft-deleted campaigns send nothing, so they never lock. */
export function groupLocks(rows: LockRow[]): Map<string, ExistingLeadCampaign[]> {
  const out = new Map<string, ExistingLeadCampaign[]>();
  for (const r of rows) {
    const c = Array.isArray(r.campaigns) ? r.campaigns[0] : r.campaigns;
    if (c?.is_deleted) continue;
    const list = out.get(r.lead_id) ?? [];
    if (!list.some((x) => x.id === r.campaign_id)) list.push({ id: r.campaign_id, name: c?.name ?? "", status: c?.status ?? "" });
    out.set(r.lead_id, list);
  }
  return out;
}

/**
 * THE definition of "a lead is in a campaign": it has a campaign_leads row that was
 * not replaced (replaced_by_lead_id IS NULL), in any non-deleted campaign, any state.
 * Locked leads cannot be reassigned. Leads not in the map are free.
 */
export async function getLockedLeadIds(db: Db, leadIds: string[]): Promise<Map<string, ExistingLeadCampaign[]>> {
  const ids = [...new Set(leadIds)];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += LOCK_CHUNK) chunks.push(ids.slice(i, i + LOCK_CHUNK));
  const results = await Promise.all(chunks.map((c) =>
    db.from("campaign_leads").select("lead_id, campaign_id, campaigns(id, name, status, is_deleted)").in("lead_id", c).is("replaced_by_lead_id", null)));
  const rows: LockRow[] = [];
  for (const { data, error } of results) {
    if (error) throw new Error(`Campaign lock check failed: ${error.message}`);
    rows.push(...((data ?? []) as unknown as LockRow[]));
  }
  return groupLocks(rows);
}

/** Pure: first `max` entries in file order, each lead once (rows already unique per email, this is defence). */
export function capExisting<T extends { id: string }>(items: T[], max: number): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const it of items) {
    if (seen.has(it.id)) continue;
    seen.add(it.id);
    out.push(it);
    if (out.length >= max) break;
  }
  return out;
}
