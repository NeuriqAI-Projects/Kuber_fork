import { NextRequest } from "next/server";
import { requireScope } from "@/lib/auth/api-auth";
import { getAccessibleCampaignIds } from "@/lib/auth/scope";
import { canSeeAll } from "@/lib/auth/scopes";
import { ok, fail } from "@/lib/api-response";
import { dbForUser } from "@/lib/supabase/scoped";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadStoppedCampaigns, lastInstantlySyncAt, syncInstantlyStatusesIfStale } from "@/lib/services/campaign-health";
import type { StoppedCampaignsResponse } from "@/lib/campaign-health";

export const maxDuration = 60;

/** Campaigns that stopped sending (blocked by Instantly, or paused in Kuber)
 *  that this user may resume — the "Review & resume" popup. */
export async function GET(req: NextRequest) {
  let user: Awaited<ReturnType<typeof requireScope>>;
  try { user = await requireScope(req, "campaigns:send"); } catch (r) { return r as Response; }

  // Admin client: the Instantly mirror is one shared workspace (see campaign-health).
  if (req.nextUrl.searchParams.get("refresh") === "1") await syncInstantlyStatusesIfStale(createAdminClient(), 2 * 60 * 1000);

  const db = dbForUser(user);
  try {
    let ids = await getAccessibleCampaignIds(db, user);
    // Owner / managers see every campaign; anyone else only the ones they
    // created (assertCampaignResumeAccess).
    if (!canSeeAll(user.member, "campaigns")) {
      const { data: mine, error } = await db.from("campaigns").select("id").eq("created_by", user.id).eq("is_deleted", false);
      if (error) throw new Error(error.message);
      const own = new Set((mine ?? []).map((c) => c.id as string));
      ids = ids.filter((id) => own.has(id));
    }
    const campaigns = await loadStoppedCampaigns(db, ids);
    const body: StoppedCampaignsResponse = { campaigns, lastSyncedAt: await lastInstantlySyncAt(db) };
    return ok(body);
  } catch (err) {
    return fail(500, "INTERNAL", (err as Error).message);
  }
}
