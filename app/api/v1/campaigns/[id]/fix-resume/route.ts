import { NextRequest } from "next/server";
import { z } from "zod";
import { requireScope } from "@/lib/auth/api-auth";
import { assertCampaignSettingsAccess } from "@/lib/auth/scope";
import { ok, fail } from "@/lib/api-response";
import { dbForUser } from "@/lib/supabase/scoped";
import { fixAndResumeCampaign } from "@/lib/services/campaign-health";

export const maxDuration = 60;

const Body = z.object({ remove_risky: z.boolean() });

/** Resume the parts Instantly blocked, optionally removing risky never-mailed leads first. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let user: Awaited<ReturnType<typeof requireScope>>;
  try { user = await requireScope(req, "campaigns:send"); } catch (r) { return r as Response; }
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "VALIDATION_ERROR", "Invalid request", parsed.error.flatten());
  const { id } = await params;
  const db = dbForUser(user);
  // Same shared-campaign rule as POST /resume.
  try { await assertCampaignSettingsAccess(db, user, id); } catch (r) { return r as Response; }

  try {
    const result = await fixAndResumeCampaign(db, id, parsed.data.remove_risky, user.id);
    if (result === "paused") return fail(409, "PAUSED", "Paused in Kuber, use Resume");
    if (!result) return fail(409, "NOT_BLOCKED", "This campaign is not blocked any more");
    return ok(result);
  } catch (err) {
    return fail(502, "INSTANTLY_ERROR", (err as Error).message);
  }
}
