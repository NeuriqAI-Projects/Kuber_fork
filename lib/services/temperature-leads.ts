import type { SupabaseClient } from "@supabase/supabase-js";

/** The reply temperatures the dashboard shows (campaign_leads.lead_temperature). */
export const TEMPERATURES = ["hot", "cold", "ooo", "unsubscribed"] as const;
export type Temperature = (typeof TEMPERATURES)[number];

/** One line of the dashboard's list for a temperature (Hot leads card, Reply temperature rows). */
export interface TemperatureLead {
  campaign_lead_id: string;
  lead_id: string;
  name: string;
  organization: string | null;
  campaign: string | null;
  last_reply_at: string | null;
}

type Embedded<T> = T | T[] | null;
export interface TemperatureLeadRow {
  id: string;
  lead_id: string;
  last_reply_at: string | null;
  campaigns?: Embedded<{ name: string | null }>;
  leads?: Embedded<{
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    organizations?: Embedded<{ name: string | null }>;
  }>;
}

// PostgREST returns an embedded row as an object, or an array when it can't tell it is to-one.
const one = <T,>(v: Embedded<T> | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

export function shapeTemperatureLead(row: TemperatureLeadRow): TemperatureLead {
  const lead = one(row.leads);
  const name = [lead?.first_name, lead?.last_name].filter(Boolean).join(" ").trim();
  return {
    campaign_lead_id: row.id,
    lead_id: row.lead_id,
    name: name || lead?.email || "Unnamed lead",
    organization: one(lead?.organizations)?.name ?? null,
    campaign: one(row.campaigns)?.name ?? null,
    last_reply_at: row.last_reply_at ?? null,
  };
}

/**
 * The leads behind a dashboard number (Hot leads card, Reply temperature rows), newest reply first.
 * `all` = every lead of that temperature in the company (owner / managers); otherwise only those
 * whose lead is assigned to `userId`, so a member sees exactly the ones on their own leads.
 */
export async function listLeadsByTemperature(
  db: SupabaseClient,
  opts: { temperature: Temperature; userId: string; all: boolean; limit: number },
): Promise<{ leads: TemperatureLead[]; total: number }> {
  const select = opts.all
    ? "id, lead_id, last_reply_at, campaigns!campaign_id(name), leads!lead_id(first_name, last_name, email, organizations(name))"
    : "id, lead_id, last_reply_at, campaigns!campaign_id(name), leads!lead_id!inner(first_name, last_name, email, assigned_to, organizations(name))";
  let q = db.from("campaign_leads").select(select, { count: "exact" }).eq("lead_temperature", opts.temperature);
  if (!opts.all) q = q.eq("leads.assigned_to", opts.userId);
  const { data, count, error } = await q
    .order("last_reply_at", { ascending: false, nullsFirst: false })
    .limit(opts.limit);
  if (error) throw new Error(error.message);
  return { leads: ((data ?? []) as unknown as TemperatureLeadRow[]).map(shapeTemperatureLead), total: count ?? 0 };
}
