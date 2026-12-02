import { NextRequest } from "next/server";
import { requireScope, assertScope } from "@/lib/auth/api-auth";
import { canSeeAll } from "@/lib/auth/scopes";
import { ok, fail } from "@/lib/api-response";
import { dbForUser } from "@/lib/supabase/scoped";
import { listLeadsByTemperature, TEMPERATURES, type Temperature } from "@/lib/services/temperature-leads";

export const maxDuration = 60;

/**
 * GET ?temperature=hot|cold|ooo|unsubscribed = the leads behind a dashboard number (the Hot leads
 * card and the Reply temperature rows; hover or click).
 * Needs Dashboard · See and Leads · See (it shows lead names). The whole company's leads only for
 * someone who sees all dashboard numbers AND all leads; everybody else gets only the ones on the
 * leads assigned to them.
 */
export async function GET(req: NextRequest) {
  let user: Awaited<ReturnType<typeof requireScope>>;
  try {
    user = await requireScope(req, "dashboard:read");
    assertScope(user, "leads:read");
  } catch (r) { return r as Response; }

  const temperature = (req.nextUrl.searchParams.get("temperature") ?? "hot") as Temperature;
  if (!TEMPERATURES.includes(temperature)) return fail(400, "VALIDATION_ERROR", "temperature must be hot, cold, ooo or unsubscribed");
  const limit = Math.min(25, Math.max(1, Math.floor(Number(req.nextUrl.searchParams.get("limit"))) || 10));
  const all = canSeeAll(user.member, "dashboard") && canSeeAll(user.member, "leads");
  try {
    const r = await listLeadsByTemperature(dbForUser(user), { temperature, userId: user.id, all, limit });
    return ok({ ...r, scope: all ? "all" : "mine" });
  } catch (e) {
    return fail(500, "INTERNAL", (e as Error).message);
  }
}
