import { NextRequest, after } from "next/server";
import { requireScope } from "@/lib/auth/api-auth";
import { ok, fail } from "@/lib/api-response";
import { CreateCampaignSchema } from "@/lib/validators/campaigns";
import { buildDefaultCampaignSteps } from "@/lib/constants";
import { getAccessibleCampaignIds, campaignsEditableByEmployee } from "@/lib/auth/scope";
import { computeCampaignStats, type CampaignStatsRow } from "@/lib/campaign-status";
import { dbForUser } from "@/lib/supabase/scoped";
import { isOwnUploadPath } from "@/lib/services/attachment-upload";
import { canSeeAll } from "@/lib/auth/scopes";
import { createAdminClient } from "@/lib/supabase/admin";
import { blockedParts, syncInstantlyStatusesIfStale } from "@/lib/services/campaign-health";
import { campaignsWithBlockedInfo, instantlyStopReason, type BlockedPartSummary } from "@/lib/campaign-health";

export const maxDuration = 60;

/** Adds `blocked_parts` (the parts Instantly stopped) to each campaign row. A
 *  failed read just shows no Blocked pill rather than breaking the list.
 *  `creatorId`: without campaigns:all only the campaigns this member created
 *  get it — the others can't resume them, so the info would only be noise. */
async function withBlockedParts<T extends Record<string, unknown>>(db: ReturnType<typeof dbForUser>, rows: T[], creatorId?: string) {
  const eligible = campaignsWithBlockedInfo(rows, creatorId);
  const parts = eligible.length ? await blockedParts(db, eligible.map((r) => r.id as string)).catch(() => []) : [];
  const byCampaign = new Map<string, BlockedPartSummary[]>();
  for (const p of parts) {
    const list = byCampaign.get(p.campaign_id) ?? [];
    list.push({ country: p.country, reason: instantlyStopReason(p.instantly_status) ?? "Stopped by Instantly" });
    byCampaign.set(p.campaign_id, list);
  }
  return rows.map((r) => ({ ...r, blocked_parts: byCampaign.get(r.id as string) ?? [] }));
}

export async function GET(req: NextRequest) {
  let user: Awaited<ReturnType<typeof requireScope>>;
  try { user = await requireScope(req, "campaigns:read"); } catch (r) { return r as Response; }

  const db = dbForUser(user);
  // Refresh the Instantly status mirror after the response, at most hourly.
  // Admin client: one Instantly workspace shared by every company.
  after(() => syncInstantlyStatusesIfStale(createAdminClient(), 60 * 60 * 1000));

  // A campaign is a container that may hold leads from several lead owners
  // (spec §5). A member without campaigns:all sees any campaign that contains
  // at least one lead assigned to them (getAccessibleCampaignIds resolves that).
  if (!canSeeAll(user.member, "campaigns")) {
    // One SQL call: visible campaigns + this member's own counts + the edit
    // flag (employee_campaign_stats, 2026_11_05_D_campaign_rpcs.sql). Same rules
    // as the fallback below, which runs only if that function is missing.
    const { data: stats, error: rpcError } = user.companyId
      ? await db.rpc("employee_campaign_stats", { p_company: user.companyId, p_user: user.id })
      : { data: null, error: "no company" };
    if (!rpcError) {
      type Row = { campaign_id: string; total_leads: number; delivered_count: number; replied_count: number; bounced_count: number; hot_count: number; cold_count: number; can_edit_settings: boolean };
      const byId = new Map(((stats ?? []) as Row[]).map((r) => [r.campaign_id, r]));
      if (byId.size === 0) return ok({ campaigns: [] });
      const { data, error } = await db
        .from("campaigns")
        .select("*")
        .eq("is_deleted", false)
        .in("id", [...byId.keys()])
        .order("created_at", { ascending: false });
      if (error) return fail(500, "INTERNAL", error.message);
      return ok({
        campaigns: await withBlockedParts(db, (data ?? []).map((c) => {
          const s = byId.get(c.id as string)!;
          return {
            ...c,
            total_leads: s.total_leads,
            // DELIVERED — the client mapper subtracts replied/bounced off it.
            sent_count: s.delivered_count,
            replied_count: s.replied_count,
            bounced_count: s.bounced_count,
            hot_count: s.hot_count,
            cold_count: s.cold_count,
            can_edit_settings: s.can_edit_settings,
          };
        }), user.id),
      });
    }

    const ids = await getAccessibleCampaignIds(db, user);
    if (ids.length === 0) return ok({ campaigns: [] });
    const { data, error } = await db
      .from("campaigns")
      .select("*")
      .eq("is_deleted", false)
      .in("id", ids)
      .order("created_at", { ascending: false });
    if (error) return fail(500, "INTERNAL", error.message);

    // The row's own total_leads/sent_count/replied_count/hot_count/cold_count
    // are campaign-wide — a member without campaigns:all must only see counts for THEIR OWN leads
    // in each campaign, never a co-worker's (confirmed live: an employee with
    // 2 of a campaign's 7 leads was seeing the full 7/7/2/29% campaign-wide
    // stats on their card and Analytics tab). Recompute from campaign_leads
    // scoped to this member and overlay onto each row before returning.
    // Only the live campaigns (ids also holds deleted ones), and paged: one
    // query caps at 1000 rows, which cut an employee's counts to a random few
    // (live: 342 own leads showed as 0/0/1/5).
    const liveIds = (data ?? []).map((c) => c.id as string);
    const ownRows: (CampaignStatsRow & { campaign_id: string })[] = [];
    for (let from = 0; liveIds.length; from += 1000) {
      const { data: page, error: pageError } = await db
        .from("campaign_leads")
        .select("campaign_id, crm_status, first_sent_at, lead_temperature, email_drafts(status), leads!lead_id!inner(assigned_to)")
        .in("campaign_id", liveIds)
        .eq("leads.assigned_to", user.id)
        .order("id")
        .range(from, from + 999);
      if (pageError) return fail(500, "INTERNAL", pageError.message);
      ownRows.push(...(page ?? []));
      if ((page?.length ?? 0) < 1000) break;
    }

    const byCampaign = new Map<string, typeof ownRows>();
    for (const row of ownRows ?? []) {
      const list = byCampaign.get(row.campaign_id as string) ?? [];
      list.push(row);
      byCampaign.set(row.campaign_id as string, list);
    }

    // Which of these the member may edit the shared Options/Sequences of:
    // the ones no other lead owner is part of (docs/notes/EDGE_CASES.md §2.10). The UI needs
    // it per card to know whether to render those tabs editable.
    const editable = await campaignsEditableByEmployee(db, user.id, ids);

    const scoped = (data ?? []).map((c) => {
      const stats = computeCampaignStats(byCampaign.get(c.id as string) ?? []);
      return {
        ...c,
        total_leads: stats.total_leads,
        // DELIVERED — the client mapper subtracts replied/bounced off it.
        sent_count: stats.delivered_count,
        replied_count: stats.replied_count,
        bounced_count: stats.bounced_count,
        hot_count: stats.hot_count,
        cold_count: stats.cold_count,
        can_edit_settings: editable.has(c.id as string),
      };
    });

    return ok({ campaigns: await withBlockedParts(db, scoped, user.id) });
  }

  const { data, error } = await db
    .from("campaigns")
    .select("*")
    .eq("is_deleted", false)
    .order("created_at", { ascending: false });

  if (error) return fail(500, "INTERNAL", error.message);
  // Members with campaigns:all administer every campaign, so this is always true for them.
  return ok({ campaigns: await withBlockedParts(db, (data ?? []).map((c) => ({ ...c, can_edit_settings: true }))) });
}

// Any member with campaigns:write may create a campaign. A member without
// leads:all only ever sees their own leads on the Leads page (GET /leads
// scoping), so a campaign they build is naturally scoped to leads they already
// own — no way for them to pull in a co-worker's lead.
export async function POST(req: NextRequest) {
  let user: Awaited<ReturnType<typeof requireScope>>;
  try { user = await requireScope(req, "campaigns:write"); } catch (r) { return r as Response; }

  const body = await req.json().catch(() => null);
  const parsed = CreateCampaignSchema.safeParse(body);
  if (!parsed.success) return fail(400, "VALIDATION_ERROR", "Invalid request", parsed.error.flatten());

  if (parsed.data.attachments?.some((f) => !isOwnUploadPath(f.path, user.companyId))) {
    return fail(400, "VALIDATION_ERROR", "Bad attachment path");
  }
  const db = dbForUser(user);

  const { data, error } = await db
    .from("campaigns")
    .insert({
      name: parsed.data.name,
      human_in_loop: parsed.data.human_in_loop,
      send_mode: parsed.data.send_mode,
      schedule_start_at: parsed.data.schedule_start_at,
      window_from: parsed.data.window_from,
      window_to: parsed.data.window_to,
      send_days: parsed.data.send_days,
      schedule_timezone: parsed.data.schedule_timezone,
      daily_limit: parsed.data.daily_limit,
      ai_prompt_context: parsed.data.ai_prompt_context,
      sender_name: parsed.data.sender_name,
      // followup_day_2 / followup_day_3 DB columns are left nullable going forward;
      // actual step delays are now stored in campaign_steps rows built below.
      attachments: parsed.data.attachments ?? [],
      // follow_up_pattern REMOVED — column dropped
      status: "draft",
      created_by: user.id,
      signature_user_id: parsed.data.signature_user_id ?? user.id,
      created_at: new Date().toISOString(),

    })
    .select()
    .single();

  if (error) return fail(500, "INTERNAL", error.message);

  // A campaign that was just created holds nobody else's leads yet, so its
  // creator can always edit its settings. Stated explicitly because the client
  // maps this response straight into a campaign card, and a missing flag reads
  // as "not allowed" — which would leave the creator locked out of the Options
  // tab until the next list refresh.
  const created = { ...data, can_edit_settings: true };

  // Build sequence steps dynamically from the requested follow-up delays.
  const followupSteps = Array.isArray(parsed.data.followup_steps) && parsed.data.followup_steps.length > 0
    ? parsed.data.followup_steps
    : [{ delay: 30, delay_unit: "days" as const }, { delay: 90, delay_unit: "days" as const }]; // safe default if the client omitted it
  const steps = buildDefaultCampaignSteps(followupSteps);

  await db.from("campaign_steps").insert(
    steps.map((s) => ({
      ...s,
      campaign_id: data.id,
      created_at: new Date().toISOString(),
    }))
  );

  return ok(created);
}
