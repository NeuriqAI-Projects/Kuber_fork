/**
 * Is a campaign really sending? Shared types + pure rules for the
 * "stopped campaigns" banner, the Blocked pill and the Fix & resume flow.
 *
 * Kuber splits a campaign into one Instantly sub-campaign per country. Instantly
 * can stop one of them by itself (Bounce Protect when too many emails bounce, or
 * a broken/suspended mailbox) while our own campaign row still says "active".
 * That happened on 19 Nov 2026: the US part of a client campaign sent nothing
 * for five weeks while Kuber showed it as Live. instantly_campaigns.instantly_status
 * mirrors Instantly's own status code so the UI can tell.
 */

/** Instantly campaign status codes (API v2). */
export const INSTANTLY_STATUS = {
  draft: 0,
  active: 1,
  paused: 2,
  completed: 3,
  runningSubsequences: 4,
  accountsUnhealthy: -1,
  bounceProtect: -2,
  accountSuspended: -99,
} as const;

/** Statuses where Instantly itself has stopped sending (not a pause someone pressed). */
export const BLOCKED_INSTANTLY_STATUSES: readonly number[] = [
  INSTANTLY_STATUS.accountsUnhealthy,
  INSTANTLY_STATUS.bounceProtect,
  INSTANTLY_STATUS.accountSuspended,
];

export function isBlockedStatus(status: number | null | undefined): boolean {
  return typeof status === "number" && BLOCKED_INSTANTLY_STATUSES.includes(status);
}

/** Plain-words reason for a blocked status, null when not blocked. */
export function instantlyStopReason(status: number | null | undefined): string | null {
  switch (status) {
    case INSTANTLY_STATUS.bounceProtect: return "Too many bounces";
    case INSTANTLY_STATUS.accountsUnhealthy: return "Sending mailbox has a problem";
    case INSTANTLY_STATUS.accountSuspended: return "Sending mailbox suspended";
    default: return null;
  }
}

/** Warn above 3% bounced, once at least 20 leads were mailed (fewer is noise). */
export const BOUNCE_WARN_RATE = 0.03;
export const BOUNCE_WARN_MIN_MAILED = 20;

export function bounceRatePct(bounced: number, mailed: number): number {
  if (!mailed || mailed <= 0) return 0;
  return Math.round((Math.max(0, bounced) / mailed) * 100);
}

export function bounceWarning(bounced: number, mailed: number): boolean {
  return mailed >= BOUNCE_WARN_MIN_MAILED && bounced / mailed > BOUNCE_WARN_RATE;
}

/** Campaigns whose Blocked info a member gets: all of them with campaigns:all
 *  (creatorId undefined), else only the ones they created — the others can't
 *  resume them, so showing it would only be noise. */
export function campaignsWithBlockedInfo<T extends { created_by?: unknown }>(rows: T[], creatorId?: string): T[] {
  return creatorId ? rows.filter((r) => r.created_by === creatorId) : rows;
}

/** One blocked country part, as the campaigns list carries it (`blocked_parts`). */
export type BlockedPartSummary = {
  country: string | null;
  reason: string;
};

/** One blocked country part with its numbers (GET /api/v1/campaigns/stopped). */
export type StoppedPart = {
  subId: string;
  country: string | null;
  senderEmail: string | null;
  instantlyStatus: number;
  reason: string;
  /** Leads in this part. */
  leads: number;
  /** Got at least email 1 (first_sent_at set). */
  mailed: number;
  /** Mailed and the address rejected it (crm_status failed + first_sent_at). */
  bounced: number;
  /** Handed to Instantly but never got email 1 (crm_status sent, no first_sent_at). */
  neverMailed: number;
  /** Of neverMailed, the ones on catch-all domains (leads.email_domain_catchall). */
  riskyUnmailed: number;
};

export type StoppedCampaign = {
  id: string;
  name: string;
  /** blocked = Instantly stopped one or more parts; paused = someone paused it in Kuber. */
  kind: "blocked" | "paused";
  /** Blocked parts (empty for kind "paused"). */
  parts: StoppedPart[];
  /** kind "paused": when and by whom (null when unknown). */
  pausedAt: string | null;
  pausedByName: string | null;
  /** Campaign lead count. */
  leads: number;
};

export type StoppedCampaignsResponse = {
  campaigns: StoppedCampaign[];
  /** When Instantly's statuses were last read (null = never). */
  lastSyncedAt: string | null;
};

/** POST /api/v1/campaigns/[id]/fix-resume */
export type FixResumeBody = { remove_risky: boolean };
export type FixResumeResult = {
  /** Blocked parts re-activated in Instantly. */
  resumed: number;
  /** Risky never-mailed leads taken out before resuming. */
  removed: number;
  errors: string[];
};

/** A campaign_leads row as the part counts read it (leads joined by lead_id). */
export type PartLeadRow = {
  crm_status: string | null;
  first_sent_at: string | null;
  leads: { email_domain_catchall: boolean | null } | { email_domain_catchall: boolean | null }[] | null;
};

/** Handed to Instantly, never got email 1, and on a catch-all domain. Leads
 *  already mailed without bouncing are fine and never count as risky. */
export function isRiskyUnmailed(row: PartLeadRow): boolean {
  const lead = Array.isArray(row.leads) ? row.leads[0] : row.leads;
  return !row.first_sent_at && row.crm_status === "sent" && lead?.email_domain_catchall === true;
}

export function countPart(rows: PartLeadRow[]): Pick<StoppedPart, "leads" | "mailed" | "bounced" | "neverMailed" | "riskyUnmailed"> {
  const out = { leads: rows.length, mailed: 0, bounced: 0, neverMailed: 0, riskyUnmailed: 0 };
  for (const r of rows) {
    if (r.first_sent_at) {
      out.mailed++;
      if (r.crm_status === "failed") out.bounced++;
    } else if (r.crm_status === "sent") {
      out.neverMailed++;
      if (isRiskyUnmailed(r)) out.riskyUnmailed++;
    }
  }
  return out;
}

/** Mirror rows whose Instantly status changed, grouped by the new status.
 *  Rows Instantly no longer lists are left alone (deleted there, or a bad id). */
export function statusChanges(
  rows: Array<{ id: string; instantly_campaign_id: string; instantly_status: number | null }>,
  remote: Map<string, number>,
): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const r of rows) {
    const status = remote.get(r.instantly_campaign_id);
    if (status === undefined || status === r.instantly_status) continue;
    out.set(status, [...(out.get(status) ?? []), r.id]);
  }
  return out;
}
