"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Megaphone, Users, Send, MessageSquare, Clock, Gauge, ArrowUp,
  Globe, Calendar, ExternalLink, Loader2, CheckCircle2, RotateCcw, RefreshCw, Check, Save, History, ChevronDown, ArrowLeft,
  List, LayoutGrid, BarChart2, Flame, Snowflake, ThumbsDown, Layers, Paperclip, X, Sparkles, Pencil, Reply, AlertTriangle,
  Building2, MapPin, ReplyAll, CornerDownRight, UserPlus, UserMinus, ArrowRight, PauseCircle, PlayCircle, DollarSign, Coins,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { cn, everyWhileVisible, formatUsd } from "@/lib/utils";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { formatChatDate, startsNewChatDay } from "@/lib/chat-format";
import { emailPreview, splitQuotedBody } from "@/lib/email-display";
import { convertResidualMarkdownInHtml, hasVisibleText } from "@/lib/utils/email-html";
import { Avatar } from "@/components/leads/lead-ui";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatTile } from "@/components/ui/stat-tile";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SearchInput } from "@/components/ui/search-input";
import { Pill, pillClass, pillTone, type PillColor } from "@/components/ui/pill";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { PageHeader } from "@/components/ui/page-header";
import { RecordHeader } from "@/components/ui/record-layout";
import { AppCheckbox } from "@/components/ui/app-checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { LEAD_TEMPLATE_VARS } from "@/components/ui/template-var-textarea";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import {
  fetchCampaignLeads,
  fetchCampaignLeadDetail,
  fetchDraftProgress,
  approveDraft,
  bulkApproveDrafts,
  editDraft,
  saveFollowUpDraft,
  regenerateDraft,
  sendApprovedLeads,
  fetchDraftHistory,
  fetchCampaignSteps,
  restoreDraftVersion,
  reopenDraft,
  fetchCampaignReport,
  fetchCampaignLlmCost,
  type CampaignLlmCost,
  retryFailedDrafts,
  fetchCampaignReplies,
  syncCampaignReplies,
  editReplyDraft,
  approveReplyDraft,
  rejectReplyDraft,
  sendReplyDraft,
  generateReplyDraftForThread,
  regenerateFollowUpStepTemplate,
  holdCampaignSending,
  resumeCampaign,
  saveCampaignSteps,
  uploadCampaignLeadAttachment,
  removeCampaignLeadAttachment,
  patchCampaignConfig,
  fetchCampaignComments,
  postCampaignComment,
  toggleCampaignCommentReaction,
  previewRegeneration,
  regenerateCampaignDrafts,
  fetchRegenerationJob,
  cancelRegenerationJob,
  kickRegenerationJob,
  kickDraftGeneration,
  applyDefaultDrafts,
  removeCampaignLeads,
  replaceBouncedLead,
  type CampaignReplyThread,
  type CampaignComment,
  type ReplyDraft,
  type RegenerationJobStatus,
  type RegenerationSkipped,
  addThreadParticipantAsLead,
  queryCache,
  cacheKeys,
  prefetchLead,
  prefetchOrg,
} from "@/lib/api-client";
import { RegenerateDraftsModal } from "@/components/app/regenerate-drafts-modal";
import { HoldSendingModal } from "@/components/app/hold-sending-modal";
import { StoppedCampaignsModal } from "@/components/app/stopped-campaigns-modal";
import { CampaignCredits } from "@/components/app/campaign-credits";
import { ReplaceLeadModal, type ReplaceLeadTarget } from "@/components/app/replace-lead-modal";
import { DiscussionComment } from "@/components/app/discussion-comment";
import { CampaignKanban } from "@/components/app/campaign-kanban";
import type { CampaignReportData } from "@/components/app/campaign-report";
import { replyDraftHasContent } from "@/lib/reply-draft-content";
import type { ReplyRecipientContext } from "@/components/app/manual-reply-box";
import { AddParticipantLeadDialog } from "@/components/app/add-participant-lead-dialog";
import {
  isInbound,
  ourAddresses,
  parseAddressList,
  replyRecipients,
  replyTargetFor,
  threadParticipants,
  unansweredInbound,
} from "@/lib/thread-participants";
import { LeadDrawer } from "@/components/app/lead-drawer";
import { OrgDrawer } from "@/components/app/org-drawer";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/lib/app-context";
import { useAccess } from "@/lib/access-context";
import type { Campaign } from "@/components/app/create-campaign-modal";
import { CampaignConfigModal } from "@/components/app/campaign-config-modal";
import { EditCampaignForm, SharedSettingsNotice } from "@/components/app/edit-campaign-modal";
import { InfoTip } from "@/components/ui/info-tip";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Lead } from "@/lib/leads";
import type { CampaignStepInput } from "@/lib/constants";
import {
  CAMPAIGN_STATUS_HELP,
  CAMPAIGN_ACTION_HELP,
  type CampaignLeadsSort,
} from "@/lib/leads";
import { EmptyState } from "@/components/ui/empty-state";
import { ServiceHealthBanner } from "@/components/app/service-health-banner";
import {
  computeCampaignStats, deliveryBucket, deliveryLabel, DELIVERY_BUCKET_LABELS,
  sequenceStepLabel,
  type DeliveryBucket,
  type DeliveryLeadLike,
} from "@/lib/campaign-status";
import { cumulativeDays, dayLabel, MAX_FOLLOWUP_STEPS } from "@/lib/followup-schedule-preview";
import { TEMPERATURE_BADGE } from "@/lib/temperature-badge";
import { ATTACHMENT_ALLOWED, ATTACHMENT_MAX_BYTES, ATTACHMENT_MAX_FILES } from "@/lib/services/attachment-upload";
import { CampaignAttachments } from "@/components/app/campaign-attachments";
import { delayInDays, writeByAt } from "@/lib/services/followup-schedule";
import { extractFollowupWaitsFromSteps, rebuildStepsWithFollowupWaits } from "@/lib/constants";

// Heavy editors/charts load on demand (tiptap, recharts) instead of shipping
// with the campaign page's first bundle. Placeholders keep the layout height.
const RichTextEditor = dynamic(
  () => import("@/components/ui/rich-text-editor").then((m) => m.RichTextEditor),
  { ssr: false, loading: () => <div className="min-h-[160px]" aria-busy="true" /> },
);
const ReplyDraftBox = dynamic(
  () => import("@/components/app/reply-draft-box").then((m) => m.ReplyDraftBox),
  { ssr: false, loading: () => <div className="min-h-[220px]" aria-busy="true" /> },
);
const ManualReplyBox = dynamic(
  () => import("@/components/app/manual-reply-box").then((m) => m.ManualReplyBox),
  { ssr: false, loading: () => <div className="min-h-[220px]" aria-busy="true" /> },
);
const CampaignReportView = dynamic(
  () => import("@/components/app/campaign-report").then((m) => m.CampaignReportView),
  { ssr: false, loading: () => <div className="min-h-[240px]" aria-busy="true" /> },
);
const CampaignDonutChart = dynamic(
  () => import("@/components/app/campaign-analytics-charts").then((m) => m.CampaignDonutChart),
  { ssr: false, loading: () => <div style={{ width: "45%", height: 140 }} aria-busy="true" /> },
);
const CampaignBarChart = dynamic(
  () => import("@/components/app/campaign-analytics-charts").then((m) => m.CampaignBarChart),
  { ssr: false, loading: () => <div style={{ width: "100%", height: 140 }} aria-busy="true" /> },
);

/**
 * Strips quoted-reply lines from a stored email plain-text body for display.
 * Handles both "> quoted" lines and "On [date]... wrote:" attribution lines.
 * Applied on the display side so it works for both old stored data (before the
 * webhook-side strip was added) and future data.
 */
function stripQuotedLines(text: string | null | undefined): string | null {
  if (!text) return null;
  const lines = text.split("\n");
  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trimStart();
    if (trimmed.startsWith(">")) break;
    if (trimmed === "--" || trimmed === "—") break;
    // "On ... wrote:" spanning 1-3 lines (Gmail wraps address across lines)
    if (/^On .+wrote:\s*$/.test(trimmed)) break;
    if (/^On .+/.test(trimmed)) {
      const next1 = lines[i + 1]?.trimStart() ?? "";
      const next2 = lines[i + 2]?.trimStart() ?? "";
      if (/wrote:\s*$/.test(next1) || /wrote:\s*$/.test(next2)) break;
    }
    kept.push(lines[i]);
  }
  return kept.join("\n").trim() || null;
}

const DRAFT_STATUS_LABEL: Record<string, string> = {
  generating: "Generating",
  draft:      "Draft",
  approved:   "Certified",
  sent:       "Sent",
  failed:     "Failed",
  rejected:   "Rejected",
};

/**
 * Delivery pill colours. Amber for "sending" is deliberate — it reads as
 * in-flight, so nobody mistakes a lead still waiting in Instantly's drip for
 * one that has actually been mailed (green).
 */
const DELIVERY_PILL_COLOR: Record<DeliveryBucket, PillColor> = {
  not_queued:  "neutral",
  sending:     "amber",
  sent:        "green",
  replied:     "primary",
  bounced:     "red",
  send_failed: "red",
};

/** In-flight wording, kept apart from status labels — this is an activity, not a stored status. */
const DRAFT_ACTIVITY_LABEL: Record<"generating" | "regenerating", string> = {
  generating:   "Generating",
  regenerating: "Regenerating",
};

const DRAFT_STATUS_COLOR: Record<string, PillColor> = {
  generating: "amber",
  draft:      "blue",
  approved:   "green",
  sent:       "teal",
  failed:     "red",
  rejected:   "neutral",
};

/** The files this lead's opening email links to: its own, else the campaign's. */
type AttachmentInfo = {
  files: { path: string; name: string; size: number }[];
  source: "lead" | "campaign" | null;
};

type CampaignLead = {
  id: string;
  lead_id: string;
  crm_status: string;
  lead_temperature: string | null;
  created_at: string;
  leads: {
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    title: string | null;
    country: string | null;
    company_name: string | null;
    org_id?: string | null;
    company_domain?: string | null;
    company_country?: string | null;
    company_city?: string | null;
    company_website?: string | null;
    /** Set when this contact was added to stand in for a bounced one. */
    replaces_lead_id?: string | null;
  } | null;
  email_drafts: {
    id: string; subject: string | null;
    /** Absent in the list until this lead is opened (see `detail`). */
    body?: string | null;
    /** Written or not — sent with the list in place of the body (follow-ups). */
    has_body?: boolean;
    status: string;
    step_number?: number | null; created_at?: string;
    /** 'ai' = the model wrote it. 'template' = the safety net went in because
     *  generation failed; fallback_reason says why, in the client's words. */
    source?: string | null;
    fallback_reason?: string | null;
  } | null;
  /**
   * Set by the leads API when a step-1 draft row is mid-generation. It cannot be
   * read off `email_drafts`: draft_id only points at the new row once generation
   * succeeds, so until then a first draft looks like no draft at all and a
   * regeneration looks like the old row demoted to 'rejected'.
   */
  draft_activity?: DraftActivity;
  /** Set by Instantly's email_sent webhook — the mail actually went out. NULL
   *  while crm_status='sent' means queued in the drip, not yet delivered. */
  first_sent_at?: string | null;
  /** Set once the lead has been handed to Instantly. */
  instantly_lead_id?: string | null;
  /** Highest sequence step delivered so far (step 1 = opening mail, so step N
   *  is follow-up N-1). first_sent_at alone cannot show this — it is stamped
   *  once and never moves as the follow-ups go out. */
  last_step_sent?: number | null;
  /** When the highest confirmed step (any step, including 1) actually went out
   *  — real webhook timestamp from reply_events, falling back to first_sent_at.
   *  Feeds the estimated-due-date math (effectiveLastStep/estimateNextDue) —
   *  never a guess, this is Instantly confirming delivery. */
  last_step_sent_at?: string | null;
  /** Which sequence step the address rejected (1 = the opening email), so a
   *  mailbox that died between sends reads differently from one dead all along. */
  bounced_step?: number | null;
  /** Every mail the sequence itself sent this lead — the opening email and each
   *  follow-up — mirrored back by Instantly. Empty until the Unibox sync has
   *  picked them up, which is why the step-1 draft is still used as a fallback. */
  sequence_messages?: Array<{
    id: string;
    step: string | null;
    subject: string | null;
    body_html: string | null;
    body_text: string | null;
    timestamp_email: string | null;
    to_emails: string | null;
    cc_emails: string | null;
    from_email: string | null;
    /** Instantly's own email id and sending mailbox — needed to let a reply
     *  start from this send itself when the lead has never written back
     *  (see resolveOutboxReplyTarget). Absent on pre-migration rows. */
    instantly_email_id?: string | null;
    eaccount?: string | null;
    /** The Unibox thread this send belongs to — the fallback source for
     *  replying when getCampaignReplyThreads has no entry for this lead at
     *  all (a never-replied lead is the common case, so that endpoint
     *  deliberately skips them; see its own comment for why). */
    thread_id?: string | null;
  }>;
  /** Set once someone answered this bounce by adding another contact at the same
   *  company. The row stays bounced (and still counts as one) — this only marks
   *  it as dealt with, so nobody redoes the work. */
  replaced_by_lead_id?: string | null;
  /** Who answered the bounce, and when. Null on bounces replaced before the
   *  attribution columns existed — the panel then omits the line. */
  replaced_at?: string | null;
  replaced_by_user_name?: string | null;
  /** From the email_bounced webhook — the day the address rejected us. */
  bounced_at?: string | null;
  /** Every draft for this lead, all steps. `email_drafts` is flattened to the
   *  opening email by loadData; the Sequences tab needs the follow-ups too. */
  all_drafts?: EmailDraftRow[];
  /** One live draft per follow-up step, straight from the API. Separate from
   *  `all_drafts` because the embed behind that one can only ever return the
   *  opening email — campaign_leads.draft_id is a one-to-one key. */
  followup_drafts?: EmailDraftRow[];
  attachment?: AttachmentInfo;
  /** True once this row came from the one-lead call, so the bodies and the
   *  sent thread are here. The list call leaves them out. */
  detail?: boolean;
  /** The opening email has 2+ versions: show "Version history" (fetched on click). */
  has_versions?: boolean;
  /** A reply from this lead is already in the Unibox — the row reads as replied
   *  before the Outbox replies list has loaded. */
  has_reply?: boolean;
};

/** One entry in a draft's version history. Shared by the opening email's panel
 *  and the per-lead follow-up panel — both read the same /drafts/history route,
 *  which is step-agnostic. */
type DraftVersion = {
  id: string;
  subject: string | null;
  body: string | null;
  status: string;
  version: number;
  created_at: string;
};

type DraftActivity = "generating" | "regenerating" | null;

/** Drafting / regeneration polls: 10 s while numbers move, 60 s after a quiet minute. */
const FAST_POLL_MS = 10_000, SLOW_POLL_MS = 60_000, QUIET_MS = 60_000;

type DraftProgress = {
  total: number; generating: number; draft: number; approved: number;
  sent: number; failed: number; pending: number;
  /** False while leads are waiting and the main AI model has no credits. */
  ai_available?: boolean;
};

const DAY_SHORT: Record<string, string> = {
  monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu",
  friday: "Fri", saturday: "Sat", sunday: "Sun",
};

function sortCampaignLeads(leads: CampaignLead[], sort: CampaignLeadsSort): CampaignLead[] {
  const copy = [...leads];
  if (sort === "newest") {
    return copy.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  return copy.sort((a, b) => {
    const aName = [a.leads?.first_name, a.leads?.last_name].filter(Boolean).join(" ");
    const bName = [b.leads?.first_name, b.leads?.last_name].filter(Boolean).join(" ");
    return aName.localeCompare(bName);
  });
}

/** Stub for LeadDrawer — it refetches full lead details by id. */
function campaignLeadToDrawerLead(cl: CampaignLead): Lead {
  const l = cl.leads;
  return {
    id: cl.lead_id,
    firstName: l?.first_name ?? "",
    lastName: l?.last_name ?? "",
    email: l?.email ?? "",
    company: l?.company_name ?? "",
    domain: l?.company_domain ?? "",
    domainSource: null,
    phone: "",
    jobTitle: l?.title ?? "",
    country: l?.country ?? "",
    status: "Enriched",
    score: "—",
    source: "Apollo",
    campaign: "",
    campaigns: [],
    createdAt: cl.created_at,
    orgId: l?.org_id ?? null,
    enrichmentStage: null,
    companyDescription: null,
    sellsTo: null,
    lastError: null,
    hasScraped: false,
    importId: null,
    batchLabel: null,
    batchColor: null,
    assignedTo: null,
    orgShared: null,
  };
}

type EmailDraftRow = NonNullable<CampaignLead["email_drafts"]>;

/** Instantly step templates use {{customSubject}} / {{customBodyN}} — not display text. */
function isInstantlyPlaceholder(value: string | null | undefined): boolean {
  if (!value?.trim()) return false;
  return /^\{\{custom(?:Subject|Body)\d*\}\}$/.test(value.trim());
}

function getLeadDrafts(cl: CampaignLead): EmailDraftRow[] {
  const raw = cl.email_drafts as unknown;
  if (!raw) return [];
  if (Array.isArray(raw)) return raw as EmailDraftRow[];
  return [raw as EmailDraftRow];
}

function getLeadDraftForStep(cl: CampaignLead, stepNumber: number): EmailDraftRow | null {
  return getLeadDrafts(cl).find((d) => (d.step_number ?? 1) === stepNumber) ?? null;
}

/** Is this draft written? The list sends `has_body` instead of the text. */
function hasBody(d: EmailDraftRow | null | undefined): d is EmailDraftRow {
  return !!(d?.body || d?.has_body);
}


/** Campaign steps shown in the Sequences tab (initial email is edited under Drafts). */
function sequenceFollowUpSteps(
  steps: Array<{ step_order: number; subject: string; body: string; delay: number; delay_unit: string }>,
) {
  return steps.filter((s) => s.step_order > 1);
}

// The leads API only ever writes last_step_sent from FOLLOW-UP webhook events
// — step 1 (the opening email) is deliberately never written there because
// campaign_leads.first_sent_at already covers it (see
// app/api/v1/campaigns/[id]/leads/route.ts). So a lead who has only received
// the opening email has last_step_sent=null, which must NOT be read as "step
// 1 wasn't sent" — it means "highest CONFIRMED step is 1", same as any other
// lead whose opening delivered but no follow-up has gone out yet. This is the
// one place that null is resolved correctly; every follow-up read in this
// file should go through here rather than reading last_step_sent directly.
function effectiveLastStep(cl: DeliveryLeadLike): number {
  if (cl.last_step_sent) return cl.last_step_sent;
  const b = deliveryBucket(cl);
  return b === "sent" || b === "replied" || b === "bounced" ? 1 : 0;
}

/** True while a lead is still active in the sequence (sent/sending, not
 *  replied/bounced/stopped) AND has not yet received every configured
 *  follow-up step. Drives the "Follow-up" filter option on the Leads and
 *  Outbox dropdowns — a lightweight yes/no read, not the full schedule/date
 *  math a dedicated progress view would need. */
function hasUpcomingFollowup(
  cl: DeliveryLeadLike,
  steps: Array<{ step_order: number; subject: string; body: string; delay: number; delay_unit: string }>,
): boolean {
  const delivery = deliveryBucket(cl);
  if (delivery !== "sent" && delivery !== "sending") return false;
  const followUpCount = sequenceFollowUpSteps(steps).filter((s) => s.subject.trim() || s.body.trim()).length;
  if (followUpCount === 0) return false;
  return effectiveLastStep(cl) < 1 + followUpCount;
}

/**
 * PER-STEP variants of the two predicates above.
 *
 * The aggregate versions answer "any follow-up at all", which lumps step 2 and
 * step 3 into one number: a lead who received only follow-up 1 and a lead who
 * received both counted identically, and "Follow-up due" never said WHICH one
 * was coming. On the client's live campaign that read as "Follow-up sent 86 /
 * Follow-up due 84" with no way to tell the steps apart.
 *
 * `last_step_sent` already records the step number, so this is purely a
 * counting change — nothing extra is stored.
 */

/** That exact follow-up step has already gone out to this lead. */
function hasReceivedFollowupStep(cl: DeliveryLeadLike, stepOrder: number): boolean {
  return effectiveLastStep(cl) >= stepOrder;
}

/** That exact follow-up step is the NEXT one owed to this lead. Only the next
 *  step counts as due: a lead on step 2 is not "due" for step 3 as well, or one
 *  lead would appear in two buckets at once and the totals would overcount. */
function hasUpcomingFollowupStep(
  cl: DeliveryLeadLike,
  stepOrder: number,
  steps: Array<{ step_order: number; subject: string; body: string; delay: number; delay_unit: string }>,
): boolean {
  if (!hasUpcomingFollowup(cl, steps)) return false;
  return effectiveLastStep(cl) === stepOrder - 1;
}

/** One place that turns a filter value into a yes/no, so the dropdown counts and
 *  the list can never disagree — they call the same function. */
function matchesDeliveryFilter(
  cl: DeliveryLeadLike,
  value: string,
  steps: Array<{ step_order: number; subject: string; body: string; delay: number; delay_unit: string }>,
): boolean {
  if (value === "all") return true;
  if (value === "followup") return hasUpcomingFollowup(cl, steps);
  if (value === "followup_sent") return hasReceivedFollowup(cl);
  const dueMatch = /^followup_(\d+)$/.exec(value);
  if (dueMatch) return hasUpcomingFollowupStep(cl, Number(dueMatch[1]), steps);
  const sentMatch = /^followup_sent_(\d+)$/.exec(value);
  if (sentMatch) return hasReceivedFollowupStep(cl, Number(sentMatch[1]));
  return deliveryBucket(cl) === value;
}

/** True once at least one follow-up (step 2+) has actually gone out —
 *  independent of current status, so a lead who later replied or bounced
 *  still counts here (they did receive it). Complements hasUpcomingFollowup
 *  above: "due" looks forward, "sent" looks back. */
function hasReceivedFollowup(cl: DeliveryLeadLike): boolean {
  return effectiveLastStep(cl) >= 2;
}

function sequenceDisplayStep(stepOrder: number): number {
  return stepOrder - 1;
}


/** The opening email is the default one because the AI kept failing (3 tries on
 *  the main model, 1 on the backup). See AI_FAILED in generate-drafts.ts. */
function isAiFailedDefault(cl: CampaignLead): boolean {
  return cl.email_drafts?.source === "template" && (cl.email_drafts.fallback_reason ?? "").startsWith("AI_FAILED");
}
/** The opening email is the default (template) one, for whatever reason. */
function isDefaultEmail(cl: CampaignLead): boolean {
  return cl.email_drafts?.source === "template";
}
/** The opening email was written by the AI. */
function isAiWritten(cl: CampaignLead): boolean {
  return !!cl.email_drafts && cl.email_drafts.source !== "template" && cl.email_drafts.status !== "failed";
}
/** A provider or validation error, in words a salesperson can act on. */
function friendlyAiError(message: string): string {
  if (/shape mismatch|empty email body|empty subject|refusal|internal marker|json/i.test(message)) return "the AI's answer came back incomplete";
  if (/credit|quota|billing|balance/i.test(message)) return "the AI is out of credits";
  if (/429|rate limit|overloaded|busy/i.test(message)) return "the AI was too busy to answer";
  if (/timeout|timed out|abort/i.test(message)) return "the AI took too long to answer";
  return "the AI returned an error";
}
/** Why the default email is used, in plain words: the stored reason minus its
 *  tag, with the raw provider error translated. */
function aiFailedReason(cl: CampaignLead): string {
  const raw = (cl.email_drafts?.fallback_reason ?? "").replace(/^AI_(FAILED|UNAVAILABLE):\s*/, "").trim();
  const m = /^(.*?)\s*Last error:\s*([\s\S]*)$/.exec(raw);
  const text = m ? `${m[1]} Each time, ${friendlyAiError(m[2])}.` : raw;
  return /[.!?]$/.test(text) ? text : `${text}.`;
}
/** Nothing has gone out to this lead yet, so it can still leave the campaign.
 *  The server re-checks; this only decides which tick boxes are live. */
function isRemovableLead(cl: CampaignLead): boolean {
  return ["new", "enriched", "draft", "approved", "failed"].includes(cl.crm_status)
    && !cl.first_sent_at && !cl.instantly_lead_id && cl.email_drafts?.status !== "sent";
}
/** Filters shared by the Outbox and Leads tabs: who wrote the opening email. */
const AUTHOR_FILTERS = [
  { id: "ai_written", label: "AI written", test: isAiWritten },
  { id: "default_email", label: "Default email", test: isDefaultEmail },
  { id: "ai_failed", label: "AI failed", test: isAiFailedDefault },
] as const;
type AuthorFilterId = (typeof AUTHOR_FILTERS)[number]["id"];
const authorFilter = (id: string) => AUTHOR_FILTERS.find((f) => f.id === id);

type CampaignViewTab = "analytics" | "leads" | "outbox" | "sequences" | "credits" | "options" | "discussion";

function DraftStatusBadge({
  label,
  color,
  helpText,
}: {
  label: string;
  color: PillColor;
  helpText?: string;
}) {
  return (
    <span
      className={pillClass({ color, shape: "sm", className: "leading-none shrink-0 justify-center" })}
    >
      {label}
      {helpText && <InfoTip text={helpText} />}
    </span>
  );
}

/** Gmail/Unibox-style expandable message row — collapsed shows sender + snippet + date, expanded shows the full body. */
function OutboxQuotedBlock({ quoted, isHtml }: { quoted: string; isHtml: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2 pt-2 border-t border-border">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setOpen((o) => !o)}
        className="h-auto px-0 py-0 gap-1 text-[11px] font-normal text-muted-foreground hover:text-foreground hover:bg-transparent"
      >
        <span>⋯</span>
        {open ? "Hide quoted text" : "Show quoted text"}
      </Button>
      {open && (
        <div className="mt-2 pl-3 border-l-2 border-border text-muted-foreground text-xs leading-relaxed">
          {isHtml ? (
            <div
              className="[&_p]:mb-1.5 [&_blockquote]:opacity-80"
              dangerouslySetInnerHTML={{ __html: convertResidualMarkdownInHtml(quoted) }}
            />
          ) : (
            <p className="whitespace-pre-wrap">{quoted}</p>
          )}
        </div>
      )}
    </div>
  );
}

function OutboxMessageRow({
  senderName,
  toLabel,
  ccLabel,
  fromThirdParty,
  isUnanswered,
  isReplyTarget,
  inReplyToLabel,
  replyTargetName,
  stepLabel,
  onReplyTo,
  onReplyAll,
  onAddAsLead,
  addingLead,
  timestamp,
  bodyHtml,
  bodyText,
  expanded,
  onToggle,
}: {
  senderName: string;
  toLabel: string;
  ccLabel: string;
  /** Inbound from someone other than the lead — needs saying out loud. */
  fromThirdParty: boolean;
  /** Nobody has replied to this person since they wrote. */
  isUnanswered: boolean;
  isReplyTarget: boolean;
  /** For our own replies: who wrote the message this one answered. */
  inReplyToLabel: string | null;
  /** Who a reply from here will actually address — differs from senderName
   *  whenever this row is one of our own outbound messages. */
  replyTargetName: string | null;
  /** "Opening email" / "Follow-up 1" — which sequence send this is. */
  stepLabel: string | null;
  /** Set whenever a valid inbound message exists to thread a reply off —
   *  any row can be one now, not just inbound messages (see replyTargetFor). */
  onReplyTo: (() => void) | null;
  onReplyAll: (() => void) | null;
  /** Set only for a third participant who is not already a lead. */
  onAddAsLead: (() => void) | null;
  addingLead: boolean;
  timestamp: string | null;
  bodyHtml: string | null;
  bodyText: string | null;
  expanded: boolean;
  onToggle: () => void;
}) {
  const snippet = emailPreview(bodyText, bodyHtml, 100);
  const { main, quoted } = splitQuotedBody(bodyHtml, bodyText);
  const isHtml = !!bodyHtml;

  if (!expanded) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); } }}
        className="w-full flex items-center gap-3 px-4 py-2.5 text-left font-normal border-b border-border last:border-b-0 hover:bg-hover cursor-pointer transition-colors"
      >
        <Avatar name={senderName} size="sm" />
        <span className="shrink-0 max-w-[160px] truncate text-[13px] font-medium text-foreground">
          {senderName}
        </span>
        {fromThirdParty && (
          <Badge variant="outline" className="shrink-0 text-muted-foreground">
            via cc
          </Badge>
        )}
        {/* Which sequence send this is. On the collapsed row because that is the
            glanceable one — the whole point is reading the thread at a glance. */}
        {stepLabel && (
          <Badge variant="selected" className="shrink-0">
            {stepLabel}
          </Badge>
        )}
        {/* Same reason as the Unibox: the collapsed row is the glanceable one. */}
        {isUnanswered && (
          <Badge variant="outline" className={cn("shrink-0", pillTone("amber"))}>
            Not answered
          </Badge>
        )}
        <span className="flex-1 min-w-0 truncate text-xs text-muted-foreground">
          {snippet || "(empty message)"}
        </span>
        {/* Reply without expanding first — same eligibility/target logic as
            the full button below, just reachable from the collapsed row. */}
        {onReplyTo && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onReplyTo(); }}
            title={`Reply to ${replyTargetName ?? senderName}`}
            className="shrink-0 rounded-md p-1 text-muted-foreground hover:text-foreground hover:bg-hover transition-colors"
          >
            <Reply className="size-3.5" />
          </button>
        )}
        {timestamp && (
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {format(new Date(timestamp), "MMM d")}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="border-b border-border last:border-b-0">
      <Button
        type="button"
        variant="ghost"
        onClick={onToggle}
        className="h-auto w-full justify-start items-start gap-3 px-4 py-3 text-left font-normal rounded-none hover:bg-hover"
      >
        <Avatar name={senderName} size="sm" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-[13px]">{senderName}</span>
            {fromThirdParty && (
              <Badge variant="outline" className="text-muted-foreground">
                not the lead
              </Badge>
            )}
            {isUnanswered && (
              <Badge variant="outline" className={pillTone("amber")}>
                Not answered
              </Badge>
            )}
            {isReplyTarget && (
              <Badge variant="selected">
                Replying to this
              </Badge>
            )}
          </div>
          {inReplyToLabel && (
            <p className="flex items-center gap-1 text-xs text-primary truncate">
              <CornerDownRight className="size-3 shrink-0" />
              in reply to {inReplyToLabel}
            </p>
          )}
          <p className="text-xs text-muted-foreground truncate">
            to {toLabel || "—"}
            {ccLabel && ` · cc ${ccLabel}`}
          </p>
        </div>
        {timestamp && (
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {format(new Date(timestamp), "MMM d, h:mm a")}
          </span>
        )}
      </Button>
      <div className="px-4 pb-4 pl-[52px] text-sm">
        {main ? (
          isHtml ? (
            <div
              className="leading-relaxed [&_p]:mb-2 [&_p:last-child]:mb-0"
              dangerouslySetInnerHTML={{ __html: convertResidualMarkdownInHtml(main) }}
            />
          ) : (
            <p className="whitespace-pre-wrap">{main}</p>
          )
        ) : (
          <p className="text-muted-foreground italic">(empty message)</p>
        )}
        {quoted && <OutboxQuotedBlock quoted={quoted} isHtml={isHtml} />}
        {/* Picking the message decides the recipient: Instantly addresses a
            reply to the sender of whatever it answers, so without this the
            composer can only ever reach whoever happened to write last. */}
        {onReplyTo && (
          <div className="mt-2 flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onReplyTo}
              className="gap-1.5 px-2 text-xs text-primary hover:text-primary [&_svg]:size-3"
            >
              <Reply className="size-3" />
              Reply to {replyTargetName ?? senderName}
            </Button>
            {onReplyAll && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onReplyAll}
                className="gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground [&_svg]:size-3"
                title="Answer this message with everyone on the thread in the To line"
              >
                <ReplyAll className="size-3" />
                Reply all
              </Button>
            )}
            {/* Same action as the Unibox — a stakeholder who joins the thread
                should be promotable from wherever the rep is standing. */}
            {onAddAsLead && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={addingLead}
                onClick={onAddAsLead}
                className="gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground [&_svg]:size-3"
                title="Add this person as a lead in the same organization"
              >
                {addingLead ? <Loader2 className="size-3 animate-spin" /> : <UserPlus className="size-3" />}
                Add as lead
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Matches the real panel's shape (title + 140px content area) so the
 *  Analytics chart grid doesn't jump size once real data replaces it —
 *  used for all four chart panels so they load and resolve as one row
 *  instead of popping in one at a time. */
function AnalyticsChartSkeleton() {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <Skeleton className="h-3 w-24 mb-3" />
      <div className="h-[140px] flex items-center gap-3">
        <Skeleton className="size-[110px] rounded-full shrink-0" />
        <div className="flex-1 space-y-2 min-w-0">
          <Skeleton className="h-2.5 w-full" />
          <Skeleton className="h-2.5 w-4/5" />
          <Skeleton className="h-2.5 w-3/5" />
        </div>
      </div>
    </div>
  );
}

// Cache keys for what this screen loads. Each loader writes its result here
// and the screen seeds its state from it, so reopening a campaign (or one
// whose leads were hover-prefetched) paints with data instead of a skeleton
// while a background request refreshes it.
const drawerKeys = {
  leads:      cacheKeys.campaignLeads,
  progress:   (id: string) => `/api/v1/campaigns/${id}/draft-progress`,
  replies:    cacheKeys.campaignReplies,
  regenJob:   (id: string) => `/api/v1/campaigns/${id}/regeneration-job`,
  report:     cacheKeys.campaignReport,
  llmCost:    cacheKeys.campaignLlmCost,
  comments:   cacheKeys.campaignComments,
  steps:      cacheKeys.campaignSteps,
  promptMeta: "/api/v1/settings/prompt-meta",
};

type CampaignLeadsResponse = Awaited<ReturnType<typeof fetchCampaignLeads>>;

function mapCampaignLeadRows(leadsRes: CampaignLeadsResponse): CampaignLead[] {
  const rawLeads = leadsRes.campaign_leads as CampaignLead[];
  return rawLeads.map((cl) => {
    // email_drafts is flattened to the STEP 1 draft here, because most of this
    // screen means "the opening email" when it says draft. That flattening also
    // threw the follow-up drafts away, so anything asking for step 2 found
    // nothing. Keep the full set alongside it for the Sequences tab.
    const allDrafts = [...getLeadDrafts(cl), ...(cl.followup_drafts ?? [])];
    const step1Draft = getLeadDraftForStep(cl, 1);
    return { ...cl, all_drafts: allDrafts, email_drafts: step1Draft ?? null };
  });
}

/** Full rows (bodies + sent thread) for the given campaign leads, one call each. */
async function fetchLeadDetails(token: string, campaignId: string, ids: string[]): Promise<CampaignLead[]> {
  const res = await Promise.all(
    ids.map((id) => fetchCampaignLeadDetail(token, campaignId, id).catch(() => null)),
  );
  return res.flatMap((r) =>
    r ? mapCampaignLeadRows(r as CampaignLeadsResponse).map((cl) => ({ ...cl, detail: true })) : [],
  );
}

/** Lay full rows over the light list. An open row missing from `fresh` (it
 *  was opened while the refresh ran) keeps the full row it already had,
 *  rather than dropping back to no body under the reader. */
function withDetails(
  list: CampaignLead[], fresh: CampaignLead[], prev: CampaignLead[], openIds: string[],
): CampaignLead[] {
  const byId = new Map(fresh.map((cl) => [cl.id, cl]));
  for (const p of prev) if (p.detail && openIds.includes(p.id) && !byId.has(p.id)) byId.set(p.id, p);
  return byId.size ? list.map((cl) => byId.get(cl.id) ?? cl) : list;
}

export function CampaignDetail({
  campaign,
  onBack,
}: {
  campaign: Campaign;
  onBack: () => void;
}) {
  const [campaignName, setCampaignName] = useState(campaign.name);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(campaign.name);
  const [savingName, setSavingName] = useState(false);
  const cachedLeadsRes = queryCache.getData<CampaignLeadsResponse>(drawerKeys.leads(campaign.id));
  const [campaignLeads, setCampaignLeads] = useState<CampaignLead[]>(
    () => (cachedLeadsRes ? mapCampaignLeadRows(cachedLeadsRes) : []),
  );
  const [progress, setProgress] = useState<DraftProgress | null>(
    () => queryCache.getData<DraftProgress>(drawerKeys.progress(campaign.id)) ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [editSubject, setEditSubject] = useState("");
  const [editBody, setEditBody] = useState("");
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenQuery, setRegenQuery] = useState("");
  const regenPanelRef = useRef<HTMLDivElement>(null);
  const regenTextareaRef = useRef<HTMLTextAreaElement>(null);
  const historyPanelRef = useRef<HTMLDivElement>(null);
  // Bulk regeneration: the confirm modal's server-resolved preview, the live job, and submit state.
  const [bulkRegenPreview, setBulkRegenPreview] = useState<{
    counts: { draft: number; failed: number; approved: number };
    skipped: RegenerationSkipped;
    isSubset: boolean;
    campaignLeadIds?: string[];
    /** 1 for the opening email, 2+ for a follow-up step. Carried through to the
     *  enqueue so the confirm modal cannot start a run against a different step
     *  from the one that was previewed. */
    stepNumber?: number;
  } | null>(null);
  const [bulkRegenSubmitting, setBulkRegenSubmitting] = useState(false);
  const [bulkRegenOpening, setBulkRegenOpening] = useState(false);
  const [regenJob, setRegenJob] = useState<RegenerationJobStatus | null>(
    () => queryCache.getData<{ job: RegenerationJobStatus | null }>(drawerKeys.regenJob(campaign.id))?.job ?? null,
  );
  const [cancellingJob, setCancellingJob] = useState(false);
  const [saving, setSaving] = useState(false);
  const [certifying, setCertifying] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  // campaign_lead ids whose regeneration this tab kicked off. The server only
  // starts reporting `draft_activity` on the next poll, so without this the row
  // shows its old (now superseded) status for up to a full refresh cycle.
  const [locallyRegenerating, setLocallyRegenerating] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [configOpen, setConfigOpen] = useState(false);
  const [leadsSort, setLeadsSort] = useState<CampaignLeadsSort>("az");
  // "followup_2" = step 2 is the next one owed; "followup_sent_2" = step 2 has
  // already gone. The old flat "followup"/"followup_sent" values are kept so an
  // existing selection does not break, but the dropdown now offers per-step ones.
  const [leadsDelivery, setLeadsDelivery] = useState<string>("all");
  const [leadsViewMode, setLeadsViewMode] = useState<"list" | "kanban">("list");
  const [historyOpen, setHistoryOpen] = useState(false);
  // Opening-email version history, fetched when "Version history" is pressed
  // (the list's has_versions decides whether the button shows). Tagged with
  // its draft id, so another lead's history can never show here.
  const [history, setHistory] = useState<{ draftId: string; versions: DraftVersion[] } | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [campaignSteps, setCampaignSteps] = useState<CampaignStepInput[]>([]);
  const [previewVersionId, setPreviewVersionId] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [viewTab, setViewTab] = useState<CampaignViewTab>("analytics");
  const [report, setReport] = useState<CampaignReportData | null>(
    () => queryCache.getData<CampaignReportData>(drawerKeys.report(campaign.id)) ?? null,
  );
  const [reportLoading, setReportLoading] = useState(false);
  const [llmCost, setLlmCost] = useState<CampaignLlmCost | null>(
    () => queryCache.getData<CampaignLlmCost>(drawerKeys.llmCost(campaign.id)) ?? null,
  );
  const [llmCostLoading, setLlmCostLoading] = useState(false);
  // Index into seqStepEdits pending removal, awaiting confirm — a step's text
  // and timing for every lead in the campaign is real work to lose to a
  // misclick, so this can no longer fire straight off the button.
  const [confirmRemoveStepIdx, setConfirmRemoveStepIdx] = useState<number | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [retryingAll, setRetryingAll] = useState(false);
  const [drawerLead, setDrawerLead] = useState<Lead | null>(null);
  const [drawerOrgId, setDrawerOrgId] = useState<string | null>(null);
  /** "View the email that bounced" — the dead thread is folded away, not
   *  deleted, so a disputed bounce can still be checked. Resets per selection. */
  const [bouncedThreadOpen, setBouncedThreadOpen] = useState(false);
  const [replaceTarget, setReplaceTarget] = useState<ReplaceLeadTarget | null>(null);
  const [replaceSubmitting, setReplaceSubmitting] = useState(false);
  const [replaceError, setReplaceError] = useState("");
  const [threads, setThreads] = useState<CampaignReplyThread[]>(
    () => queryCache.getData<{ threads: CampaignReplyThread[] }>(drawerKeys.replies(campaign.id))?.threads ?? [],
  );
  const [outboxFilter, setOutboxFilter] = useState<
    "all" | "action" | "certified" | "sending" | "sent" | "replied" | "bounced" | "followup" | "followup_sent" | AuthorFilterId
  >("all");
  const [outboxExpandOverrides, setOutboxExpandOverrides] = useState<Set<string>>(new Set());
  const [outboxReplyOpen, setOutboxReplyOpen] = useState(false);
  const [outboxReplyStartBlank, setOutboxReplyStartBlank] = useState(true);
  /** Which message the Outbox composer answers. null = newest inbound. */
  const [outboxReplyTargetId, setOutboxReplyTargetId] = useState<string | null>(null);
  /** Reply all seeds every participant into To; plain Reply seeds just one. */
  const [outboxReplyAll, setOutboxReplyAll] = useState(true);
  /** Participant the Add-as-lead dialog is open for, and its in-flight state. */
  const [outboxAddLeadFor, setOutboxAddLeadFor] = useState<string | null>(null);
  const [outboxSavingLead, setOutboxSavingLead] = useState(false);
  const [outboxNewReplyLoading, setOutboxNewReplyLoading] = useState(false);
  const [syncingReplies, setSyncingReplies] = useState(false);
  const syncHitTimesRef = useRef<number[]>([]);
  const lastDraftKickRef = useRef(0);
  const SYNC_RATE_LIMIT = 10;
  const SYNC_RATE_WINDOW_MS = 60_000;
  const [leadsSearch, setLeadsSearch] = useState("");
  const [selectedSequenceStep, setSelectedSequenceStep] = useState<number>(2);
  // seq edit state — initialized when selectedSequenceStep changes
  /** Sequences tab, middle column: which lead's own follow-up is open. */
  const [seqLeadId, setSeqLeadId] = useState<string | null>(null);
  /** Right panel shows either that lead's own email, or the shared template.
   *  Both are needed: the template still carries the delay and the writing
   *  instructions, and losing it would make a step uneditable. */
  const [seqPane, setSeqPane] = useState<"lead" | "template">("template");
  // Opens on ALL, not on a filtered subset. Defaulting to "due" showed 86 of
  // 100 leads and made the other 14 — the replied and the bounced — look like
  // they had vanished from the campaign. They stay in the list, labelled.
  // LEAD-level, not step-level. The old filters ("to be sent", "not written")
  // described one step, which made sense when the tab showed one step at a time.
  // The pane now shows every follow-up for the selected person, so a filter
  // about a single step answered a question nobody was asking — and read as
  // nonsense next to it ("To be sent (0)" beside a lead with three still to go).
  const [seqLeadFilter, setSeqLeadFilter] = useState<"all" | "active" | "replied" | "bounced" | "template">("all");
  const [seqLeadSearch, setSeqLeadSearch] = useState("");
  const [seqLeadRegenerating, setSeqLeadRegenerating] = useState<string | null>(null);
  /** Hold sending: campaign-wide, not per lead.
   *
   *  Instantly has no per-step pause, so holding stops the whole campaign. That
   *  is why this lives in the top bar rather than inside the Sequences panes —
   *  sitting beside a lead list it read as "hold this one lead", which it can
   *  never be. Verified live: a held campaign kept a queued follow-up 14 minutes
   *  past its due time, then released it 57s after resuming. Held mail is
   *  delayed, never lost. */
  const [holdBusy, setHoldBusy] = useState(false);
  const [holdConfirmOpen, setHoldConfirmOpen] = useState(false);
  /** "Fix & resume" modal for parts Instantly stopped by itself. */
  const [fixResumeOpen, setFixResumeOpen] = useState(false);
  const [sendAllWarnOpen, setSendAllWarnOpen] = useState(false);
  /** Leads waiting for the "Remove from campaign" confirm; null = closed. */
  const [removeIds, setRemoveIds] = useState<string[] | null>(null);
  const [removing, setRemoving] = useState(false);
  /** Tick boxes on the Leads tab (the Outbox keeps its own, checkedIds). */
  const [leadsCheckedIds, setLeadsCheckedIds] = useState<Set<string>>(new Set());
  const [usingDefault, setUsingDefault] = useState(false);
  const [pausedSticky, setPausedSticky] = useState(false);
  const aiBackPollsRef = useRef(0);
  /** Set when a bulk follow-up regeneration was refused because sending is live
   *  — drives the "Hold sending, then regenerate" prompt. */
  const [holdRequiredFor, setHoldRequiredFor] = useState<string | null>(null);
  /** Mirrors campaign.sendingHeldAt but is updated the moment hold/resume
   *  returns, so the banner appears without waiting for the parent to refetch
   *  the campaign list. Re-seeded whenever the prop changes. */
  const [heldAt, setHeldAt] = useState<string | null>(campaign.sendingHeldAt ?? null);
  const sendingHeld = !!heldAt;
  /** Editable follow-up waits, for the Steps pane. Held separately from
   *  campaignSteps so typing does not repeatedly re-save. */
  const [seqStepEdits, setSeqStepEdits] = useState<{ delay: number; delay_unit: "minutes" | "hours" | "days"; ai_instruction?: string | null; fallback_body?: string | null }[]>([]);
  /** Which step's fallback template is currently being rewritten by the AI. */
  const [seqFallbackRegenerating, setSeqFallbackRegenerating] = useState<number | null>(null);
  /** Campaign-wide follow-up guidance, and the per-step boxes above. */
  const [seqCampaignInstruction, setSeqCampaignInstruction] = useState("");
  /** Off = every follow-up is its step's default text; no AI call. */
  const [seqFollowupsAi, setSeqFollowupsAi] = useState(true);
  /** Which follow-up is being hand-edited, and its working copy. */
  const [seqEditingDraftId, setSeqEditingDraftId] = useState<string | null>(null);
  const [seqEditBody, setSeqEditBody] = useState("");
  // Set when Certify is pressed while the open draft has unsaved editor changes.
  // `bulk` = came from Certify / Certify all (ids undefined = every draft).
  const [certifyPrompt, setCertifyPrompt] = useState<{ bulk: boolean; ids?: string[] } | null>(null);
  const [seqEditSaving, setSeqEditSaving] = useState(false);
  /** Which follow-up has its regenerate box open, and what was typed into it.
   *  The opening email has always asked before regenerating; this one fired
   *  immediately, which spends a credit and replaces the email with no chance
   *  to say what was wrong with it. */
  const [seqRegenOpenFor, setSeqRegenOpenFor] = useState<string | null>(null);
  const [seqRegenQuery, setSeqRegenQuery] = useState("");
  /** Per-lead follow-up version history.
   *
   *  Loaded ON DEMAND rather than in an effect keyed on the open lead, unlike
   *  the opening email's history. The middle column invites clicking through
   *  dozens of leads, and a fetch per click to answer a question nobody asked is
   *  a lot of requests for a panel most people never open. The cost is that the
   *  button cannot know in advance whether there is anything to show, so it says
   *  so after opening instead of hiding itself. */
  const [seqVersions, setSeqVersions] = useState<DraftVersion[]>([]);
  /** Which draft's history panel is open. Keyed by draft id because the pane
   *  now shows every step at once, so "open" is no longer a single boolean. */
  const [seqHistoryOpen, setSeqHistoryOpen] = useState<string | null>(null);
  const [seqHistoryLoading, setSeqHistoryLoading] = useState(false);
  /** The historical version being read, or null for the current one. */
  const [seqPreviewVersion, setSeqPreviewVersion] = useState<DraftVersion | null>(null);
  const [seqRestoring, setSeqRestoring] = useState(false);
  /** True when the STORED body is the {{customBodyN}} placeholder and the editor is
   *  only showing sample text in its place. */
  const [seqStepSaving, setSeqStepSaving] = useState(false);
  const [comments, setComments] = useState<CampaignComment[]>(
    () => queryCache.getData<CampaignComment[]>(drawerKeys.comments(campaign.id)) ?? [],
  );
  const [commentBody, setCommentBody] = useState("");
  /** Tab badges from the leads list, used until the Discussion / Outbox tab
   *  itself is opened and loads the real thing. */
  const [listCounts, setListCounts] = useState<{ comments: number | null; pendingReplies: number | null }>(() => ({
    comments: cachedLeadsRes?.comment_count ?? null,
    pendingReplies: cachedLeadsRes?.pending_reply_count ?? null,
  }));
  const [commentsFetched, setCommentsFetched] = useState(false);
  const [repliesFetched, setRepliesFetched] = useState(false);
  const [loadingComments, setLoadingComments] = useState(false);
  const [sendingComment, setSendingComment] = useState(false);
  const commentsEndRef = useRef<HTMLDivElement | null>(null);
  const activeCampaignIdRef = useRef(campaign.id);

  const [systemPromptUpdatedAt, setSystemPromptUpdatedAt] = useState<string | null>(
    () => queryCache.getData<string | null>(drawerKeys.promptMeta) ?? null,
  );

  useEffect(() => {
    void queryCache.fetch(drawerKeys.promptMeta, async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return null;
      const res = await fetch("/api/v1/settings/prompt-meta", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const json = await res.json();
      return (json.data?.updatedAt ?? null) as string | null;
    }, { maxAgeMs: 60_000 }).then(setSystemPromptUpdatedAt).catch(() => {});
  }, []);

  const { loadCampaigns, session: appSession } = useApp();
  const { can, seesAll } = useAccess();
  // Options/Sequences are shared campaign-wide settings (spec §5 — a campaign
  // is a container that can hold leads owned by several lead owners at once).
  // Members with campaigns:all may always change them. Others only when they are
  // the sole lead owner in this campaign; otherwise editing would silently change
  // what a teammate's leads send under. The server decides (can_edit_settings)
  // and re-checks on write — this only mirrors its verdict into the controls.
  const sharedOk = seesAll("campaigns") || campaign.canEditSettings === true;
  const canEditSettings = sharedOk && can("campaigns:write");
  /** Per-lead edits: draft text, attachments, replace / remove leads. */
  const canWrite = can("campaigns:write");
  /** AI drafts (spends LLM). The whole-campaign runs also need the shared rule. */
  const canGenerate = can("campaigns:generate");
  const canGenerateAll = canGenerate && sharedOk;
  /** Certify, send, hold (sends email). Resume is campaign-wide: also the shared rule. */
  const canSend = can("campaigns:send");

  const loadComments = useCallback(async (campaignId: string, quiet = false) => {
    if (!appSession?.access_token) return;
    if (!quiet) setLoadingComments(true);
    try {
      const token = appSession.access_token;
      const next = await queryCache.fetch(drawerKeys.comments(campaignId), () => fetchCampaignComments(token, campaignId));
      if (activeCampaignIdRef.current !== campaignId) return;
      setCommentsFetched(true);
      setComments((current) => {
        if (!quiet) return next;
        const byId = new Map(current.map((comment) => [comment.id, comment]));
        for (const comment of next) byId.set(comment.id, comment);
        return [...byId.values()].sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
        );
      });
    } catch (loadError) {
      if (!quiet) toast.error((loadError as Error).message || "Could not load the discussion");
    } finally {
      if (!quiet && activeCampaignIdRef.current === campaignId) setLoadingComments(false);
    }
  }, [appSession?.access_token]);

  async function handleSendComment() {
    if (!appSession?.access_token || sendingComment || !commentBody.trim()) return;
    const body = commentBody.trim();
    setSendingComment(true);
    try {
      const comment = await postCampaignComment(appSession.access_token, campaign.id, body);
      setComments((current) => [...current, comment]);
      setCommentBody("");
    } catch (sendError) {
      toast.error((sendError as Error).message || "Could not send the message");
    } finally {
      setSendingComment(false);
    }
  }

  async function handleToggleCommentReaction(commentId: string, emoji: string) {
    if (!appSession?.access_token) return;
    try {
      const reactions = await toggleCampaignCommentReaction(
        appSession.access_token,
        campaign.id,
        commentId,
        emoji,
      );
      setComments((current) =>
        current.map((comment) =>
          comment.id === commentId ? { ...comment, reactions } : comment,
        ),
      );
    } catch (error) {
      toast.error((error as Error).message || "Could not update reaction");
      throw error;
    }
  }

  useEffect(() => {
    activeCampaignIdRef.current = campaign.id;
    setComments(queryCache.getData<CampaignComment[]>(drawerKeys.comments(campaign.id)) ?? []);
    setCommentBody("");
    setCommentsFetched(false);
    // Loaded when the Discussion tab opens (below), not on every drawer open;
    // the tab badge reads the count the leads list carries until then.
  }, [campaign.id]);

  useEffect(() => {
    if (viewTab !== "discussion") return;
    void loadComments(campaign.id);
    return everyWhileVisible(() => void loadComments(campaign.id, true), 30_000);
  }, [campaign.id, viewTab, loadComments]);

  useEffect(() => {
    if (viewTab !== "discussion") return;
    commentsEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [comments, viewTab]);

  useEffect(() => {
    setCampaignName(campaign.name);
    setNameDraft(campaign.name);
    setEditingName(false);
  }, [campaign.id, campaign.name]);

  useEffect(() => {
    setHeldAt(campaign.sendingHeldAt ?? null);
  }, [campaign.id, campaign.sendingHeldAt]);

  /**
   * Hold sending on this campaign, or let it go again.
   *
   * There is no per-step version of this and there cannot be — Instantly pauses
   * whole campaigns only. Other steps are days apart, so holding them costs a
   * delay and nothing else.
   *
   * The banner reads local `heldAt` (set below at once); the held flag also
   * lives on the campaign row the parent owns, so the list is reloaded too.
   */
  async function handleToggleHold(hold: boolean) {
    setHoldBusy(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      if (hold) {
        await holdCampaignSending(session.access_token, campaign.id);
        toast.success("Sending held — nothing further will go out until you resume");
      } else {
        await resumeCampaign(session.access_token, campaign.id);
        toast.success("Sending resumed");
      }
      setHeldAt(hold ? new Date().toISOString() : null);
      // Refresh the campaigns list ourselves (status / held flag on other
      // screens) instead of relying on the cache refetching it after any
      // campaign write.
      void loadCampaigns(session.access_token);
      setHoldConfirmOpen(false);
      // Arrived here from a blocked "regenerate every follow-up": now that
      // sending is stopped, carry on into the run the user actually asked for
      // rather than making them find the button again.
      const pendingStep = holdRequiredFor ? Number(holdRequiredFor.replace("step-", "")) : null;
      setHoldRequiredFor(null);
      if (hold && pendingStep && Number.isFinite(pendingStep)) {
        void openBulkRegenerate(undefined, pendingStep);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setHoldBusy(false);
    }
  }

  async function handleSaveName() {
    const trimmed = nameDraft.trim();
    if (!trimmed || trimmed === campaignName) {
      setEditingName(false);
      setNameDraft(campaignName);
      return;
    }
    setSavingName(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const result = await patchCampaignConfig(session.access_token, campaign.id, { name: trimmed });
      if (result.sync_errors.length > 0) {
        toast.warning("Renamed, but Instantly sync had errors: " + result.sync_errors[0]);
      } else {
        toast.success("Campaign renamed");
      }
      setCampaignName(trimmed);
      setEditingName(false);
      if (appSession?.access_token) void loadCampaigns(appSession.access_token);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSavingName(false);
    }
  }

  /** The rows whose emails are on screen (open Outbox lead, open Sequences
   *  lead). A ref, so the pollers' loadData always reads the current ones. */
  const openLeadIdsRef = useRef<string[]>([]);

  /** `knownProgress`: the drafting poll already has fresh numbers, don't ask twice. */
  const loadData = useCallback(async (knownProgress?: DraftProgress) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const token = session.access_token;
    const openIds = openLeadIdsRef.current;
    // Through the cache: joins a hover prefetch already in flight and leaves
    // the result for the next visit. The list has no email bodies; the open
    // lead's come in alongside, so a refresh never blanks the open email.
    const [leadsRes, prog, details] = await Promise.all([
      queryCache.fetch(drawerKeys.leads(campaign.id), () => fetchCampaignLeads(token, campaign.id)),
      knownProgress ?? queryCache.fetch(drawerKeys.progress(campaign.id), () => fetchDraftProgress(token, campaign.id)),
      fetchLeadDetails(token, campaign.id, openIds),
    ]);
    const leads = mapCampaignLeadRows(leadsRes);
    setCampaignLeads((prev) => withDetails(leads, details, prev, openLeadIdsRef.current));
    setListCounts({ comments: leadsRes.comment_count ?? null, pendingReplies: leadsRes.pending_reply_count ?? null });
    setProgress(prog);
    return leads;
  }, [campaign.id]);

  const loadRegenJob = useCallback(async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return null;
      const token = session.access_token;
      const { job } = await queryCache.fetch(drawerKeys.regenJob(campaign.id), () => fetchRegenerationJob(token, campaign.id));
      setRegenJob(job);
      return job;
    } catch {
      return null;
    }
  }, [campaign.id]);

  const loadReplies = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const token = session.access_token;
    const { threads: t } = await queryCache.fetch(drawerKeys.replies(campaign.id), () => fetchCampaignReplies(token, campaign.id));
    setThreads(t);
    setRepliesFetched(true);
  }, [campaign.id]);

  const runSyncReplies = useCallback(async (opts?: { silent?: boolean }) => {
    const now = Date.now();
    syncHitTimesRef.current = syncHitTimesRef.current.filter(
      (t) => now - t < SYNC_RATE_WINDOW_MS,
    );
    if (syncHitTimesRef.current.length >= SYNC_RATE_LIMIT) {
      if (!opts?.silent) toast.warning("Please wait a few seconds before trying again.");
      return;
    }
    syncHitTimesRef.current.push(now);

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    setSyncingReplies(true);
    try {
      const result = await syncCampaignReplies(session.access_token, campaign.id);
      await Promise.all([loadReplies(), loadData()]);
      if (!opts?.silent) {
        if (result.backfilled > 0) {
          toast.success(`Synced ${result.backfilled} missed repl${result.backfilled === 1 ? "y" : "ies"} from Instantly`);
        } else {
          toast.success("Replies are up to date");
        }
      }
    } catch (e) {
      if (!opts?.silent) toast.error((e as Error).message);
    } finally {
      setSyncingReplies(false);
    }
  }, [campaign.id, loadData, loadReplies]);

  useEffect(() => {
    setOutboxReplyOpen(false);
    setOutboxReplyStartBlank(true);
    setOutboxReplyTargetId(null);
    setOutboxReplyAll(true);
  }, [selectedId]);

  // Clicking "Regenerate" only reveals a collapsed panel below the button —
  // easy to miss if it lands below the fold, which reads as "nothing happened."
  // Scroll it into view and focus the textarea so the click has an unmistakable result.
  useEffect(() => {
    if (!regenOpen) return;
    const id = requestAnimationFrame(() => {
      regenPanelRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      regenTextareaRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [regenOpen]);

  // Same fix as Regenerate: "Version history" only reveals a panel below the
  // button, which can land off-screen and read as a dead click.
  useEffect(() => {
    if (!historyOpen) return;
    const id = requestAnimationFrame(() => {
      historyPanelRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
    return () => cancelAnimationFrame(id);
  }, [historyOpen]);

  /** The "AI draft" button — the only thing that starts an LLM reply now.
   *  Opening the composer no longer generates anything on its own. */
  async function handleGenerateOutboxReply(campaignLeadId: string) {
    setOutboxNewReplyLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      await generateReplyDraftForThread(session.access_token, { campaign_lead_id: campaignLeadId });
      await loadReplies();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setOutboxNewReplyLoading(false);
    }
  }

  useEffect(() => {
    // Skeleton only when nothing is cached for this campaign yet; otherwise the
    // cached rows stay up while this refreshes them.
    setLoading(queryCache.getData(drawerKeys.leads(campaign.id)) === undefined);
    // Replies (the heavy Outbox call) load when the Outbox tab opens, below.
    void loadRegenJob();
    loadData()
      .then((leads) => {
        if (leads && leads.length === 1) {
          setSelectedId(leads[0].id);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- campaign.id is inside loadData
  }, [loadData, loadRegenJob]);

  // Reply threads load when the Outbox opens (and refresh on each visit, so
  // Unibox Generate/Save shows up without remounting the drawer). Pulling
  // missed replies from Instantly is the Sync button's job: the webhook and
  // the unibox sync already cover it, and running it on every visit cost
  // 20-80 s of Instantly calls nobody asked for.
  useEffect(() => {
    if (viewTab !== "outbox") return;
    void loadReplies();
  }, [viewTab, loadReplies]);

  // The report refreshes when the tab opens, when leads are added/removed, on a
  // send, and when drafting starts or finishes — not on every progress tick
  // (progress.failed moved on each poll while drafting, re-reading the campaign).
  const draftingNow = !!progress && (progress.generating + progress.pending) > 0;
  useEffect(() => {
    if (viewTab !== "analytics") return;
    let cancelled = false;
    // Spinner only when there is no report (cached or loaded) to show yet.
    setReportLoading(queryCache.getData(drawerKeys.report(campaign.id)) === undefined);
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || cancelled) return;
      try {
        const token = session.access_token;
        const data = await queryCache.fetch(drawerKeys.report(campaign.id), () => fetchCampaignReport(token, campaign.id));
        if (!cancelled) setReport(data);
      } catch {
        if (!cancelled) setReport(null);
      } finally {
        if (!cancelled) setReportLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [viewTab, campaign.id, campaignLeads.length, progress?.sent, draftingNow]);

  useEffect(() => {
    if (viewTab !== "analytics") return;
    let cancelled = false;
    setLlmCostLoading(queryCache.getData(drawerKeys.llmCost(campaign.id)) === undefined);
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || cancelled) return;
      try {
        const token = session.access_token;
        const data = await queryCache.fetch(drawerKeys.llmCost(campaign.id), () => fetchCampaignLlmCost(token, campaign.id));
        if (!cancelled) setLlmCost(data);
      } catch {
        if (!cancelled) setLlmCost(null);
      } finally {
        if (!cancelled) setLlmCostLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [viewTab, campaign.id]);

  // Loaded eagerly (not gated to the Sequences tab) because the Leads/Outbox
  // "Follow-up due/sent" filters and the Analytics step-performance panel both
  // need campaignSteps too — gating this to viewTab==="sequences" left those
  // filters silently empty until the user happened to open Sequences first.
  useEffect(() => {
    let cancelled = false;
    const applySteps = ({ steps, followup_instruction, followups_ai_enabled }: Awaited<ReturnType<typeof fetchCampaignSteps>>) => {
      setSeqCampaignInstruction(followup_instruction ?? "");
      setSeqFollowupsAi(followups_ai_enabled ?? true);
      // ai_instruction and fallback_body ride along deliberately. Dropping
      // them here left both boxes EMPTY on every fresh load while the text
      // sat safely in the database - and worse, a Save from that screen
      // wrote the empty box back over it (client campaign, 18 Sep 2026).
      const mapped = steps.map((s) => ({
        step_order: s.step_order, subject: s.subject, body: s.body,
        delay: s.delay, delay_unit: s.delay_unit,
        ai_instruction: s.ai_instruction ?? null, fallback_body: s.fallback_body ?? null,
      }));
      setCampaignSteps(mapped);
      const followUps = mapped.filter((s) => s.step_order > 1);
      if (followUps.length > 0) {
        setSelectedSequenceStep((prev) =>
          followUps.some((s) => s.step_order === prev) ? prev : followUps[0].step_order,
        );
      }
    };
    // Cached steps paint at once; the request below refreshes them.
    const cachedSteps = queryCache.getData<Awaited<ReturnType<typeof fetchCampaignSteps>>>(drawerKeys.steps(campaign.id));
    if (cachedSteps) applySteps(cachedSteps);
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || cancelled) return;
      try {
        const token = session.access_token;
        const res = await queryCache.fetch(drawerKeys.steps(campaign.id), () => fetchCampaignSteps(token, campaign.id));
        if (!cancelled) applySteps(res);
      } catch {
        if (!cancelled) setCampaignSteps([]);
      }
    })();
    return () => { cancelled = true; };
  }, [campaign.id]);

  useEffect(() => {
    if (!progress) return;
    if (progress.pending === 0) { setPausedSticky(false); aiBackPollsRef.current = 0; }
    else if (progress.ai_available === false) { setPausedSticky(true); aiBackPollsRef.current = 0; }
    else if (progress.ai_available === true && ++aiBackPollsRef.current >= 2) setPausedSticky(false);
  }, [progress]);

  // Drafting: one light /draft-progress poll (was leads list + progress + open
  // rows every 3 s, and forever while the AI key was dead: ~3,600 calls an hour
  // per open drawer, 6-12 Nov). 10 s while numbers move; 60 s once nothing moved
  // for a minute or drafting is paused for credits. The leads list reloads only
  // when a number changed. A bulk regeneration has its own poll below, so this
  // one stands down then (two timers used to load the same data twice).
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const drafting = !!progress && progress.generating + progress.pending > 0;
  const regenActive = !!regenJob?.active;
  useEffect(() => {
    if (!drafting || regenActive) return;
    let sig = JSON.stringify(progressRef.current);
    let changedAt = Date.now(), polledAt = 0, busy = false;
    return everyWhileVisible(() => {
      const slow = progressRef.current?.ai_available === false || Date.now() - changedAt >= QUIET_MS;
      if (busy || (slow && Date.now() - polledAt < SLOW_POLL_MS)) return;
      busy = true;
      polledAt = Date.now();
      void (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (!session) return;
          const prog = await queryCache.fetch(drawerKeys.progress(campaign.id), () => fetchDraftProgress(session.access_token, campaign.id));
          const next = JSON.stringify(prog);
          if (next !== sig) { sig = next; changedAt = Date.now(); await loadData(prog); }
          else setProgress(prog);
          // The worker's batch chain dies after ~5 hops; the watchdog takes 10-20
          // minutes to notice. While someone is watching, ask once a minute (the
          // server only restarts what has really stopped), never while the AI is out.
          // The kick needs campaigns:generate + the shared rule (403 otherwise), so only those ask.
          if (canGenerateAll && prog.ai_available !== false && Date.now() - lastDraftKickRef.current >= 60_000) {
            lastDraftKickRef.current = Date.now();
            void kickDraftGeneration(session.access_token, campaign.id).catch(() => {});
          }
        } catch { /* next tick */ } finally { busy = false; }
      })();
    }, FAST_POLL_MS);
  }, [drafting, regenActive, campaign.id, loadData, canGenerateAll]);

  // A bulk regeneration runs entirely server-side, so the only way to see it
  // advance is to ask. Same pacing as drafting: the job every 10 s (60 s once it
  // has not moved for a minute); the leads list only when its numbers moved. On
  // the tick where it stops being active, the list refreshes once more so the
  // final drafts are on screen.
  const sendingHeldRef = useRef(sendingHeld);
  sendingHeldRef.current = sendingHeld;
  useEffect(() => {
    if (!regenActive) return;
    let lastKick = 0, sig = "", changedAt = Date.now(), polledAt = 0, busy = false;
    return everyWhileVisible(() => {
      const slow = Date.now() - changedAt >= QUIET_MS;
      if (busy || (slow && Date.now() - polledAt < SLOW_POLL_MS)) return;
      busy = true;
      polledAt = Date.now();
      void (async () => {
        try {
          const job = await loadRegenJob();
          const next = job ? `${job.processed}/${job.succeeded}/${job.failed}/${job.active}` : "none";
          if (!sig && job?.active) sig = next; // first tick of a running job: the list on screen matches it
          else if (next !== sig) { sig = next; changedAt = Date.now(); await loadData(); }
          // The worker's batch chain dies after ~5 hops on the platform. While
          // someone is watching, a job quiet for a minute gets a fresh kick from
          // here (see regeneration-job/kick) rather than waiting on the watchdog.
          if (canGenerate && job?.active && progressRef.current?.ai_available !== false) {
            const quietMs = Date.now() - Date.parse(job.heartbeat_at ?? job.started_at ?? job.created_at);
            if (quietMs > 60_000 && Date.now() - lastKick > 60_000) {
              lastKick = Date.now();
              const { data: { session } } = await supabase.auth.getSession();
              if (session) void kickRegenerationJob(session.access_token, campaign.id).catch(() => {});
            }
          }
          if (job && !job.active) {
            const done = job.status === "completed";
            // The run releases the hold it was started under; say so, or the
            // amber banner and the toast contradict each other.
            const resumed = done && sendingHeldRef.current && !job.sending_held;
            if (resumed) setHeldAt(null);
            const tail = resumed ? " — sending resumed" : "";
            if (done && job.failed > 0) {
              toast.warning(`Regenerated ${job.succeeded} draft${job.succeeded !== 1 ? "s" : ""}; ${job.failed} failed${tail}`);
            } else if (done) {
              toast.success(`${job.succeeded} draft${job.succeeded !== 1 ? "s" : ""} regenerated${tail}`);
            }
          }
        } finally { busy = false; }
      })();
    }, FAST_POLL_MS);
  }, [regenActive, loadRegenJob, loadData, campaign.id, canGenerate]);

  const selected = campaignLeads.find((cl) => cl.id === selectedId) ?? null;

  useEffect(() => {
    if (selected?.email_drafts) {
      setEditSubject(selected.email_drafts.subject ?? "");
      setEditBody(selected.email_drafts.body ?? "");
    } else {
      setEditSubject("");
      setEditBody("");
    }
    setRegenOpen(false);
    setRegenQuery("");
    setHistoryOpen(false);
    setPreviewVersionId(null);
    setError("");
    setOutboxExpandOverrides(new Set());
    setBouncedThreadOpen(false);
  }, [selected?.id, selected?.email_drafts?.subject, selected?.email_drafts?.body]);

  const versions = history && history.draftId === selected?.email_drafts?.id ? history.versions : [];

  async function toggleHistory() {
    if (historyOpen) { setHistoryOpen(false); return; }
    const draftId = selected?.email_drafts?.id;
    if (!draftId) return;
    if (history?.draftId !== draftId) {
      setHistoryLoading(true);
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;
        const { versions: v } = await fetchDraftHistory(session.access_token, draftId);
        setHistory({ draftId, versions: v });
      } catch {
        setHistory({ draftId, versions: [] });
      } finally {
        setHistoryLoading(false);
      }
    }
    setHistoryOpen(true);
  }

  // Regenerating a few times in one sitting is normal, and a date-only label
  // then renders a row of identical "Aug 3" chips that look like they came from
  // somewhere else entirely. Show the clock time instead whenever every version
  // lands on the same calendar day; keep the date once history spans days.
  const versionsSpanOneDay =
    versions.length > 0 &&
    new Set(versions.map((v) => new Date(v.created_at).toDateString())).size === 1;

  // Sort days in calendar order (Mon–Sun) before display.
  // Object.entries() returns JSON key insertion order which is arbitrary.
  const DAY_ORDER = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
  const activeDays = DAY_ORDER
    .filter((k) => campaign.sendDays?.[k])
    .map((k) => DAY_SHORT[k] ?? k);

  const draftReadyLeads = campaignLeads.filter((cl) => cl.email_drafts?.status === "draft");
  const sendReadyLeads = campaignLeads.filter((cl) =>
    (cl.email_drafts?.status === "approved" || cl.crm_status === "approved") &&
    cl.email_drafts?.status !== "sent" &&
    cl.crm_status !== "sent"
  );
  const certifiedCount = sendReadyLeads.length;
  const isGenerating = progress ? (progress.generating + progress.pending) > 0 : false;
  const progressPct = progress && progress.total > 0
    ? Math.round(((progress.draft + progress.approved + progress.sent + progress.failed) / progress.total) * 100)
    : 0;
  const progressCompleted = progress
    ? progress.draft + progress.approved + progress.sent + progress.failed
    : 0;

  /**
   * What this lead is doing right now, if anything. The server reports it from
   * the live `generating` row; `locallyRegenerating` covers the gap between
   * clicking Regenerate and the next poll, so the badge never blinks back to
   * "No draft" in between.
   */
  function getDraftActivity(cl: CampaignLead): DraftActivity {
    if (locallyRegenerating.has(cl.id)) return "regenerating";
    return cl.draft_activity ?? null;
  }

  function getDisplayStatus(cl: CampaignLead): string {
    const activity = getDraftActivity(cl);
    if (activity) return DRAFT_ACTIVITY_LABEL[activity];
    // Prefer delivery outcome over draft status once mail has left (or bounced) —
    // otherwise a bounced lead still reads as "Sent" because email_drafts stays sent.
    const delivery = deliveryBucket(cl);
    if (delivery !== "not_queued") return deliveryLabel(cl);
    if (cl.email_drafts?.status) return DRAFT_STATUS_LABEL[cl.email_drafts.status] ?? cl.crm_status;
    if (cl.crm_status === "new" || cl.crm_status === "enriched") return waitingLabel;
    return cl.crm_status;
  }

  function getStatusColor(cl: CampaignLead): PillColor {
    if (getDraftActivity(cl)) return DRAFT_STATUS_COLOR.generating;
    const delivery = deliveryBucket(cl);
    if (delivery !== "not_queued") return DELIVERY_PILL_COLOR[delivery];
    const ds = cl.email_drafts?.status;
    if (ds && DRAFT_STATUS_COLOR[ds]) return DRAFT_STATUS_COLOR[ds];
    return "neutral";
  }

  const [attaching, setAttaching] = useState(false);
  const attachInputRef = useRef<HTMLInputElement>(null);

  // A file change rewrites this lead's unsent draft and reloads it, which would
  // wipe text typed in the editor, so ask for a save first.
  function blockedByUnsavedEdits() {
    if (!hasUnsavedEdits) return false;
    toast.error("Save or discard your edits to this email first");
    return true;
  }

  async function handleLeadAttachmentUpload(list: FileList | null) {
    if (!selected) return;
    if (blockedByUnsavedEdits()) { if (attachInputRef.current) attachInputRef.current.value = ""; return; }
    let own = selected.attachment?.source === "lead" ? selected.attachment.files.length : 0;
    // Bad files out first, so one can't take a slot from a good file.
    const picked = Array.from(list ?? []).filter((f) => {
      const why = f.size > ATTACHMENT_MAX_BYTES ? "is over 25 MB" : !ATTACHMENT_ALLOWED.has(f.type) ? "is not a PDF, Word, Excel, PNG or JPG file" : "";
      if (why) toast.error(`${f.name} ${why}`);
      return !why;
    });
    setAttaching(true);
    let added = 0;
    let skipped = 0;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      // One at a time: the route appends to the lead's list.
      for (const file of picked) {
        if (own >= ATTACHMENT_MAX_FILES) { skipped++; continue; }
        try {
          await uploadCampaignLeadAttachment(session.access_token, selected.id, file);
          added++;
          own++;
        } catch (e) {
          toast.error(`${file.name}: ${(e as Error).message}`);
        }
      }
      if (skipped) toast.error(`Up to ${ATTACHMENT_MAX_FILES} files per lead; ${skipped} skipped`);
      if (added) toast.success(`${added} file${added === 1 ? "" : "s"} added for this lead. Links in its unsent first email are updated`);
      await loadData();
    } finally {
      setAttaching(false);
      if (attachInputRef.current) attachInputRef.current.value = "";
    }
  }

  async function handleLeadAttachmentRemove(path: string) {
    if (!selected || blockedByUnsavedEdits()) return;
    setAttaching(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      await removeCampaignLeadAttachment(session.access_token, selected.id, path);
      toast.success("File removed for this lead");
      await loadData();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAttaching(false);
    }
  }

  async function handleSaveEdit() {
    if (!selected?.email_drafts?.id || selectedBodyPending) return;
    setSaving(true);
    setError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      await editDraft(session.access_token, selected.email_drafts.id, editSubject, editBody);
      toast.success("Draft saved");
      await loadData();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleReopen() {
    if (!selected?.email_drafts?.id) return;
    setCertifying(true);
    setError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      await reopenDraft(session.access_token, selected.email_drafts.id);
      toast.success("Certification undone — draft is editable again");
      await loadData();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCertifying(false);
    }
  }

  async function handleRestoreVersion(versionId: string) {
    setRestoring(true);
    setError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      await restoreDraftVersion(session.access_token, versionId);
      setPreviewVersionId(null);
      toast.success("Version restored");
      await loadData();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRestoring(false);
    }
  }

  function loadVersionPreview(v: { id: string; subject: string | null; body: string | null }) {
    setPreviewVersionId(v.id);
    setEditSubject(v.subject ?? "");
    setEditBody(v.body ?? "");
  }

  const isPreviewingHistory = previewVersionId !== null && previewVersionId !== selected?.email_drafts?.id;

  // The system prompt (Settings) can be edited after a draft was already generated.
  // Only a not-yet-sent "draft" is safe to silently regenerate — anything approved/sent
  // reflects a human decision and shouldn't be nudged.
  const isPromptStaleForSelected =
    selected?.email_drafts?.status === "draft" &&
    !!systemPromptUpdatedAt &&
    !!selected.email_drafts.created_at &&
    new Date(systemPromptUpdatedAt).getTime() > new Date(selected.email_drafts.created_at).getTime();

  /** The open lead's row is still the list's (no body yet). The editor waits
   *  for the body, so nothing can save an empty one over the real text. */
  const selectedBodyPending = !!selected?.email_drafts && selected.email_drafts.body === undefined;

  /** The open draft has edits in the editor that "Save edits" has not stored. */
  const hasUnsavedEdits = !!selected?.email_drafts
    && (editBody !== (selected.email_drafts.body ?? "") || editSubject !== (selected.email_drafts.subject ?? ""));

  /** `edits` decides what happens to unsaved changes: store them first, or
   *  certify the stored draft as-is. */
  async function handleCertifyOne(draftId: string, edits: "save" | "discard" = "discard") {
    setCertifyPrompt(null);
    setCertifying(true);
    setError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      // Certify approves what is STORED. Edits sit in editSubject/editBody until
      // "Save edits" is pressed, so certifying straight after typing sent the
      // original AI draft and silently dropped the edit (seen with a hand-built
      // table, 9 Oct 2026). The button now asks which one is meant.
      if (edits === "save" && selected?.email_drafts?.id === draftId) {
        await editDraft(session.access_token, draftId, editSubject, editBody);
      }
      await approveDraft(session.access_token, draftId);
      toast.success("Draft certified");
      await loadData();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCertifying(false);
    }
  }

  async function handleBulkCertify(draftIds?: string[], edits?: "save" | "discard") {
    const ids = draftIds ?? campaignLeads
      .filter((cl) => cl.email_drafts?.status === "draft")
      .map((cl) => cl.email_drafts!.id);
    if (ids.length === 0) return;
    // Bulk certify approves STORED drafts too, so unsaved edits in the open
    // draft would be dropped exactly like a single Certify. Ask first.
    const openId = selected?.email_drafts?.id;
    if (!edits && hasUnsavedEdits && openId && ids.includes(openId)) {
      setCertifyPrompt({ bulk: true, ids: draftIds });
      return;
    }
    setCertifyPrompt(null);
    setCertifying(true);
    setError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      if (edits === "save" && openId) await editDraft(session.access_token, openId, editSubject, editBody);
      await bulkApproveDrafts(session.access_token, ids);
      toast.success(`${ids.length} draft${ids.length !== 1 ? "s" : ""} certified`);
      setCheckedIds(new Set());
      await loadData();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCertifying(false);
    }
  }

  async function handleCertifyAll() {
    await handleBulkCertify();
  }

  /**
   * Open the bulk-regenerate confirm modal. The counts come from the server, not
   * from what this component happens to have loaded — an employee's "all" is
   * only their own assigned leads, and that boundary is resolved server-side.
   */
  async function openBulkRegenerate(campaignLeadIds?: string[], stepNumber?: number) {
    // Rewriting every follow-up takes minutes, and Instantly keeps sending
    // throughout — each mail that leaves mid-run carries the old text while the
    // screen reports success. The server refuses this too (HOLD_REQUIRED); this
    // is the same rule caught early, so the user gets one button that holds and
    // regenerates instead of an error they have to act on and retry.
    if ((stepNumber ?? 1) > 1 && !sendingHeld
        && (campaign.status === "Live" || campaign.status === "Scheduled")) {
      setHoldRequiredFor(`step-${stepNumber}`);
      setHoldConfirmOpen(true);
      return;
    }
    setBulkRegenOpening(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const preview = await previewRegeneration(session.access_token, campaign.id, campaignLeadIds, stepNumber);
      if (preview.eligible === 0) {
        toast.info(
          (stepNumber ?? 1) > 1
            ? "No follow-ups are eligible — already-sent ones cannot be rewritten."
            : "No drafts are eligible — certified and sent emails are not regenerated in bulk.",
        );
        return;
      }
      setBulkRegenPreview({
        counts: preview.by_status,
        skipped: preview.skipped,
        isSubset: !!campaignLeadIds?.length,
        campaignLeadIds,
        stepNumber,
      });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBulkRegenOpening(false);
    }
  }

  async function submitBulkRegenerate(instruction: string) {
    if (!bulkRegenPreview) return;
    setBulkRegenSubmitting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const { total } = await regenerateCampaignDrafts(session.access_token, campaign.id, {
        campaignLeadIds: bulkRegenPreview.campaignLeadIds,
        customInstruction: instruction || undefined,
        stepNumber: bulkRegenPreview.stepNumber,
      });
      toast.success(`Regenerating ${total} draft${total !== 1 ? "s" : ""} in the background`);
      setBulkRegenPreview(null);
      setCheckedIds(new Set());
      await loadRegenJob();
      await loadData();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBulkRegenSubmitting(false);
    }
  }

  async function handleCancelRegenJob() {
    setCancellingJob(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const { remaining } = await cancelRegenerationJob(session.access_token, campaign.id);
      toast.success(`Regeneration cancelled — ${remaining} lead${remaining !== 1 ? "s" : ""} left untouched`);
      await loadRegenJob();
      await loadData();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCancellingJob(false);
    }
  }

  function markRegenerating(campaignLeadIds: string[], on: boolean) {
    setLocallyRegenerating((prev) => {
      const next = new Set(prev);
      for (const id of campaignLeadIds) { if (on) next.add(id); else next.delete(id); }
      return next;
    });
  }

  async function handleRegenerate() {
    if (!selected?.email_drafts?.id) return;
    // An instruction is required. With an empty box this used to fall through to
    // a from-scratch rewrite, so one button meant two different things depending
    // on whether a field had text in it — and pressing it twice with the same
    // instruction produced byte-identical drafts, which read as "regenerate does
    // nothing". Rewriting from scratch has its own labelled button
    // ("Regenerate using new system prompt").
    if (!regenQuery.trim()) return;
    const clId = selected.id;
    setRegenerating(true);
    markRegenerating([clId], true);
    setRegenOpen(false);
    setError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const { draft } = await regenerateDraft(session.access_token, selected.email_drafts.id, regenQuery || undefined);
      setEditSubject(draft.subject ?? "");
      setEditBody(draft.body ?? "");
      setRegenQuery("");
      toast.success("Draft regenerated");
      await loadData();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRegenerating(false);
      markRegenerating([clId], false);
    }
  }

  async function handleRegenerateWithNewPrompt() {
    if (!selected?.email_drafts?.id) return;
    const clId = selected.id;
    setRegenerating(true);
    markRegenerating([clId], true);
    setError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const { draft } = await regenerateDraft(session.access_token, selected.email_drafts.id);
      setEditSubject(draft.subject ?? "");
      setEditBody(draft.body ?? "");
      toast.success("Draft regenerated with the updated system prompt");
      await loadData();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRegenerating(false);
      markRegenerating([clId], false);
    }
  }

  async function handleSend(campaignLeadIds?: string[]) {
    setSending(true);
    setError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const toSend = campaignLeadIds?.length ?? sendReadyLeads.length;
      if (toSend === 0) {
        setError("No certified leads to send.");
        return;
      }
      const result = await sendApprovedLeads(
        session.access_token,
        campaign.id,
        campaignLeadIds?.length ? { campaignLeadIds } : undefined,
      );
      if (result.sent === 0) {
        toast.error("No leads were sent to Instantly. Check timezone and sending window settings.");
        return;
      }
      // A campaign fans out into one sub-campaign per country. Some can fail
      // while others succeed, and that used to be invisible: the send reported
      // only the number that went, so a country that failed entirely looked
      // like a smaller campaign rather than a problem.
      const sendErrors = result.errors ?? [];
      if (sendErrors.length > 0) {
        toast.warning(
          `${result.sent} lead${result.sent !== 1 ? "s" : ""} sent, but ${sendErrors.length} group${sendErrors.length !== 1 ? "s" : ""} failed — ${sendErrors[0]}`,
          { duration: 12000 },
        );
      } else {
        toast.success(`${result.sent} lead${result.sent !== 1 ? "s" : ""} sent to Instantly`);
      }
      setCheckedIds(new Set());
      await loadData();
      await loadCampaigns(session.access_token);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  // Send-only. Certifying used to live here too, which meant a ticked draft put
  // an identical "Certify (N)" in both the header and the list toolbar. Certify
  // now has exactly two homes — "Certify all" in the header for the whole
  // campaign, "Certify (N)" in the toolbar for what you ticked — matching the
  // Regenerate pair beside them.
  // Leads the AI is still writing. Send all only sends what is certified, so
  // pressing it mid-generation used to leave the rest looking forgotten — on
  // 24 Sep 2026, 11 of 121 leads sat at "No draft" with no explanation.
  const unwrittenCount = progress ? progress.pending + progress.generating : 0;
  /** Drafting stopped because the main AI model has no credits. Sticky: it
   *  only clears when nothing is waiting, or two polls in a row say the AI is
   *  back, so one odd poll can't make the bar flash away mid-click. */
  const draftingPaused = pausedSticky && !!progress && progress.pending > 0;
  /** What a lead with no email yet is doing, in the same words on every tab. */
  const waitingLabel = draftingPaused ? "Waiting for credits" : isGenerating ? "Waiting" : "No draft";
  const aiFailedLeads = campaignLeads.filter(isAiFailedDefault);

  async function handleUseDefault() {
    setUsingDefault(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      let written = 0;
      for (let i = 0; i < 20; i++) {
        const r = await applyDefaultDrafts(session.access_token, campaign.id);
        written += r.written;
        if (r.remaining === 0 || r.written === 0) break;
      }
      toast.success(`${written} lead${written !== 1 ? "s" : ""} got the default email. Certify them to send.`);
      await loadData();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUsingDefault(false);
    }
  }

  async function handleRemoveLeads(ids: string[]) {
    setRemoving(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const r = await removeCampaignLeads(session.access_token, campaign.id, ids);
      if (r.skipped > 0) {
        toast.warning(`Removed ${r.removed}. ${r.skipped} were already sent and stayed in the campaign.`);
      } else {
        toast.success(`Removed ${r.removed} lead${r.removed !== 1 ? "s" : ""} from this campaign`);
      }
      setCheckedIds(new Set());
      setLeadsCheckedIds(new Set());
      if (selectedId && ids.includes(selectedId)) setSelectedId(null);
      await loadData();
      if (appSession?.access_token) void loadCampaigns(appSession.access_token);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRemoving(false);
      setRemoveIds(null);
    }
  }

  async function handlePrimaryAction(confirmed = false) {
    if (checkedSendCount === 0 && !confirmed && unwrittenCount > 0) {
      setSendAllWarnOpen(true);
      return;
    }
    if (checkedSendCount > 0) {
      const ids = campaignLeads
        .filter((cl) => checkedIds.has(cl.id) && sendReadyLeads.some((s) => s.id === cl.id))
        .map((cl) => cl.id);
      await handleSend(ids);
      return;
    }
    await handleSend();
  }

  async function handleRetryOne(draftId: string, campaignLeadId: string) {
    setRetryingId(campaignLeadId);
    markRegenerating([campaignLeadId], true);
    setError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      await regenerateDraft(session.access_token, draftId);
      toast.success("Draft queued for regeneration");
      await loadData();
    } catch (e) {
      const lead = campaignLeads.find((cl) => cl.id === campaignLeadId);
      toast.error(lead && isDefaultEmail(lead)
        ? "The AI still couldn't write this one, so the default email is kept."
        : `Couldn't rewrite it: ${friendlyAiError((e as Error).message)}. The current email is kept.`);
    } finally {
      setRetryingId(null);
      markRegenerating([campaignLeadId], false);
    }
  }

  async function handleRetryAllFailed() {
    setRetryingAll(true);
    setError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const { retried, errors } = await retryFailedDrafts(session.access_token, campaign.id);
      if (errors.length > 0 && retried === 0) {
        toast.error(errors[0] ?? "Retry failed");
      } else if (errors.length > 0) {
        toast.warning(`Retried ${retried}; ${errors.length} still failed`);
      } else {
        toast.success(`${retried} draft${retried !== 1 ? "s" : ""} queued for regeneration`);
      }
      await loadData();
      if (viewTab === "analytics") {
        const data = await fetchCampaignReport(session.access_token, campaign.id);
        setReport(data);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRetryingAll(false);
    }
  }

  /**
   * Regenerate ONE lead's follow-up.
   *
   * Goes through regenerateDraft (the same versioned path opening emails use),
   * not the older followup-regenerate endpoint: that one rewrites existing text
   * with no company context, which is exactly what made follow-ups generic. This
   * route re-runs generation for the draft's own step, so it picks up the
   * follow-up prompt and the prospect's details.
   *
   * The new text is written to the database immediately, so it survives
   * switching lead, switching tab or closing the drawer — reopening never costs
   * another AI call. The previous version is kept, not overwritten.
   */
  /**
   * Open (or close) the version history for the lead's follow-up, fetching it
   * the first time.
   *
   * Refetches on every open rather than caching: the user regenerates from the
   * same panel, so a cached list is stale the moment it is most likely to be
   * looked at.
   */
  async function toggleSeqHistory(draftId: string) {
    if (seqHistoryOpen === draftId) { setSeqHistoryOpen(null); return; }
    setSeqHistoryOpen(draftId);
    setSeqHistoryLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const { versions: v } = await fetchDraftHistory(session.access_token, draftId);
      setSeqVersions(v);
    } catch {
      setSeqVersions([]);
    } finally {
      setSeqHistoryLoading(false);
    }
  }

  /** Bring an older follow-up back as the current one. Restoring is itself
   *  versioned server-side, so the text being replaced is not lost either. */
  async function handleRestoreSeqVersion(versionId: string) {
    setSeqRestoring(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      await restoreDraftVersion(session.access_token, versionId);
      setSeqPreviewVersion(null);
      setSeqHistoryOpen(null);
      toast.success("Version restored");
      await loadData();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSeqRestoring(false);
    }
  }

  /**
   * Save the follow-up waits from the Steps pane.
   *
   * Goes through the same route the Options tab uses, so it inherits
   * prepare-then-publish: if the new timing makes follow-ups due that have no
   * text yet, Instantly is left on the OLD schedule until they are written,
   * rather than firing boilerplate into the gap.
   */
  /**
   * Save a hand-edited follow-up.
   *
   * Goes through the draft edit action, which pushes to Instantly — Instantly
   * holds its own copy of the body and reads it once, so without that push the
   * edit would be visible here and the customer would still receive the text
   * that was just replaced.
   */
  async function handleSaveFollowupEdit(campaignLeadId: string, stepNumber: number) {
    setSeqEditSaving(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      // saveFollowUpDraft, not editDraft. The draft edit action validates
      // subject as min(1) because an opening email must have one — a follow-up
      // threads as a reply and has none, so that path rejected every save with
      // "subject — Invalid input". This route exists for exactly this case.
      await saveFollowUpDraft(session.access_token, campaign.id, campaignLeadId, stepNumber, "", seqEditBody);
      setSeqEditingDraftId(null);
      await loadData();
      toast.success("Follow-up updated");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSeqEditSaving(false);
    }
  }

  async function handleSaveSeqSteps() {
    if (!canEditSettings) return;
    setSeqStepSaving(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const rebuilt = rebuildStepsWithFollowupWaits(campaignSteps, seqStepEdits)
        // rebuildStepsWithFollowupWaits only knows about timing, so the
        // per-step instruction is re-attached by position afterwards.
        .map((st) => st.step_order > 1
          ? {
              ...st,
              ai_instruction: seqStepEdits[st.step_order - 2]?.ai_instruction ?? null,
              // An emptied rich-text box is "<p></p>", not "". Sent as-is it
              // stores a non-empty string that beats the company default and
              // resolves to a follow-up with no body, so blank goes back as NULL.
              fallback_body: hasVisibleText(seqStepEdits[st.step_order - 2]?.fallback_body)
                ? seqStepEdits[st.step_order - 2]!.fallback_body!
                : null,
            }
          : st);
      const res = await saveCampaignSteps(
        session.access_token, campaign.id, rebuilt, seqCampaignInstruction.trim() || null, seqFollowupsAi,
      );
      const { steps } = await fetchCampaignSteps(session.access_token, campaign.id);
      setCampaignSteps(steps);
      toast.success(
        res.published === false
          ? `Saved. Writing ${res.preparing} follow-up${res.preparing === 1 ? "" : "s"} before this goes live — Instantly keeps the current schedule until then.`
          : "Steps saved",
      );
      // A step's default text changed: say what happened to follow-ups already
      // written from the old text (sent ones can't change; edited ones are kept).
      for (const r of res.refreshed ?? []) {
        const label = `Follow-up ${sequenceDisplayStep(r.step)}`;
        const parts = [`${r.updated} updated to the new text`];
        if (r.alreadySent) parts.push(`${r.alreadySent} already sent (can't change)`);
        if (r.kept) parts.push(`${r.kept} AI-written or edited by hand (kept)`);
        (r.pushFailed ? toast.error : toast.success)(
          `${label}: ${parts.join(", ")}.` + (r.pushFailed ? ` ${r.pushFailed} could not be changed in Instantly and will still send the old text.` : ""),
        );
      }
    } catch (e) {
      toast.error("Failed to save: " + (e as Error).message);
    } finally {
      setSeqStepSaving(false);
    }
  }

  /**
   * Rewrite ONE step's fallback template with the AI.
   *
   * Uses the campaign-level template route that has existed since August and was
   * never wired to anything. It rewrites text only — nothing is saved until the
   * user presses Save on the Steps pane, so a bad rewrite costs a click to undo.
   */
  async function handleRegenerateFallback(idx: number, instruction: string) {
    const current = seqStepEdits[idx]?.fallback_body?.trim();
    if (!current) {
      toast.error("Write a first version to rewrite, or leave it empty to use the default.");
      return;
    }
    setSeqFallbackRegenerating(idx);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const { body } = await regenerateFollowUpStepTemplate(
        session.access_token, campaign.id, idx + 2, current, instruction || undefined,
      );
      setSeqStepEdits((prev) => prev.map((x, i) => (i === idx ? { ...x, fallback_body: body } : x)));
      toast.success("Rewritten — press Save to keep it");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSeqFallbackRegenerating(null);
    }
  }

  async function handleRegenerateLeadFollowup(campaignLeadId: string, draftId: string, instruction?: string) {
    if (!canEditSettings) return;
    setSeqLeadRegenerating(campaignLeadId);
    setSeqRegenOpenFor(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      // Blank means "write it again from scratch"; text means "change this
      // specific thing", which the generator treats as an edit of the current
      // email rather than a fresh one.
      await regenerateDraft(session.access_token, draftId, instruction?.trim() || undefined);
      // The list gained an entry and the previewed one is no longer current.
      setSeqPreviewVersion(null);
      setSeqHistoryOpen(null);
      setSeqRegenQuery("");
      await loadData();
      toast.success("Follow-up regenerated");
    } catch (e) {
      const err = e as Error & { code?: string };
      toast.error(err.message);
      // Instantly told us this one had already gone out — something our own
      // record did not know yet, because the webhook that carries it is up to
      // 15 minutes late 13% of the time. Reload so the row stops offering an
      // edit that can no longer reach anybody.
      if (err.code === "ALREADY_SENT") await loadData();
    } finally {
      setSeqLeadRegenerating(null);
    }
  }

  function handleKanbanSelect(campaignLeadId: string) {
    setSelectedId(campaignLeadId);
    setViewTab("leads");
  }

  function handleOpenInOutbox(campaignLeadId: string) {
    setSelectedId(campaignLeadId);
    setOutboxFilter("all");
    setViewTab("outbox");
  }

  /** The contact added to answer this bounce, if there is one. It was put into
   *  THIS campaign and inherits the bounced lead's owner, so it is always
   *  already in `campaignLeads` — no extra fetch to name it. */
  function replacementFor(cl: CampaignLead): CampaignLead | null {
    if (!cl.replaced_by_lead_id) return null;
    return campaignLeads.find((c) => c.lead_id === cl.replaced_by_lead_id) ?? null;
  }

  function replacedTooltip(cl: CampaignLead): string {
    const r = replacementFor(cl);
    const who = r?.leads?.email
      ?? [r?.leads?.first_name, r?.leads?.last_name].filter(Boolean).join(" ");
    return who ? `Replaced by ${who}` : "A replacement contact was added at this company";
  }

  /** The other direction: the bounced contact this one stands in for. The
   *  bounced row stays in the campaign after being retired, so it is still here
   *  to name and to open. */
  function originalFor(cl: CampaignLead): CampaignLead | null {
    const id = cl.leads?.replaces_lead_id;
    if (!id) return null;
    return campaignLeads.find((c) => c.lead_id === id) ?? null;
  }

  function replacesTooltip(cl: CampaignLead): string {
    const original = originalFor(cl);
    const who = [original?.leads?.first_name, original?.leads?.last_name].filter(Boolean).join(" ")
      || original?.leads?.email;
    return who ? `Added to replace ${who}, whose address bounced` : "Added to replace a bounced contact";
  }

  /** The two chips are a two-way door: a bounce opens its replacement, a
   *  replacement opens the bounce it answers. Neither is a dead end. */
  function openReplacementOf(cl: CampaignLead) {
    const r = replacementFor(cl);
    if (r) handleOpenInOutbox(r.id);
  }

  function openOriginalOf(cl: CampaignLead) {
    const o = originalFor(cl);
    if (o) handleOpenInOutbox(o.id);
  }

  /** A bounce cost us a door into that company, not the company itself — this
   *  opens the dialog that adds another address there. */
  function openReplace(cl: CampaignLead) {
    setReplaceError("");
    setReplaceTarget({
      campaignLeadId: cl.id,
      bouncedName: [cl.leads?.first_name, cl.leads?.last_name].filter(Boolean).join(" ") || "This contact",
      bouncedEmail: cl.leads?.email ?? null,
      companyName: cl.leads?.company_name ?? null,
      companyWebsite: cl.leads?.company_website ?? cl.leads?.company_domain ?? null,
    });
  }

  async function handleReplaceConfirm(input: { email: string; first_name: string; last_name?: string; title?: string }) {
    if (!replaceTarget) return;
    setReplaceSubmitting(true);
    setReplaceError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const { campaign_lead_id } = await replaceBouncedLead(session.access_token, replaceTarget.campaignLeadId, input);
      setReplaceTarget(null);
      toast.success("Contact corrected — writing their email now");
      await loadData();
      // Same row as before (in-place correction) — reopen it so the new draft
      // is what the user lands on to certify.
      handleOpenInOutbox(campaign_lead_id);
    } catch (e) {
      // Stays open with the message — most failures here are fixable in place
      // (address already a lead, held by a colleague, company unsubscribed).
      setReplaceError((e as Error).message);
    } finally {
      setReplaceSubmitting(false);
    }
  }

  const checkedSendCount = campaignLeads.filter(
    (cl) => checkedIds.has(cl.id) && sendReadyLeads.some((s) => s.id === cl.id)
  ).length;

  const primaryAction =
    checkedSendCount > 0
      ? { mode: "send" as const, count: checkedSendCount }
      : certifiedCount > 0
        ? { mode: "sendAll" as const, count: certifiedCount }
        : { mode: "none" as const, count: 0 };

  const primaryBusy = sending;
  const primaryLabel = primaryBusy
    ? "Sending…"
    : primaryAction.mode === "send"
      ? `Send (${primaryAction.count})`
      : primaryAction.mode === "sendAll"
        ? `Send all (${primaryAction.count})`
        : "Send all (0)";

  // Counts come from the UNFILTERED set, so a chip never reports a number that
  // shrinks the moment you click it.
  const deliveryCounts = campaignLeads.reduce((acc, cl) => {
    const b = deliveryBucket(cl);
    acc[b] = (acc[b] ?? 0) + 1;
    return acc;
  }, {} as Partial<Record<DeliveryBucket, number>>);
  const followupDueCount = campaignLeads.filter((cl) => hasUpcomingFollowup(cl, campaignSteps)).length;
  const followupSentCount = campaignLeads.filter(hasReceivedFollowup).length;

  // One { sent, due } pair per configured follow-up step, so the dropdown can say
  // "Follow-up 1 sent (86)" instead of lumping every step into one number.
  // Counted through matchesDeliveryFilter, the same function the list filters
  // with, so a count can never disagree with the rows it produces.
  const followupStepCounts = sequenceFollowUpSteps(campaignSteps).map((step) => ({
    stepOrder: step.step_order,
    label: `Follow-up ${sequenceDisplayStep(step.step_order)}`,
    sent: campaignLeads.filter((cl) =>
      matchesDeliveryFilter(cl, `followup_sent_${step.step_order}`, campaignSteps)).length,
    due: campaignLeads.filter((cl) =>
      matchesDeliveryFilter(cl, `followup_${step.step_order}`, campaignSteps)).length,
  }));

  // Applied before the split into list/kanban so BOTH views honour the filter.
  const sortedCampaignLeads = sortCampaignLeads(campaignLeads, leadsSort)
    .filter((cl) => authorFilter(leadsDelivery)?.test(cl) ?? matchesDeliveryFilter(cl, leadsDelivery, campaignSteps));

  const filteredLeads = sortedCampaignLeads.filter((cl) => {
    if (!leadsSearch) return true;
    const name = [cl.leads?.first_name, cl.leads?.last_name].filter(Boolean).join(" ").toLowerCase();
    const email = (cl.leads?.email ?? "").toLowerCase();
    const q = leadsSearch.toLowerCase();
    return name.includes(q) || email.includes(q);
  });

  const leadsCheckedRemovable = filteredLeads
    .filter((cl) => leadsCheckedIds.has(cl.id) && isRemovableLead(cl))
    .map((cl) => cl.id);

  const selectedThread = threads.find((t) => t.campaign_lead_id === selectedId) ?? null;

  // A bounce that has already been answered. Its email was never read, so the
  // Outbox shows the handoff to the replacement instead of a thread nobody can
  // act on — the dead mail stays one click away, not deleted.
  const isReplacedBounce = !!selected && !!selected.replaced_by_lead_id && deliveryBucket(selected) === "bounced";
  const selectedReplacement = selected ? replacementFor(selected) : null;
  const selectedOriginal = selected ? originalFor(selected) : null;

  const outboxReplyName = selected
    ? [selected.leads?.first_name, selected.leads?.last_name].filter(Boolean).join(" ") || selectedThread?.lead_email || "Unknown"
    : "Unknown";

  type OutboxMessageItem = {
    id: string;
    sender: string;
    to: string;
    cc: string;
    /** Inbound message from someone other than the lead (joined via CC). */
    fromThirdParty: boolean;
    /** Instantly id of the inbound message a reply from here would thread off
     *  — itself when this item IS inbound, otherwise the nearest earlier
     *  inbound message (see replyTargetFor). Null only when nothing inbound
     *  exists yet at this point in the thread. */
    replyTargetId: string | null;
    /** Who that reply will actually address — for the button label, since an
     *  outbound item's own sender ("You") is never the right name to show. */
    replyTargetName: string | null;
    isUnanswered: boolean;
    /** Sender of the message this reply answered, for our own sent mail. */
    inReplyToLabel: string | null;
    /** Third participant not yet a lead — the address to promote. */
    promotableEmail: string | null;
    /** "Opening email" / "Follow-up 1" for a sequence send; null for a manual reply. */
    stepLabel: string | null;
    timestamp: string | null;
    bodyHtml: string | null;
    bodyText: string | null;
  };

  // Falls back to the lead's own record when there is no reply-thread row at
  // all for this lead (getCampaignReplyThreads deliberately skips never-replied
  // leads — see its own comment — so selectedThread is routinely null here).
  const outboxLeadAddress = parseAddressList(selectedThread?.lead_email ?? selected?.leads?.email ?? null)[0] ?? null;
  /** The lead's name only when the message really is from the lead — otherwise
   *  the raw address. The Outbox used to label every inbound message with the
   *  lead's name, so a CC'd third party's reply was indistinguishable from the
   *  prospect's own. */
  const outboxSenderName = (fromEmail: string | null): { name: string; thirdParty: boolean } => {
    const from = parseAddressList(fromEmail)[0] ?? null;
    if (!from) return { name: outboxReplyName, thirdParty: false };
    if (outboxLeadAddress && from === outboxLeadAddress) return { name: outboxReplyName, thirdParty: false };
    return { name: from, thirdParty: true };
  };

  // What the sequence actually sent — the opening email AND every follow-up —
  // straight from the mirrored mail. Needed up here (not just for rendering
  // below) so it can join the unified participant list next.
  const outboxSequenceSends = selected?.sequence_messages ?? [];

  // Participant view of the thread, shared with the Unibox so both surfaces
  // agree on who is owed a reply. Includes sequence sends too (not just
  // inbound + manual replies) so a cold-outreach thread the lead has never
  // answered still has a valid reply target: itself (see replyTargetFor).
  // Sequence sends are included unconditionally, not gated on selectedThread
  // existing — a lead who has never replied has no reply-thread row at all in
  // some states, but their sequence sends are still real, replyable messages.
  const outboxParticipantMessages = [
    ...(selectedThread?.messages ?? []).map((m) => ({
      instantly_email_id: m.instantly_email_id,
      direction: "received",
      from_email: m.from_email,
      to_emails: m.to_emails,
      cc_emails: m.cc_emails,
      timestamp_email: m.received_at,
    })),
    ...(selectedThread?.sent_messages ?? []).map((m) => ({
      instantly_email_id: m.instantly_email_id,
      direction: "sent_manual",
      from_email: m.from_email,
      to_emails: m.to_emails,
      cc_emails: m.cc_emails,
      timestamp_email: m.sent_at,
    })),
    ...outboxSequenceSends
      .filter((m): m is typeof m & { instantly_email_id: string; timestamp_email: string } => !!m.instantly_email_id && !!m.timestamp_email)
      .map((m) => ({
        instantly_email_id: m.instantly_email_id,
        direction: "sent_campaign",
        from_email: m.from_email,
        to_emails: m.to_emails,
        cc_emails: m.cc_emails,
        timestamp_email: m.timestamp_email,
      })),
  ];
  // Same fallback as the lead address: a never-replied lead has no
  // selectedThread, but their own sequence sends still know which mailbox
  // sent them.
  const outboxFallbackEaccount = outboxSequenceSends.find((m) => !!m.eaccount)?.eaccount ?? null;
  const outboxFallbackThreadId = outboxSequenceSends.find((m) => !!m.thread_id)?.thread_id ?? null;
  const outboxOurEmails = ourAddresses(outboxParticipantMessages, [selectedThread?.eaccount ?? outboxFallbackEaccount]);
  const outboxUnansweredIds = new Set(
    unansweredInbound(outboxParticipantMessages, outboxOurEmails).map((m) => m.instantly_email_id),
  );
  // The message the composer answers — an explicit pick (which may itself be
  // one of our own outbound sends now, see resolveOutboxReplyTarget below),
  // else the thread's newest message run through replyTargetFor so the
  // default "Reply" button works even on a pure cold-outreach thread.
  const outboxExplicitTarget = outboxReplyTargetId
    ? outboxParticipantMessages.find((m) => m.instantly_email_id === outboxReplyTargetId) ?? null
    : null;
  const outboxNewestMessage = outboxParticipantMessages.length > 0
    ? [...outboxParticipantMessages].sort((a, b) => a.timestamp_email.localeCompare(b.timestamp_email))[outboxParticipantMessages.length - 1]
    : null;
  const outboxActiveTarget = outboxExplicitTarget
    ?? (outboxNewestMessage ? replyTargetFor(outboxNewestMessage, outboxParticipantMessages) : null);
  const outboxActiveTargetId = outboxActiveTarget?.instantly_email_id ?? null;
  // Sender of each message, so a sent reply can name what it answered.
  async function handleOutboxConfirmAddLead(firstName: string, lastName: string) {
    if (!outboxAddLeadFor || !selectedThread) return;
    setOutboxSavingLead(true);
    try {
      await addThreadParticipantAsLead(appSession?.access_token ?? "", selectedThread.thread_key, {
        email: outboxAddLeadFor,
        first_name: firstName,
        last_name: lastName || undefined,
      });
      toast.success(`${firstName} added as a lead`);
      setOutboxAddLeadFor(null);
      void loadReplies();
    } catch (e) {
      const err = e as Error & { code?: string };
      toast.error(err.code === "DUPLICATE" ? "This person is already a lead" : err.message);
    } finally {
      setOutboxSavingLead(false);
    }
  }

  const outboxKnownLeadSet = new Set(
    (selectedThread?.known_lead_emails ?? []).map((e) => e.trim().toLowerCase()),
  );
  const outboxSenderByEmailId = new Map<string, string>(
    outboxParticipantMessages
      .map((m) => [m.instantly_email_id, parseAddressList(m.from_email)[0]] as const)
      .filter((pair): pair is readonly [string, string] => !!pair[1]),
  );

  // Lets an outbound row (a sequence send or one of our own manual replies)
  // start a reply too, Gmail-style — resolves via replyTargetFor against the
  // full unified message list, so a cold-outreach row with nobody to answer
  // yet falls back to itself (a real, usable Instantly id) rather than null.
  function resolveOutboxReplyTarget(
    candidate: {
      instantly_email_id: string;
      direction: string;
      from_email: string | null;
      to_emails: string | null;
      cc_emails: string | null;
      timestamp_email: string;
    } | null,
  ): { id: string; name: string } | null {
    if (!candidate) return null;
    const target = replyTargetFor(candidate, outboxParticipantMessages);
    // An inbound target is who this actually answers. An outbound one (only
    // reachable when nobody has replied at all) still addresses the lead in
    // practice — see replyRecipients — so it must be labeled as such, not
    // with our own sending address.
    if (!isInbound(target)) return { id: target.instantly_email_id, name: outboxReplyName };
    const from = parseAddressList(target.from_email)[0] ?? null;
    const name = from ? (from === outboxLeadAddress ? outboxReplyName : from) : "Unknown sender";
    return { id: target.instantly_email_id, name };
  }

  const outboxMessageItems: OutboxMessageItem[] = [];
  // What the sequence actually sent — the opening email AND every follow-up —
  // straight from the mirrored mail. This is the real record of what left; the
  // draft below is only what we composed.
  for (const m of outboxSequenceSends) {
    const seqReplyTarget = resolveOutboxReplyTarget(
      m.instantly_email_id && m.timestamp_email
        ? {
            instantly_email_id: m.instantly_email_id,
            direction: "sent_campaign",
            from_email: m.from_email,
            to_emails: m.to_emails,
            cc_emails: m.cc_emails,
            timestamp_email: m.timestamp_email,
          }
        : null,
    );
    outboxMessageItems.push({
      id: `seq-${m.id}`,
      sender: "You",
      to: parseAddressList(m.to_emails).join(", ") || (selectedThread?.lead_email ?? outboxReplyName),
      cc: parseAddressList(m.cc_emails).join(", "),
      fromThirdParty: false,
      replyTargetId: seqReplyTarget?.id ?? null,
      replyTargetName: seqReplyTarget?.name ?? null,
      isUnanswered: false,
      inReplyToLabel: null,
      promotableEmail: null,
      stepLabel: sequenceStepLabel(m.step),
      timestamp: m.timestamp_email,
      bodyHtml: m.body_html,
      bodyText: m.body_text,
    });
  }
  // Fallback for the opening email only: the Unibox sync runs on a schedule, so
  // a just-sent lead has no mirrored copy yet. Never both — that would show the
  // same email twice.
  if (outboxSequenceSends.length === 0 && selected?.email_drafts?.status === "sent") {
    // This row is a draft record, not a real Instantly email — it has no
    // instantly_email_id of its own, so unlike the cases below it can never
    // fall back to itself. Only resolve if a real inbound message exists.
    const initialReplyTarget = ((): { id: string; name: string } | null => {
      const createdAt = selected.email_drafts.created_at;
      if (!createdAt) return null;
      const synthetic = {
        instantly_email_id: "__draft__",
        direction: "sent_manual",
        from_email: null,
        to_emails: null,
        cc_emails: null,
        timestamp_email: createdAt,
      };
      const target = replyTargetFor(synthetic, outboxParticipantMessages);
      if (target.instantly_email_id === "__draft__") return null;
      const from = parseAddressList(target.from_email)[0] ?? null;
      const name = from ? (from === outboxLeadAddress ? outboxReplyName : from) : "Unknown sender";
      return { id: target.instantly_email_id, name };
    })();
    outboxMessageItems.push({
      id: `initial-${selected.email_drafts.id}`,
      sender: "You",
      to: selectedThread?.lead_email ?? outboxReplyName,
      cc: "",
      fromThirdParty: false,
      replyTargetId: initialReplyTarget?.id ?? null,
      replyTargetName: initialReplyTarget?.name ?? null,
      isUnanswered: false,
      inReplyToLabel: null,
      promotableEmail: null,
      stepLabel: "Opening email",
      timestamp: selected.email_drafts.created_at ?? null,
      bodyHtml: selectedThread?.original_email?.body ?? selected.email_drafts.body ?? "",
      bodyText: null,
    });
  }
  if (selectedThread) {
    for (const msg of selectedThread.messages) {
      const { name, thirdParty } = outboxSenderName(msg.from_email);
      const from = parseAddressList(msg.from_email)[0] ?? null;
      outboxMessageItems.push({
        id: msg.id,
        sender: name,
        to: parseAddressList(msg.to_emails).join(", "),
        cc: parseAddressList(msg.cc_emails).join(", "),
        fromThirdParty: thirdParty,
        replyTargetId: msg.instantly_email_id,
        replyTargetName: name,
        isUnanswered: outboxUnansweredIds.has(msg.instantly_email_id),
        inReplyToLabel: null,
        promotableEmail:
          thirdParty && from && !outboxKnownLeadSet.has(from) && !outboxOurEmails.has(from) ? from : null,
        stepLabel: null,
        timestamp: msg.received_at,
        bodyHtml: null,
        bodyText: stripQuotedLines(msg.reply_body) ?? "",
      });
    }
    // Sent replies come from the mirrored mail, not from reply_drafts: a draft
    // records what we wrote, only the sent message records who received it —
    // and Instantly addresses a reply to the sender of the message it answers,
    // which is frequently NOT the lead.
    for (const sent of selectedThread.sent_messages) {
      // Prefer the exact message this reply answered (recorded at send time)
      // over the nearest-by-timestamp guess — more precise when available.
      const repliedToInbound = sent.in_reply_to_email_id
        && outboxParticipantMessages.some((m) => m.direction === "received" && m.instantly_email_id === sent.in_reply_to_email_id)
        ? sent.in_reply_to_email_id
        : null;
      const sentReplyTarget = repliedToInbound
        ? { id: repliedToInbound, name: outboxSenderByEmailId.get(repliedToInbound) ?? "Unknown sender" }
        : resolveOutboxReplyTarget({
            instantly_email_id: sent.instantly_email_id,
            direction: "sent_manual",
            from_email: sent.from_email,
            to_emails: sent.to_emails,
            cc_emails: sent.cc_emails,
            timestamp_email: sent.sent_at,
          });
      outboxMessageItems.push({
        id: `sent-${sent.id}`,
        sender: sent.sent_by_name ?? "You",
        to: parseAddressList(sent.to_emails).join(", "),
        cc: parseAddressList(sent.cc_emails).join(", "),
        fromThirdParty: false,
        replyTargetId: sentReplyTarget?.id ?? null,
        replyTargetName: sentReplyTarget?.name ?? null,
        isUnanswered: false,
        inReplyToLabel: sent.in_reply_to_email_id
          ? outboxSenderByEmailId.get(sent.in_reply_to_email_id) ?? null
          : null,
        promotableEmail: null,
        stepLabel: null, // a manual reply is not a sequence step
        timestamp: sent.sent_at,
        bodyHtml: sent.body_html,
        bodyText: sent.body_text,
      });
    }
  }
  // Outside the thread block: a lead who never replied has no thread at all, but
  // now still has sequence sends to order.
  outboxMessageItems.sort((a, b) => (a.timestamp ?? "").localeCompare(b.timestamp ?? ""));
  const outboxLastItemId = outboxMessageItems.length > 0 ? outboxMessageItems[outboxMessageItems.length - 1].id : null;

  const TEMP_BADGE: Record<string, { label: string; cls: string; icon?: React.ReactNode }> = {
    hot:          { label: "Hot",           cls: TEMPERATURE_BADGE.hot.cls,     icon: <Flame className="size-3" /> },
    warm:         { label: "Warm",          cls: TEMPERATURE_BADGE.warm.cls },
    cold:         { label: "Cold",          cls: TEMPERATURE_BADGE.cold.cls,    icon: <Snowflake className="size-3" /> },
    neutral:      { label: "Neutral",       cls: TEMPERATURE_BADGE.neutral.cls },
    ooo:          { label: "Out of office", cls: TEMPERATURE_BADGE.ooo.cls },
    unsubscribed: { label: "Unsubscribed",  cls: TEMPERATURE_BADGE.unsubscribed.cls },
  };

  const pendingReplyDrafts = threads.reduce(
    (count, t) => count + t.messages.filter((m) => m.reply_drafts.some((d) => d.status === "draft")).length,
    0
  );

  // Until the Outbox has loaded its threads, the list's count of threads with
  // a reply draft waiting stands in for them.
  const outboxActionableCount = draftReadyLeads.length + (
    !repliesFetched && listCounts.pendingReplies !== null
      ? listCounts.pendingReplies
      : threads.filter((t) => {
          const latestMsg = t.messages[t.messages.length - 1];
          return latestMsg?.reply_drafts[latestMsg.reply_drafts.length - 1]?.status === "draft";
        }).length
  );

  const outboxThreadByLeadId = new Map(threads.filter((t) => t.campaign_lead_id).map((t) => [t.campaign_lead_id as string, t]));

  // ── Analytics tab derived data ──────────────────────────────────────────
  // Prefer the scoped report + loaded campaignLeads (already filtered to the
  // caller's assigned leads for employees). campaign.leads/sent/hot are only a
  // fallback before the first load — never show campaign-wide totals once we
  // have the employee's own rows.
  const scopedStats = computeCampaignStats(campaignLeads);
  const analyticsTotalLeads = report?.totals.leads ?? (!loading ? scopedStats.total_leads : (campaign.leads ?? 0));
  const analyticsSent = report?.totals.sent ?? (!loading ? scopedStats.sent_count : (campaign.sent ?? 0));
  const analyticsReplied = report?.totals.replied ?? (!loading ? scopedStats.replied_count : (campaign.replied ?? 0));
  const analyticsBounced = report?.totals.bounced ?? (!loading ? scopedStats.bounced_count : (campaign.bounced ?? 0));
  const analyticsHot = !loading ? scopedStats.hot_count : (campaign.hot ?? 0);
  const analyticsCold = !loading ? scopedStats.cold_count : (campaign.cold ?? 0);
  // Reply rate divides by DELIVERED, not by the SENT tile — a reply proves the
  // mail arrived, so it belongs in the base even though it left the tile.
  const analyticsDelivered = report?.totals.delivered
    ?? (!loading ? scopedStats.delivered_count : (campaign.delivered ?? 0));
  const analyticsReplyRate = report?.rates.replyRate
    ?? (analyticsDelivered > 0 ? Math.round((analyticsReplied / analyticsDelivered) * 100) : 0);

  // NOTE: --primary/--muted-foreground already hold a complete `hsl(...)` string
  // (set dynamically in lib/branding.ts), so wrapping them again in `hsl(var(...))`
  // is invalid CSS and silently falls back to black — use the var directly.
  // Colors are solid (no opacity shading) and keyed by stage id, not array
  // position, since stageDistribution only includes non-empty stages and their
  // order/count shifts per campaign. Stage ids are DeliveryBucket values (see
  // app/api/v1/campaigns/[id]/report/route.ts) — the same "sent excludes
  // replied/bounced" definition used everywhere else on this tab, so this
  // donut can no longer disagree with the Sent/Replied/Bounced tiles above it.
  const PIPELINE_STAGE_STYLE: Record<string, { fill: string; opacity: number }> = {
    not_queued:  { fill: "var(--muted-foreground)", opacity: 0.35 },
    sending:     { fill: "var(--muted-foreground)", opacity: 0.6 },
    sent:        { fill: "var(--primary)", opacity: 1 },
    replied:     { fill: "#22c55e", opacity: 1 },
    bounced:     { fill: "var(--destructive)", opacity: 1 },
    send_failed: { fill: "var(--destructive)", opacity: 0.5 },
  };
  // "Sent" reads as the delivered TOTAL on the tile row above (matches
  // DELIVERY_BUCKET_LABELS everywhere else, e.g. the Leads/Outbox filter
  // dropdowns) — but here it's specifically the leftover slice with no reply
  // or bounce yet, so it needs its own name or it'd look like a second,
  // smaller "Sent" number right next to the real one.
  const PIPELINE_STAGE_NAME_OVERRIDE: Record<string, string> = {
    sent: "No reply yet",
  };
  // One shared gate for all four chart panels below, instead of each one
  // deciding its own loading state independently. Before this they popped in
  // at different moments — Draft Funnel had its own spinner, the two donuts
  // rendered instantly with a placeholder slice, Replied-vs-delivered
  // rendered immediately at 0/0 — so the row visibly resolved piece by piece
  // instead of arriving together.
  const analyticsChartsReady = !loading && !reportLoading;
  const pipelineData = report && report.stageDistribution.length > 0
    ? report.stageDistribution.map((s) => ({
        name: PIPELINE_STAGE_NAME_OVERRIDE[s.stage] ?? s.label,
        value: s.count,
        ...(PIPELINE_STAGE_STYLE[s.stage] ?? { fill: "var(--primary)", opacity: 1 }),
      }))
    : [{ name: "No data", value: 1, fill: "var(--muted)", opacity: 1 }];

  const funnelData = report ? [
    { name: "Leads",  v: report.totals.leads,           fill: "var(--primary)", opacity: 1 },
    { name: "Gen",    v: report.totals.draftsGenerated, fill: "var(--primary)", opacity: 1 },
    { name: "Cert",   v: report.totals.certified,       fill: "var(--primary)", opacity: 1 },
    { name: "Sent",   v: report.totals.sent,            fill: "var(--primary)", opacity: 1 },
    { name: "Failed", v: report.totals.failed,          fill: "var(--destructive)", opacity: 1 },
  ] : [];

  const analyticsNeutral = Math.max(0, analyticsTotalLeads - analyticsHot - analyticsCold);
  const tempData = [
    { name: "Hot",     value: analyticsHot,     fill: "#ef4444",             opacity: 1 },
    { name: "Cold",    value: analyticsCold,     fill: "#0ea5e9",             opacity: 1 },
    { name: "Neutral", value: analyticsNeutral,  fill: "var(--muted-foreground)", opacity: 0.35 },
  ].filter((d) => d.value > 0);
  if (tempData.length === 0) tempData.push({ name: "No data", value: 1, fill: "var(--muted)", opacity: 1 });

  // Real delivery per step (confirmed by Instantly's own send webhook) — NOT
  // email_drafts.status="sent", which only means Instantly accepted the draft
  // into its queue. Deliberately simple: exact sent count/percent per step,
  // plus how many of those bounced (bounced_step === this step) — a bounce
  // still counts as "sent" (the mail left, the mailbox rejected it), so it's
  // shown as a marker inside the sent portion, not a separate bucket.
  const analyticsTotalSteps = 1 + sequenceFollowUpSteps(campaignSteps).filter((s) => s.subject.trim() || s.body.trim()).length;
  const stepDeliveryPct = campaignSteps.length === 0 ? [] : Array.from({ length: analyticsTotalSteps }, (_, i) => i + 1).map((step) => {
    const total = campaignLeads.length;
    const sent = campaignLeads.filter((cl) => effectiveLastStep(cl) >= step).length;
    const bounced = campaignLeads.filter((cl) => (cl.bounced_step ?? 0) === step).length;
    return {
      step,
      name: step === 1 ? "Opening email" : `Follow-up ${step - 1}`,
      sent,
      bounced,
      total,
      pct: total > 0 ? Math.round((sent / total) * 100) : 0,
    };
  });

  // Small tile row above the step-performance panel — cheap aggregates over
  // stepDeliveryPct/campaignLeads, no new fetches.
  const followupsSentTotal = campaignLeads.filter((cl) => effectiveLastStep(cl) >= 2).length;
  const followupsDueTotal = campaignLeads.filter((cl) => hasUpcomingFollowup(cl, campaignSteps)).length;
  const followupsStoppedTotal = campaignLeads.filter((cl) => {
    const b = deliveryBucket(cl);
    return b === "replied" || b === "bounced";
  }).length;

  const OUTBOX_FILTERS: Array<{ id: typeof outboxFilter; label: string }> = [
    { id: "all",       label: "All" },
    { id: "action",    label: "Needs action" },
    { id: "certified", label: "Certified" },
    { id: "sending",   label: "Sending" },
    // Not "Sent" — deliveryBucket's "sent" excludes anyone who has since
    // replied or bounced, so sitting right above "Follow-up sent" (which
    // counts across ALL outcomes, replied/bounced included) made it read as
    // a delivered total it isn't and made Follow-up sent look impossibly
    // larger. Same distinction the Analytics tab makes with "No reply yet".
    { id: "sent",      label: "No reply yet" },
    { id: "followup_sent", label: "Follow-up sent" },
    { id: "followup",  label: "Follow-up due" },
    { id: "replied",   label: "Replied" },
    { id: "bounced",   label: "Bounced" },
    ...AUTHOR_FILTERS.map(({ id, label }) => ({ id, label })),
  ];

  function matchesOutboxFilter(
    cl: CampaignLead,
    filter: typeof outboxFilter,
  ): boolean {
    if (filter === "all") return true;
    const byAuthor = authorFilter(filter);
    if (byAuthor) return byAuthor.test(cl);
    const thread = outboxThreadByLeadId.get(cl.id) ?? null;
    const delivery = deliveryBucket(cl);
    // Delivery filters share the same buckets as the Leads tab so Sent never
    // swallows Bounced / Replied (draft status stays "sent" after those outcomes).
    if (filter === "sending") return delivery === "sending";
    if (filter === "sent") return delivery === "sent";
    if (filter === "followup") return hasUpcomingFollowup(cl, campaignSteps);
    if (filter === "followup_sent") return hasReceivedFollowup(cl);
    if (filter === "bounced") return delivery === "bounced";
    if (filter === "replied") return delivery === "replied" || !!thread;
    if (filter === "action") {
      if (thread) {
        const latestMsg = thread.messages[thread.messages.length - 1];
        return latestMsg?.reply_drafts[latestMsg.reply_drafts.length - 1]?.status === "draft";
      }
      return cl.email_drafts?.status === "draft";
    }
    if (filter === "certified") return cl.email_drafts?.status === "approved";
    return true;
  }

  // Counts from the full outbox set so chip numbers stay stable while filtering.
  const outboxFilterCounts = OUTBOX_FILTERS.reduce((acc, { id }) => {
    acc[id] = id === "all"
      ? campaignLeads.length
      : campaignLeads.filter((cl) => matchesOutboxFilter(cl, id)).length;
    return acc;
  }, {} as Record<typeof outboxFilter, number>);

  const outboxFilteredLeads = sortCampaignLeads(
    campaignLeads.filter((cl) => matchesOutboxFilter(cl, outboxFilter)),
    leadsSort,
  );

  const outboxSelectableFilteredLeads = outboxFilteredLeads.filter((cl) => {
    if (outboxThreadByLeadId.get(cl.id)) return false;
    return (cl.email_drafts?.status ?? "none") !== "sent";
  });

  const outboxCheckedCount = outboxSelectableFilteredLeads.filter((cl) => checkedIds.has(cl.id)).length;
  const outboxCheckedRemovableIds = outboxSelectableFilteredLeads
    .filter((cl) => checkedIds.has(cl.id) && isRemovableLead(cl))
    .map((cl) => cl.id);
  const outboxCheckedDraftIds = outboxSelectableFilteredLeads
    .filter((cl) => checkedIds.has(cl.id) && cl.email_drafts?.status === "draft")
    .map((cl) => cl.email_drafts!.id);
  const outboxFilteredDraftIds = outboxFilteredLeads
    .filter((cl) => !outboxThreadByLeadId.get(cl.id) && cl.email_drafts?.status === "draft")
    .map((cl) => cl.email_drafts!.id);
  const outboxCertifyDraftIds = outboxCheckedDraftIds.length > 0 ? outboxCheckedDraftIds : outboxFilteredDraftIds;

  // Bulk-regenerable = a live draft still in 'draft' or 'failed' (certified and
  // sent are protected). A lead with a reply thread is excluded: its outbox row
  // shows the REPLY draft's status, and replies have their own regenerate — the
  // initial email is already sent, so the server would skip it anyway.
  //
  // Two counts, mirroring the Certify pair: the header regenerates the whole
  // campaign, the toolbar only what you ticked. Both are just hints for the
  // modal — the server re-resolves targets under the caller's scope, so an
  // employee can never widen either one to a co-worker's lead.
  const isBulkRegenerable = (cl: CampaignLead) =>
    !outboxThreadByLeadId.get(cl.id) &&
    (cl.email_drafts?.status === "draft" || cl.email_drafts?.status === "failed");
  const campaignRegenerableCount = campaignLeads.filter(isBulkRegenerable).length;
  const outboxCheckedRegenIds = outboxSelectableFilteredLeads
    .filter((cl) => checkedIds.has(cl.id) && isBulkRegenerable(cl))
    .map((cl) => cl.id);
  const regenJobActive = !!regenJob?.active;

  const campaignTabs = [
    { value: "analytics" as const, label: "Analytics", icon: BarChart2 },
    { value: "leads" as const,     label: "Leads",     icon: List,   count: analyticsTotalLeads },
    { value: "outbox" as const,    label: "Outbox",    icon: Send,   count: outboxActionableCount || undefined },
    { value: "sequences" as const, label: "Sequences", icon: Layers },
    ...(can("credits:read") ? [{ value: "credits" as const, label: "Credits", icon: Coins }] : []),
    { value: "options" as const,   label: "Options",   icon: Gauge },
    { value: "discussion" as const, label: "Discussion", icon: MessageSquare, count: commentsFetched ? comments.length : (listCounts.comments ?? comments.length) },
  ];

  // Computed for sequences tab (follow-up steps only)
  const seqFollowUpSteps = sequenceFollowUpSteps(campaignSteps);
  const activeSeqStep =
    seqFollowUpSteps.find((s) => s.step_order === selectedSequenceStep) ??
    seqFollowUpSteps[0] ??
    null;

  // ── Sequences tab: the leads in the selected follow-up step ────────────────
  //
  // Sorted soonest-first, because the whole point of the list is "what goes out
  // next". A lead already sent is ordered newest-first instead: looking back,
  // the most recent is the one worth seeing.
  const seqStepOrder = activeSeqStep?.step_order ?? 2;

  const seqLeadRows = campaignLeads
    .map((cl) => {
      // A lead who answered, or whose address bounced, is OUT of the sequence —
      // Instantly stopped it and will never send them another step. They still
      // appear (hiding them makes a 100-lead campaign look like 86 and invites
      // "where did the rest go?"), but they must not be counted as work
      // outstanding. The client read "86 sent, 14 remaining" and reasonably
      // concluded 14 emails were stuck, when those 14 were finished.
      const finished: "replied" | "bounced" | null =
        cl.crm_status === "replied" ? "replied"
        : cl.crm_status === "failed" ? "bounced"
        : null;
      // Read from all_drafts, not email_drafts: the latter has been flattened to
      // the opening email by loadData and would never contain a follow-up.
      const draft = (cl.all_drafts ?? []).find((d) => d.step_number === seqStepOrder) ?? null;
      const sent = hasReceivedFollowupStep(cl, seqStepOrder);
      const due = hasUpcomingFollowupStep(cl, seqStepOrder, campaignSteps);
      // Lead-LEVEL facts only. A single AI/Template badge on the row would be
      // wrong half the time: one lead can have follow-up 1 written by the model
      // and follow-up 3 fall back to the template. Those badges belong on the
      // cards, where they are true of exactly one email. What IS true of the
      // lead is how far through the sequence they got, and whether any template
      // has actually reached them.
      const followupSteps = campaignSteps.filter((st) => st.step_order > 1);
      const sentCount = followupSteps.filter((st) => hasReceivedFollowupStep(cl, st.step_order)).length;
      const anyTemplateSent = followupSteps.some((st) =>
        hasReceivedFollowupStep(cl, st.step_order)
        && (cl.all_drafts ?? []).find((d) => d.step_number === st.step_order)?.source === "template",
      );

      return {
        cl, draft, finished,
        // Nothing is due or outstanding for a lead whose sequence has ended.
        sent, due: due && !finished,
        written: hasBody(draft),
        isTemplate: draft?.source === "template",
        sentCount, totalSteps: followupSteps.length, anyTemplateSent,
      };
    })
    .filter((r) => {
      if (seqLeadFilter === "active")   return !r.finished;
      if (seqLeadFilter === "replied")  return r.finished === "replied";
      if (seqLeadFilter === "bounced")  return r.finished === "bounced";
      // The one filter worth having that is not just a status: which people
      // actually received boilerplate. That is the list someone would chase.
      if (seqLeadFilter === "template") return r.anyTemplateSent;
      return true;
    })
    .filter((r) => {
      const q = seqLeadSearch.trim().toLowerCase();
      if (!q) return true;
      const lead = r.cl.leads;
      return `${lead?.first_name ?? ""} ${lead?.last_name ?? ""} ${lead?.company_name ?? ""}`
        .toLowerCase().includes(q);
    })
    // Oldest send first, so the leads furthest through the sequence — the ones
    // with something to look at — are at the top. Never-sent leads sort last.
    .sort((a, b) => (a.cl.first_sent_at ?? "￿").localeCompare(b.cl.first_sent_at ?? "￿"));

  // Counts describe WORK, so a lead whose sequence has ended is excluded from
  // every bucket except `all` and its own `finished` tally. Counting them made
  // the tab report outstanding work that did not exist.
  const seqFinished = campaignLeads.filter(
    (cl) => cl.crm_status === "replied" || cl.crm_status === "failed",
  );
  const seqLive = campaignLeads.filter(
    (cl) => cl.crm_status !== "replied" && cl.crm_status !== "failed",
  );
  const seqCounts = {
    all: campaignLeads.length,
    active: seqLive.length,
    finished: seqFinished.length,
    replied: campaignLeads.filter((cl) => cl.crm_status === "replied").length,
    bounced: campaignLeads.filter((cl) => cl.crm_status === "failed").length,
    template: campaignLeads.filter((cl) =>
      campaignSteps.some((st) => st.step_order > 1
        && hasReceivedFollowupStep(cl, st.step_order)
        && (cl.all_drafts ?? []).find((d) => d.step_number === st.step_order)?.source === "template"),
    ).length,
  };

  /**
   * What holding sending right now would actually save, counted over every
   * follow-up step for every lead still in sequence.
   *
   * Shown before the hold is confirmed, because "88 still to go" is the number
   * that decides whether holding is worth it — and after it, because "12 already
   * went out" is the part nobody can undo and everybody needs told.
   *
   * `sent` is our own record, which arrives by webhook and can lag by up to 15
   * minutes, so it is a floor rather than an exact figure. The modal says so
   * instead of showing a confident number that quietly grows.
   */
  const holdImpact = (() => {
    let sent = 0, waiting = 0, unwritten = 0;
    const followUps = campaignSteps.filter((st) => st.step_order > 1);
    for (const cl of seqLive) {
      for (const st of followUps) {
        if (hasReceivedFollowupStep(cl, st.step_order)) { sent++; continue; }
        const draft = (cl.all_drafts ?? []).find(
          (d) => d.step_number === st.step_order && d.status !== "rejected" && d.status !== "failed",
        );
        if (draft) waiting++;
        else unwritten++;
      }
    }
    return { sent, waiting, unwritten };
  })();

  /** How this step's follow-ups were written — the accountability number. The
   *  client bought "a personalised email per company"; without this they cannot
   *  tell how many they actually got, and a silent template looks identical to
   *  a real one. */
  const seqQuality = (() => {
    let ai = 0, template = 0, manual = 0;
    const reasons = new Map<string, number>();
    for (const cl of seqLive) {
      const d = (cl.all_drafts ?? []).find((x) => x.step_number === seqStepOrder);
      if (!hasBody(d)) continue;
      if (d.source === "manual") {
        // Edited by hand for this one lead — no longer following the
        // campaign default, so it belongs in its own bucket rather than
        // being counted as an AI-written follow-up.
        manual++;
      } else if (d.source === "template") {
        template++;
        const why = d.fallback_reason ?? "Reason not recorded";
        reasons.set(why, (reasons.get(why) ?? 0) + 1);
      } else ai++;
    }
    return { ai, template, manual, reasons: [...reasons.entries()].sort((a, b) => b[1] - a[1]) };
  })();

  const seqActiveLeadRow =
    seqLeadRows.find((r) => r.cl.id === seqLeadId) ?? seqLeadRows[0] ?? null;

  // The list has no email bodies. Load them for the lead that is open: the
  // Outbox's selected lead and the Sequences tab's open lead. loadData then
  // keeps those rows full on every refresh (openLeadIdsRef).
  const openLeadIds = [
    viewTab === "outbox" ? selectedId : null,
    viewTab === "sequences" && seqPane === "lead" ? seqActiveLeadRow?.cl.id ?? null : null,
  ].filter((x): x is string => !!x);
  const openLeadIdsKey = openLeadIds.join(",");
  const missingDetailKey = openLeadIds
    .filter((cid) => campaignLeads.some((cl) => cl.id === cid && !cl.detail))
    .join(",");
  useEffect(() => {
    openLeadIdsRef.current = openLeadIdsKey ? openLeadIdsKey.split(",") : [];
  }, [openLeadIdsKey]);
  useEffect(() => {
    if (!missingDetailKey) return;
    let cancelled = false;
    void (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || cancelled) return;
      const fresh = await fetchLeadDetails(session.access_token, campaign.id, missingDetailKey.split(","));
      if (!cancelled && fresh.length > 0) setCampaignLeads((prev) => withDetails(prev, fresh, [], []));
    })();
    return () => { cancelled = true; };
  }, [missingDetailKey, campaign.id]);

  /**
   * Every follow-up for the selected lead, one row per step.
   *
   * The tab used to answer "who is getting step 3?", which meant checking on one
   * person took a visit to every step in turn. The question people actually
   * have is "what is this lead getting?" — so the lead is the subject and the
   * steps are the list, matching how Outbox already works.
   */
  /** The day each edited step lands on. Delays stack, so the number typed in is
   *  not the day it sends — showing the running total is what keeps the two
   *  from being confused (it is what put the client's follow-up 2 on day 21). */
  const seqStepEditDays = cumulativeDays(seqStepEdits);

  // Seed the editor from the campaign's real steps. Keyed on the delays
  // themselves rather than a load flag, so a save elsewhere (Options) shows up
  // here too, while typing in this pane does not re-seed and wipe the edit.
  const seqStepSignature = campaignSteps.map((s) => `${s.step_order}:${s.delay}`).join(",");
  useEffect(() => {
    const waits = extractFollowupWaitsFromSteps(campaignSteps);
    const followUps = campaignSteps.filter((st) => st.step_order > 1);
    setSeqStepEdits(waits.map((w, i) => ({
      ...w,
      ai_instruction: followUps[i]?.ai_instruction ?? null,
      fallback_body: followUps[i]?.fallback_body ?? null,
    })));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- signature stands in for the array
  }, [seqStepSignature]);

  const seqLeadTimeline = (() => {
    const cl = seqActiveLeadRow?.cl;
    if (!cl) return [];
    return campaignSteps
      .filter((st) => st.step_order > 1)
      .map((st) => {
        const draft = (cl.all_drafts ?? []).find((d) => d.step_number === st.step_order) ?? null;
        const sent = hasReceivedFollowupStep(cl, st.step_order);
        // Cumulative, because a step's delay is the wait AFTER it — the same
        // arithmetic the writer and Instantly both use. Each delay in its own
        // unit: summing the raw numbers showed a 15-minute step as "day 15".
        const daysFromOpening = campaignSteps
          .filter((p) => p.step_order < st.step_order)
          .reduce((sum, p) => sum + delayInDays(p), 0);
        const dueAt = cl.first_sent_at
          ? new Date(new Date(cl.first_sent_at).getTime() + daysFromOpening * 864e5)
          : null;
        // When the writer will reach this one - the writer's own writeByAt, so a
        // Monday follow-up shows Friday here exactly as it is written. Shown as a
        // real date because "you can still change this" is only useful if it
        // says until when.
        const writesAt = dueAt ? writeByAt(dueAt) : null;
        return {
          step: st, draft, sent, dueAt, writesAt, daysFromOpening,
          written: hasBody(draft) && !isInstantlyPlaceholder(draft?.body),
          isTemplate: draft?.source === "template",
        };
      });
  })();

  /** Same reasoning as versionsSpanOneDay: a row of identical date chips is
   *  useless, so show the clock time while history sits inside one day. */
  const seqVersionsSpanOneDay =
    seqVersions.length > 0 &&
    new Set(seqVersions.map((v) => new Date(v.created_at).toDateString())).size === 1;

  // Switching lead or step must not carry the previous lead's history across —
  // otherwise the panel shows one person's old drafts under another person's
  // name, and "Restore" would write them onto the wrong lead. Keyed on the two
  // pieces of state a user can change rather than on the derived row, so it
  // fires once per switch instead of on every recompute.
  useEffect(() => {
    setSeqHistoryOpen(null);
    setSeqVersions([]);
    setSeqPreviewVersion(null);
  }, [seqLeadId, seqStepOrder]);


  // Status tag for the record header — Attio light/dark tag pairs.
  const statusBadge = ((): { label: string; color: PillColor } => {
    switch (campaign.status) {
      case "Live":      return { label: "Active",    color: "green" };
      case "Paused":    return { label: "Paused",    color: "amber" };
      case "Scheduled": return { label: "Scheduled", color: "blue" };
      default:          return { label: "Draft",     color: "neutral" };
    }
  })();

  return (
    <div className="flex flex-col h-full bg-background">
      {/* ── Page header: breadcrumb + campaign-wide actions ─────────────── */}
      <PageHeader
        crumbs={[
          { label: "Campaigns", icon: <Megaphone />, onClick: onBack },
          { label: campaignName },
        ]}
        actions={
          <>
            {/* Hold sits with the campaign, not inside a tab and not beside
                the lead rail: it stops the whole campaign, so anywhere lead-scoped
                would read as "hold this one lead", which Instantly cannot do.
                Hidden once held — the banner below owns Resume from then on. */}
            {canSend && !sendingHeld && (campaign.status === "Live" || campaign.status === "Scheduled") && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={holdBusy}
                title="Stop Instantly sending anything further on this campaign, including queued follow-ups"
                onClick={() => setHoldConfirmOpen(true)}
                className="text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300"
              >
                {holdBusy ? <Loader2 className="animate-spin" /> : <PauseCircle />}
                Hold sending
              </Button>
            )}
            {viewTab === "outbox" && (
              <>
                {canGenerate && aiFailedLeads.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    disabled={bulkRegenOpening || regenJobActive}
                    title="Ask the AI again for every lead that got the default email because the AI failed"
                    onClick={() => void openBulkRegenerate(aiFailedLeads.map((cl) => cl.id))}
                  >
                    <RotateCcw />
                    Try AI again ({aiFailedLeads.length})
                  </Button>
                )}
                {canGenerate && campaignRegenerableCount > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={bulkRegenOpening || regenJobActive}
                    title={regenJobActive
                      ? "A regeneration is already running for this campaign"
                      : "Regenerate every un-certified draft in this campaign"}
                    onClick={() => void openBulkRegenerate()}
                  >
                    {bulkRegenOpening ? <Loader2 className="animate-spin" /> : <RotateCcw />}
                    Regenerate all ({campaignRegenerableCount})
                  </Button>
                )}
                {canSend && draftReadyLeads.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={certifying || regenJobActive}
                    title={regenJobActive ? "A regeneration is running — certifying is paused until it finishes" : undefined}
                    onClick={handleCertifyAll}
                  >
                    {certifying ? <Loader2 className="animate-spin" /> : null}
                    Certify all ({draftReadyLeads.length})
                  </Button>
                )}
                {canSend && (
                  <Button
                    size="sm"
                    disabled={primaryBusy || certifying || sending || primaryAction.mode === "none"}
                    onClick={() => void handlePrimaryAction()}
                  >
                    {primaryBusy ? <Loader2 className="animate-spin" /> : null}
                    {primaryLabel}
                  </Button>
                )}
              </>
            )}
          </>
        }
      />

      {/* ── Held banner ──────────────────────────────────────────────────────
          Right under the header and outside every tab's body, because a held
          campaign is otherwise invisible: silence looks exactly like working
          normally. Someone who holds sending and gets distracted must trip
          over this. */}
      {sendingHeld && (
        <div className="shrink-0 flex items-center gap-2.5 flex-wrap border-b border-amber-200 bg-amber-50 px-6 py-2 dark:border-amber-500/30 dark:bg-amber-500/10">
          <PauseCircle className="size-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <p className="text-[13px] font-medium text-amber-800 dark:text-amber-300">
            Sending is held
            {heldAt && (
              <span className="font-normal">
                {" "}· since {format(new Date(heldAt), "d MMM, HH:mm")}
              </span>
            )}
            <span className="font-normal"> · nothing goes out until someone resumes</span>
          </p>
          {canSend && sharedOk && (
            <Button
              size="sm"
              className="ml-auto"
              disabled={holdBusy}
              onClick={() => void handleToggleHold(false)}
            >
              {holdBusy ? <Loader2 className="animate-spin" /> : <PlayCircle />}
              Resume sending
            </Button>
          )}
        </div>
      )}

      {/* ── Blocked banner: Instantly stopped a part by itself (bounces,
          broken mailbox) while the campaign still reads Live. */}
      {canSend && (seesAll("campaigns") || campaign.createdBy === appSession?.user.id) && campaign.status === "Live" && !heldAt && !!campaign.blockedParts?.length && (
        <div className="shrink-0 flex items-center gap-2.5 flex-wrap border-b border-red-200 bg-red-50 px-6 py-2 dark:border-red-500/30 dark:bg-red-500/10">
          <AlertTriangle className="size-4 shrink-0 text-red-700 dark:text-red-400" />
          <p className="text-[13px] font-medium text-red-800 dark:text-red-300">
            Instantly stopped sending the {campaign.blockedParts[0].country ?? "Other"} part
            {campaign.blockedParts.length > 1 && ` (+${campaign.blockedParts.length - 1} more)`}
            <span className="font-normal"> — {campaign.blockedParts[0].reason}.</span>
          </p>
          <Button size="sm" className="ml-auto" onClick={() => setFixResumeOpen(true)}>
            <PlayCircle />
            Fix &amp; resume
          </Button>
        </div>
      )}
      <StoppedCampaignsModal
        open={fixResumeOpen}
        onOpenChange={setFixResumeOpen}
        focusCampaignId={campaign.id}
        onDone={() => { if (appSession?.access_token) void loadCampaigns(appSession.access_token); }}
      />

      {/* ── Record header: name (editable), status and mode ──────────────── */}
      <RecordHeader
        className="pt-4 pb-2"
        avatar={
          <div className="grid size-9 place-items-center rounded-lg border border-border bg-field text-muted-foreground shadow-xs">
            <Megaphone className="size-4" />
          </div>
        }
        title={editingName ? (
          <span className="flex items-center gap-1.5 min-w-0">
            <Input
              autoFocus
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleSaveName();
                if (e.key === "Escape") { setEditingName(false); setNameDraft(campaignName); }
              }}
              className="h-8 w-72 text-[15px] font-semibold"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={savingName}
              onClick={() => void handleSaveName()}
              aria-label="Save campaign name"
              className="text-muted-foreground hover:text-foreground"
            >
              {savingName ? <Loader2 className="animate-spin" /> : <Check />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={savingName}
              onClick={() => { setEditingName(false); setNameDraft(campaignName); }}
              aria-label="Cancel"
              className="text-muted-foreground hover:text-foreground"
            >
              <X />
            </Button>
          </span>
        ) : (
          <span className="flex items-center gap-1 min-w-0">
            <span className="truncate">{campaignName}</span>
            {canEditSettings && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => { setNameDraft(campaignName); setEditingName(true); }}
                aria-label="Edit campaign name"
                title="Rename campaign"
                className="shrink-0 text-muted-foreground hover:text-foreground [&_svg]:size-3.5"
              >
                <Pencil />
              </Button>
            )}
          </span>
        )}
        badges={
          <>
            <Pill shape="sm" color={statusBadge.color}>{statusBadge.label}</Pill>
            {sendingHeld && <Pill shape="sm" color="amber">Sending held</Pill>}
            <Pill shape="sm" color="neutral">{campaign.humanInLoop ? "Human review" : "Auto-send"}</Pill>
            <span className="text-xs text-muted-foreground tabular-nums">
              {analyticsTotalLeads} lead{analyticsTotalLeads === 1 ? "" : "s"}
              {campaign.createdAt ? ` · created ${format(new Date(`${campaign.createdAt}T00:00:00`), "d MMM yyyy")}` : ""}
            </span>
          </>
        }
      />

      {/* Drafts stalling on a dead API key is felt HERE first — an employee
          watching their own campaign sit at "No draft" is the person most
          likely to notice and the least able to explain it. The banner renders
          nothing when healthy, so empty:hidden collapses the spacing away. */}
      <div className="shrink-0 px-6 pt-2 empty:hidden">
        <ServiceHealthBanner />
      </div>

      {/* Credits ran out while drafting. Leads waiting do not count as failed;
          they're written automatically once credits are back. Until then the
          campaign can send what's ready, or give the rest the default email. */}
      {draftingPaused && progress && (
        <div className="shrink-0 px-6 pt-2">
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center gap-3 dark:border-amber-500/30 dark:bg-amber-500/10">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-amber-800 dark:text-amber-300">Drafting paused: the AI is out of credits</p>
              <p className="text-xs text-foreground">
                {progress.total - progress.pending} of {progress.total} emails written. The other {progress.pending} are written automatically within a minute of the credits being topped up.
              </p>
            </div>
            {canSend && certifiedCount > 0 && (
              <Button size="sm" disabled={sending} onClick={() => void handlePrimaryAction(true)}>
                Send the {certifiedCount} ready
              </Button>
            )}
            {canEditSettings && (
              <Button size="sm" variant="outline" disabled={usingDefault} onClick={() => void handleUseDefault()}>
                {usingDefault ? <Loader2 className="animate-spin" /> : null}
                Use default email for the other {progress.pending}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* ── Section tabs — Attio underline tabs under the record header ── */}
      <div className="shrink-0 px-6">
        <SegmentedTabs
          variant="underline"
          value={viewTab}
          onValueChange={setViewTab}
          options={campaignTabs}
        />
      </div>

      {/* ── Section content ──────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">

      {/* ── Analytics ─────────────────────────────────────────────────────── */}
      {viewTab === "analytics" && (
        <div className="flex flex-col flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
          {canGenerate && progress && progress.failed > 0 && (
            <div className="px-6 pt-4 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
                disabled={retryingAll}
                onClick={() => void handleRetryAllFailed()}
              >
                {retryingAll ? <Loader2 className="animate-spin" /> : <RotateCcw />}
                Retry ({progress.failed})
              </Button>
            </div>
          )}

          {
            /* ── Analytics view ── */
            <div className="px-6 pt-4 pb-6 flex flex-col gap-3 flex-1 min-h-0">
              {/* Stat cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
                {[
                  { label: "Leads",      value: analyticsTotalLeads, accent: "" },
                  // Sent (delivered total) splits into exactly one of No reply
                  // yet / Replied / Bounced — those three always sum back to
                  // Sent, so nothing is double-counted or hidden inside another
                  // tile the way the old "Sent = delivered minus everything
                  // else" framing did.
                  { label: "Sent",         value: analyticsDelivered, accent: "", sub: "reached an inbox" },
                  { label: "No reply yet", value: analyticsSent,      accent: "", sub: "delivered, nothing back yet" },
                  { label: "Replied",      value: analyticsReplied,   accent: "", sub: `${analyticsReplyRate}% reply rate` },
                  { label: "Bounced",      value: analyticsBounced,   accent: "red" },
                  { label: "Certified",  value: report?.totals.certified ?? 0, accent: "", sub: report ? `${report.rates.certifyRate}% of drafts` : undefined },
                  { label: "Hot",        value: analyticsHot,        accent: "red" },
                  { label: "Cold",       value: analyticsCold,       accent: "sky" },
                ].map(({ label, value, accent, sub }) => (
                  // Compact Attio tiles: label, number, one muted line — no
                  // icon badge, so eight fit on one row at laptop width.
                  <StatTile
                    key={label}
                    label={label}
                    value={value}
                    sub={sub}
                    tone={accent === "red" ? "red" : accent === "sky" ? "sky" : "neutral"}
                  />
                ))}
              </div>

              {/* Cost. LLM/model spend only — Apollo reveal credits and
                  Firecrawl scrapes are not attributed per-campaign anywhere in
                  the data model yet (both are spent at the organization level,
                  before a lead is ever attached to a campaign), so they are
                  deliberately not shown here rather than guessed at. */}
              <div className="rounded-lg border border-border bg-card p-4">
                <div className="flex items-center gap-1.5">
                  <p className="text-[13px] font-medium text-foreground">Cost</p>
                  {llmCost && (
                    <InfoTooltip
                      text={`AI/model spend only, tracked since ${format(new Date(llmCost.trackingStartedAt), "d MMM yyyy")}. Apollo lead credits and Firecrawl enrichment cost aren't attributed per campaign yet.`}
                    />
                  )}
                </div>

                {llmCostLoading ? (
                  <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Loading…
                  </div>
                ) : !llmCost || llmCost.totalCalls === 0 ? (
                  <p className="py-4 text-sm text-muted-foreground">No AI calls recorded for this campaign yet.</p>
                ) : (
                  <div className="mt-2 space-y-3">
                    <div className="flex items-end gap-2">
                      <DollarSign className="size-4 text-muted-foreground shrink-0 mb-1" />
                      <p className="text-xl font-semibold tabular-nums">
                        {formatUsd(llmCost.totalCostUsd)}
                      </p>
                      {!llmCost.hasKnownCost && (
                        <span className="text-xs text-muted-foreground mb-1">— no priced calls yet</span>
                      )}
                      {llmCost.hasKnownCost && llmCost.unknownCostCalls > 0 && (
                        <span className="text-xs text-amber-700 dark:text-amber-400 mb-1">
                          + {llmCost.unknownCostCalls} call{llmCost.unknownCostCalls === 1 ? "" : "s"} with an unpriced model, not counted
                        </span>
                      )}
                    </div>

                    {/* Every dollar as rate × count = subtotal, one row per kind
                        of call, so the total is something you can check by hand
                        rather than a single number you have to take on faith. */}
                    <div className="rounded-md border border-border overflow-hidden">
                      {/* table-fixed + explicit widths: auto layout lets a
                          long model id (e.g. a dated snapshot tag) force the
                          whole table, and with it the Analytics tab, wider
                          than the drawer — which showed up as the tab itself
                          scrolling sideways. */}
                      <Table className="table-fixed">
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            <TableHead className="w-[28%]">Purpose</TableHead>
                            <TableHead className="w-[32%]">Model</TableHead>
                            <TableHead className="text-right w-[13%]">Calls</TableHead>
                            <TableHead className="text-right w-[13%]">Cost / call</TableHead>
                            <TableHead className="text-right w-[14%]">Subtotal</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {llmCost.purposes.map((p) => (
                            <TableRow key={`${p.purpose}::${p.model}`} className="hover:bg-transparent">
                              <TableCell className="truncate">{p.label}</TableCell>
                              <TableCell className="text-muted-foreground truncate" title={p.model}>
                                {p.model}
                              </TableCell>
                              <TableCell className="text-right tabular-nums text-muted-foreground">
                                {p.calls}
                              </TableCell>
                              <TableCell className="text-right tabular-nums text-muted-foreground">
                                {p.calls > 0 ? formatUsd(p.costUsd / p.calls) : "—"}
                              </TableCell>
                              <TableCell className="text-right tabular-nums font-medium">
                                {formatUsd(p.costUsd)}{p.hasUnknownCost && <span className="text-amber-700 dark:text-amber-400">*</span>}
                              </TableCell>
                            </TableRow>
                          ))}
                          <TableRow className="bg-secondary hover:bg-secondary">
                            <TableCell className="font-semibold">Total</TableCell>
                            <TableCell />
                            <TableCell className="text-right tabular-nums font-semibold">
                              {llmCost.totalCalls}
                            </TableCell>
                            <TableCell />
                            <TableCell className="text-right tabular-nums font-semibold">
                              {formatUsd(llmCost.totalCostUsd)}
                            </TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </div>

                    <p className="text-[11px] text-muted-foreground">
                      {llmCost.totalCalls} call{llmCost.totalCalls === 1 ? "" : "s"}
                      {llmCost.failedCalls > 0 ? ` · ${llmCost.failedCalls} failed` : ""}
                      {" · "}tracked since {format(new Date(llmCost.trackingStartedAt), "d MMM yyyy")}
                    </p>
                  </div>
                )}
              </div>

              {/* Chart grid */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                {!analyticsChartsReady ? (
                  <>
                    <AnalyticsChartSkeleton />
                    <AnalyticsChartSkeleton />
                    <AnalyticsChartSkeleton />
                  </>
                ) : (
                <>
                {/* Pipeline donut + legend */}
                <div className="rounded-lg border border-border bg-card p-4">
                  <p className="text-[13px] font-medium text-foreground mb-2">Pipeline</p>
                  <div className="flex items-center gap-3">
                    <CampaignDonutChart data={pipelineData} />
                    <div className="flex-1 space-y-1.5 min-w-0">
                      {pipelineData.map((s) => (
                        <div key={s.name} className="flex items-center justify-between text-xs gap-2">
                          <span className="flex items-center gap-1.5 text-muted-foreground truncate">
                            <span className="size-2 rounded-full shrink-0" style={{ background: s.fill, opacity: s.opacity }} />
                            <span className="truncate">{s.name}</span>
                          </span>
                          <span className="font-medium tabular-nums shrink-0 text-foreground">{s.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Draft funnel bar chart */}
                <div className="rounded-lg border border-border bg-card p-4">
                  <p className="text-[13px] font-medium text-foreground mb-2">Draft funnel</p>
                  {report ? (
                    <CampaignBarChart data={funnelData} />
                  ) : (
                    <div className="h-[140px] flex items-center justify-center">
                      {reportLoading ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : (
                        <p className="text-xs text-muted-foreground">No data yet</p>
                      )}
                    </div>
                  )}
                </div>

                {/* Lead temperature donut + legend */}
                <div className="rounded-lg border border-border bg-card p-4">
                  <p className="text-[13px] font-medium text-foreground mb-2">Lead temperature</p>
                  <div className="flex items-center gap-3">
                    <CampaignDonutChart data={tempData} />
                    <div className="flex-1 space-y-1.5 min-w-0">
                      {tempData.map((s) => (
                        <div key={s.name} className="flex items-center justify-between text-xs gap-2">
                          <span className="flex items-center gap-1.5 text-muted-foreground truncate">
                            <span className="size-2 rounded-full shrink-0" style={{ background: s.fill, opacity: s.opacity }} />
                            <span className="truncate">{s.name}</span>
                          </span>
                          <span className="font-medium tabular-nums shrink-0 text-foreground">{s.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                </>
                )}
              </div>

              {/* Follow-up summary tiles — cheap aggregates over the same data
                  the step-performance panel below already computes. No due
                  DATES are tracked anywhere in this app (only which step was
                  last confirmed), so these are honestly "how many still have
                  more sequence ahead of them", not "how many are due today". */}
              {stepDeliveryPct.length > 1 && (
                <div className="grid grid-cols-3 gap-2">
                  <StatTile label="Follow-ups sent" value={followupsSentTotal} sub="at least one, all-time" />
                  <StatTile label="Follow-ups pending" value={followupsDueTotal} tone={followupsDueTotal > 0 ? "amber" : "neutral"} sub="still have more steps queued" />
                  <StatTile label="Stopped" value={followupsStoppedTotal} sub="replied or bounced — sequence ends" />
                </div>
              )}

              {/* Sequence step performance + Replied vs Sent */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                {!analyticsChartsReady ? (
                  <div className="rounded-lg border border-border bg-card p-4 lg:col-span-2">
                    <Skeleton className="h-3 w-40 mb-3" />
                    <div className="space-y-3">
                      {[100, 80, 60].map((w, i) => (
                        <div key={i} className="space-y-1">
                          <Skeleton className="h-2.5" style={{ width: `${w}%` }} />
                          <Skeleton className="h-2.5 rounded-full" />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : stepDeliveryPct.length > 0 && (
                  <div className="rounded-lg border border-border bg-card p-4 lg:col-span-2">
                    <div className="flex items-center gap-1.5 mb-1">
                      <p className="text-[13px] font-medium text-foreground">Sequence step performance</p>
                      <InfoTip
                        side="right"
                        text="Each row is one email in this campaign's sequence — Opening email is the initial outreach, Follow-up 1 is the first follow-up, and so on. Sent = actually delivered, confirmed by Instantly's own send webhook (not just handed to Instantly's queue). A bounce still counts as sent — the mail left, the mailbox rejected it — so the red marker sits inside the sent portion, showing how many of that step's sends bounced."
                      />
                    </div>
                    <p className="text-xs text-muted-foreground mb-3">% of leads actually delivered each email in the sequence</p>
                    <div className="space-y-3">
                      {stepDeliveryPct.map((s) => (
                        <div key={s.name}>
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-medium">{s.name}</span>
                            <span className="text-muted-foreground tabular-nums">
                              {s.sent}/{s.total} sent · {s.pct}%
                              {s.bounced > 0 && <span className="ml-1.5 text-destructive">· {s.bounced} bounced</span>}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-secondary overflow-hidden relative">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${s.pct}%` }}
                            />
                            {s.bounced > 0 && s.total > 0 && (
                              <div
                                className="absolute top-0 h-full w-[2px] bg-destructive"
                                style={{ left: `${Math.max(0, (s.sent - s.bounced) / s.total * 100)}%` }}
                                title={`${s.bounced} bounced at this step`}
                              />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Replied vs Sent */}
                {!analyticsChartsReady ? (
                  <AnalyticsChartSkeleton />
                ) : (
                <div className="rounded-lg border border-border bg-card p-4">
                  <p className="text-[13px] font-medium text-foreground mb-1">Replied vs. delivered</p>
                  <p className="text-xs text-muted-foreground mb-2">
                    {analyticsReplyRate}% of delivered emails on this campaign got a reply
                  </p>
                  <CampaignBarChart
                    data={[
                      { name: "Delivered", v: analyticsDelivered, fill: "var(--primary)", opacity: 1 },
                      { name: "Replied",   v: analyticsReplied,   fill: "#22c55e",        opacity: 1 },
                    ]}
                  />
                </div>
                )}
              </div>
            </div>
          }
        </div>
      )}

      {/* ── Leads ─────────────────────────────────────────────────────────── */}
      {viewTab === "leads" && (
        <div className="flex flex-col flex-1 min-h-0">
          {/* Header row */}
          <div className="px-6 py-1.5 min-h-11 border-b border-border shrink-0 flex items-center gap-2 flex-wrap">
            {/* Search */}
            <SearchInput
              value={leadsSearch}
              onChange={setLeadsSearch}
              placeholder="Search leads…"
              size="sm"
              wrapperClassName="w-60"
            />

            {/* Delivery filter — dropdown right next to search, matching the
                Leads table pattern. "Not queued" and "Send failed" are left
                out of the picker entirely (not meaningful filters day-to-day);
                the remaining buckets only show up once they're non-empty. */}
            <Select value={leadsDelivery} onValueChange={(v) => setLeadsDelivery(v)}>
              <SelectTrigger className="h-8 w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start" className="min-w-44">
                <SelectItem value="all">All ({campaignLeads.length})</SelectItem>
                {(["sending", "sent", "replied", "bounced"] as const)
                  .filter((b) => (deliveryCounts[b] ?? 0) > 0)
                  .map((b) => (
                    <SelectItem key={b} value={b}>
                      {/* Sitting right next to "Follow-up sent" invites reading
                          this as the delivered total, but deliveryBucket's
                          "sent" excludes anyone who has since replied or
                          bounced — same distinction the Analytics tab makes
                          with "No reply yet" vs "Sent". Only overridden here;
                          DELIVERY_BUCKET_LABELS.sent stays "Sent" for the
                          per-lead badge, where it reads fine standing alone. */}
                      {b === "sent" ? "No reply yet" : DELIVERY_BUCKET_LABELS[b]} ({deliveryCounts[b] ?? 0})
                    </SelectItem>
                  ))}
                {/* Per step, so "sent" and "due" say WHICH follow-up. Empty
                    buckets are hidden, same rule the delivery buckets follow. */}
                {followupStepCounts.map((f) => (
                  <Fragment key={f.stepOrder}>
                    {f.sent > 0 && (
                      <SelectItem value={`followup_sent_${f.stepOrder}`}>
                        {f.label} sent ({f.sent})
                      </SelectItem>
                    )}
                    {f.due > 0 && (
                      <SelectItem value={`followup_${f.stepOrder}`}>
                        {f.label} due ({f.due})
                      </SelectItem>
                    )}
                  </Fragment>
                ))}
                {/* Who wrote the opening email: find the leads that got the
                    default email and check them before sending. */}
                {AUTHOR_FILTERS.map((f) => {
                  const n = campaignLeads.filter(f.test).length;
                  return n > 0 ? <SelectItem key={f.id} value={f.id}>{f.label} ({n})</SelectItem> : null;
                })}
              </SelectContent>
            </Select>

            {/* Sort pills */}
            <SegmentedTabs
              size="sm"
              value={leadsSort}
              onValueChange={setLeadsSort}
              options={[
                { value: "az", label: "A–Z" },
                { value: "newest", label: "Newest" },
              ]}
            />

            {canWrite && leadsCheckedRemovable.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="ml-auto text-destructive hover:text-destructive"
                disabled={removing}
                onClick={() => setRemoveIds(leadsCheckedRemovable)}
              >
                <UserMinus />
                Remove from campaign ({leadsCheckedRemovable.length})
              </Button>
            )}

            {/* List/Kanban toggle */}
            <SegmentedTabs
              size="sm"
              className={leadsCheckedRemovable.length > 0 ? undefined : "ml-auto"}
              value={leadsViewMode}
              onValueChange={setLeadsViewMode}
              options={[
                { value: "list", label: "List", icon: List },
                { value: "kanban", label: "Kanban", icon: LayoutGrid },
              ]}
            />
          </div>

          {leadsViewMode === "kanban" ? (
            /* ── Kanban view ── */
            <div className="flex flex-col flex-1 min-h-0">
              <CampaignKanban
                leads={filteredLeads}
                selectedId={selectedId}
                onSelect={handleKanbanSelect}
                onRetry={handleRetryOne}
                retryingId={retryingId}
              />
              {error && <p className="text-sm text-destructive px-4 pb-3">{error}</p>}
            </div>
          ) : (
          /* Table — Attio grid, edge to edge under the toolbar */
          <div className="flex-1 min-h-0 overflow-y-auto">
              {loading ? (
                <div className="animate-pulse">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div key={i} className="flex h-9 items-center gap-4 px-6 border-b border-border">
                      <div className="size-4 rounded bg-secondary" />
                      <div className="size-6 rounded-full bg-secondary" />
                      <div className="h-3 w-32 bg-secondary rounded" />
                      <div className="h-3 w-44 bg-secondary rounded" />
                      <div className="h-4 w-16 bg-secondary rounded ml-auto" />
                    </div>
                  ))}
                </div>
              ) : filteredLeads.length === 0 ? (
                <EmptyState
                  boxed={false}
                  icon={Users}
                  title={leadsSearch ? "No leads found" : "No leads yet"}
                  message={leadsSearch ? "No leads match your search." : "Leads added to this campaign show up here."}
                />
              ) : (
                <Table className="border-b border-border">
                  <TableHeader className="sticky top-0 z-10 bg-background">
                    <TableRow>
                      <TableHead className="w-10 pl-6 pr-2">
                        {(() => {
                          const removable = filteredLeads.filter(isRemovableLead);
                          const all = removable.length > 0 && removable.every((cl) => leadsCheckedIds.has(cl.id));
                          return (
                            <button
                              type="button"
                              aria-label={all ? "Untick all" : "Tick all leads that can be removed"}
                              disabled={removable.length === 0}
                              onClick={() => setLeadsCheckedIds(all ? new Set() : new Set(removable.map((cl) => cl.id)))}
                              className="flex items-center"
                            >
                              <AppCheckbox checked={all} disabled={removable.length === 0} />
                            </button>
                          );
                        })()}
                      </TableHead>
                      <TableHead className="w-12 text-right">#</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Job title</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Company</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredLeads.map((cl, index) => {
                      const lead = cl.leads;
                      const name = [lead?.first_name, lead?.last_name].filter(Boolean).join(" ") || "Unknown";
                      return (
                        <TableRow
                          key={cl.id}
                          onClick={() => handleOpenInOutbox(cl.id)}
                          onMouseEnter={() => prefetchLead(cl.lead_id)}
                          data-state={leadsCheckedIds.has(cl.id) ? "selected" : undefined}
                          className="group cursor-pointer"
                        >
                          <TableCell
                            className="w-10 pl-6 pr-2"
                            title={isRemovableLead(cl) ? undefined : "Already sent. Can't be removed."}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!isRemovableLead(cl)) return;
                              setLeadsCheckedIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(cl.id)) next.delete(cl.id); else next.add(cl.id);
                                return next;
                              });
                            }}
                          >
                            <AppCheckbox checked={leadsCheckedIds.has(cl.id)} disabled={!isRemovableLead(cl)} />
                          </TableCell>
                          <TableCell className="w-12 text-right text-xs text-muted-foreground tabular-nums">{index + 1}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Avatar name={name} size="sm" />
                              <span className="font-medium truncate max-w-[160px]">{name}</span>
                            </div>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            <span className="whitespace-nowrap">{lead?.email}</span>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            <span className="truncate block max-w-[160px]">{lead?.title}</span>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {(() => {
                                const activity = getDraftActivity(cl);
                                const ds = cl.email_drafts?.status;
                                const pills: { label: string; color: PillColor }[] = [];

                                // Draft pill — an in-flight generation/regeneration
                                // outranks the stored status, which is still the
                                // superseded version until the new one lands.
                                if (activity) {
                                  pills.push({ label: `${DRAFT_ACTIVITY_LABEL[activity]}…`, color: "blue" });
                                } else if (ds === "draft") {
                                  pills.push({ label: "Draft", color: "amber" });
                                } else if (ds === "generating") {
                                  pills.push({ label: "Generating…", color: "blue" });
                                } else if (ds === "failed") {
                                  pills.push({ label: "Failed", color: "red" });
                                } else if (ds === "approved") {
                                  pills.push({ label: "Certified", color: "primary" });
                                }
                                if (!activity && isAiFailedDefault(cl)) {
                                  pills.push({ label: "AI failed", color: "red" });
                                } else if (!activity && isDefaultEmail(cl) && ds !== "sent") {
                                  pills.push({ label: "Default email", color: "neutral" });
                                }

                                // Delivery pill — exactly one, straight off the shared
                                // bucket so this and the filter chips can never disagree.
                                // 'not_queued' has no pill of its own: the draft pill
                                // above already says where such a lead stands.
                                const delivery = deliveryBucket(cl);
                                if (delivery !== "not_queued") {
                                  pills.push({ label: deliveryLabel(cl), color: DELIVERY_PILL_COLOR[delivery] });
                                }

                                // Fallback if nothing matched
                                if (pills.length === 0) {
                                  pills.push({ label: waitingLabel, color: "neutral" });
                                }

                                return pills.map(({ label, color }) => (
                                  <span key={label} className={pillClass({ color, shape: "sm", className: "leading-none" })}>
                                    {label}
                                  </span>
                                ));
                              })()}
                              {/* Where this contact came from — otherwise a
                                  person nobody imported just appears inside a
                                  running campaign. */}
                              {cl.leads?.replaces_lead_id && (
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); openOriginalOf(cl); }}
                                  title={`${replacesTooltip(cl)} — open them`}
                                  className={pillClass({ color: "neutral", shape: "sm", className: "leading-none transition-colors hover:text-foreground" })}
                                >
                                  <CornerDownRight className="size-3" />
                                  Replacement
                                </button>
                              )}
                              {/* The only action a bounce allows: try another
                                  address at the same company — until someone
                                  has, at which point it reads as handled so the
                                  next person doesn't do it twice. */}
                              {deliveryBucket(cl) === "bounced" && (
                                cl.replaced_by_lead_id ? (
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); openReplacementOf(cl); }}
                                    title={`${replacedTooltip(cl)} — open them`}
                                    className={pillClass({ color: "green", shape: "sm", className: "leading-none transition-colors hover:opacity-80" })}
                                  >
                                    <Check className="size-3" />
                                    Replaced
                                  </button>
                                ) : canWrite && (
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); openReplace(cl); }}
                                    className={pillClass({ color: "neutral", shape: "sm", className: "leading-none bg-field transition-colors hover:bg-hover hover:text-foreground" })}
                                    title="Add another contact at this company"
                                  >
                                    <UserPlus className="size-3" />
                                    Replace
                                  </button>
                                )
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            <span className="truncate block max-w-[160px]">{lead?.company_name}</span>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
          </div>
          )}
        </div>
      )}

      {/* ── Outbox ────────────────────────────────────────────────────────── */}
      {viewTab === "outbox" && (
        <div className="flex flex-1 min-h-0">
          {/* Left: unified lead list */}
          <div className="w-[280px] h-full shrink-0 border-r border-border flex flex-col bg-card">
            {/* Header */}
            <div className="border-b border-border shrink-0">
              <div className="px-3 pt-2 flex flex-wrap items-center gap-1.5">
                <Select value={outboxFilter} onValueChange={(v) => setOutboxFilter(v as typeof outboxFilter)}>
                  <SelectTrigger className="h-8 basis-full min-w-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {OUTBOX_FILTERS.map(({ id, label }) => (
                      <SelectItem key={id} value={id}>
                        {label} ({outboxFilterCounts[id]})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={leadsSort} onValueChange={(v) => setLeadsSort(v as CampaignLeadsSort)}>
                  <SelectTrigger className="h-7 w-auto shrink-0 mr-auto text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="az">A–Z</SelectItem>
                    <SelectItem value="newest">Newest</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  disabled={syncingReplies}
                  title="Sync replies"
                  onClick={() => void runSyncReplies()}
                  className="shrink-0 text-muted-foreground hover:text-foreground [&_svg]:size-3.5"
                >
                  <RefreshCw className={cn(syncingReplies && "animate-spin")} />
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="icon-sm"
                  title="Open in Unibox"
                  className="shrink-0 text-muted-foreground hover:text-foreground [&_svg]:size-3.5"
                >
                  <a href={`/unibox?campaign_id=${campaign.id}`}>
                    <ExternalLink />
                  </a>
                </Button>
              </div>
              {/* Wraps rather than collides: this panel is ~265px wide, and the
                  label plus the action buttons do not fit on one line. Both
                  groups are shrink-0 so the actions wrap to their own row
                  instead of squeezing "Deselect all" and the selected count
                  down to clipped stubs. */}
              <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                <div className="flex items-center gap-2 shrink-0">
                  {outboxSelectableFilteredLeads.length > 0 && (
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      onClick={() => {
                        const selectableLeads = outboxSelectableFilteredLeads;
                        const ids = selectableLeads.map((cl) => cl.id);
                        const allSelected = selectableLeads.every((cl) => checkedIds.has(cl.id));
                        if (allSelected) {
                          setCheckedIds((prev) => {
                            const next = new Set(prev);
                            for (const id of ids) next.delete(id);
                            return next;
                          });
                        } else {
                          setCheckedIds((prev) => {
                            const next = new Set(prev);
                            for (const id of ids) next.add(id);
                            return next;
                          });
                        }
                      }}
                      className="h-auto p-0 text-xs text-muted-foreground hover:text-foreground shrink-0"
                    >
                      {outboxSelectableFilteredLeads.every((cl) => checkedIds.has(cl.id))
                        ? "Deselect all"
                        : `Select all (${outboxSelectableFilteredLeads.length})`}
                    </Button>
                  )}
                  {outboxCheckedCount > 0 && (
                    <span className="text-xs font-medium text-foreground truncate">
                      {outboxCheckedCount} selected
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5 min-w-0">
                  {/* Selection-scoped only. "Regenerate all" lives in the header,
                      so with nothing ticked this button stays out of the way
                      instead of showing the same count twice. */}
                  {canGenerate && outboxCheckedRegenIds.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0 px-2 text-xs [&_svg]:size-3"
                      disabled={bulkRegenOpening || regenJobActive}
                      title={regenJobActive
                        ? "A regeneration is already running for this campaign"
                        : "Regenerate the selected drafts"}
                      onClick={() => void openBulkRegenerate(outboxCheckedRegenIds)}
                    >
                      {bulkRegenOpening ? <Loader2 className="animate-spin" /> : <RotateCcw />}
                      Regenerate ({outboxCheckedRegenIds.length})
                    </Button>
                  )}
                  {canWrite && outboxCheckedRemovableIds.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0 px-2 text-xs text-destructive hover:text-destructive [&_svg]:size-3"
                      disabled={removing}
                      title="Take the ticked leads out of this campaign"
                      onClick={() => setRemoveIds(outboxCheckedRemovableIds)}
                    >
                      <UserMinus />
                      Remove ({outboxCheckedRemovableIds.length})
                    </Button>
                  )}
                  {canSend && outboxCertifyDraftIds.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0 px-2 text-xs [&_svg]:size-3"
                      disabled={certifying || regenJobActive}
                      title={regenJobActive ? "A regeneration is running — certifying is paused until it finishes" : undefined}
                      onClick={() => void handleBulkCertify(outboxCertifyDraftIds)}
                    >
                      {certifying ? <Loader2 className="animate-spin" /> : null}
                      Certify ({outboxCertifyDraftIds.length})
                    </Button>
                  )}
                </div>
              </div>
              {regenJobActive && regenJob && (
                <div className="px-3 pb-2.5 pt-0.5 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xs font-medium text-foreground truncate">Regenerating drafts</p>
                    <p className="tabular-nums text-xs text-muted-foreground shrink-0">
                      {regenJob.processed} / {regenJob.total}
                    </p>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${regenJob.total > 0 ? Math.round((regenJob.processed / regenJob.total) * 100) : 0}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] text-muted-foreground truncate">
                      {regenJob.failed > 0 && (
                        <span className="text-destructive">{regenJob.failed} failed · </span>
                      )}
                      Safe to close this window.
                    </p>
                    {canGenerateAll && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={cancellingJob}
                        onClick={() => void handleCancelRegenJob()}
                        className="h-6 shrink-0 px-2 text-[11px] text-muted-foreground hover:text-destructive"
                      >
                        {cancellingJob ? <Loader2 className="size-3 animate-spin" /> : "Cancel"}
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="flex-1 overflow-y-auto">
              {outboxFilteredLeads.length === 0 ? (
                <p className="p-6 text-sm text-muted-foreground text-center">
                  {campaignLeads.length === 0 ? "No leads yet." : "No leads match this filter."}
                </p>
              ) : outboxFilteredLeads.map((cl) => {
                const lead = cl.leads;
                const name = [lead?.first_name, lead?.last_name].filter(Boolean).join(" ") || "Unknown";
                const isActive = selectedId === cl.id;
                const isChecked = checkedIds.has(cl.id);
                const thread = outboxThreadByLeadId.get(cl.id) ?? null;

                // has_reply (from the light list) draws a replied lead as replied
                // while the Outbox replies list is still loading.
                if (thread || (!repliesFetched && cl.has_reply)) {
                  const latestMsg = thread?.messages[thread.messages.length - 1];
                  const replyDraftStatus = latestMsg?.reply_drafts[latestMsg.reply_drafts.length - 1]?.status;
                  const statusConfig: Record<string, { label: string; color: PillColor }> = {
                    generating: { label: "Generating", color: "amber" },
                    draft:      { label: "Draft",       color: "primary" },
                    approved:   { label: "Certified",   color: "green" },
                    sent:       { label: "Sent",        color: "neutral" },
                    failed:     { label: "Failed",      color: "red" },
                  };
                  const sc = replyDraftStatus ? statusConfig[replyDraftStatus] : null;
                  return (
                    <button
                      key={cl.id}
                      type="button"
                      onClick={() => setSelectedId(cl.id)}
                      onMouseEnter={() => prefetchLead(cl.lead_id)}
                      className={cn(
                        "flex w-full items-center gap-2 border-b border-border px-3 py-2 text-left transition-colors",
                        isActive ? "bg-primary/5" : "hover:bg-hover",
                      )}
                    >
                      <Avatar name={name} size="sm" />
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-medium truncate text-foreground">{name}</p>
                        <div className="mt-1 flex items-center gap-1 flex-wrap">
                          <span className={pillClass({ color: "blue", shape: "sm", className: "leading-none" })}>Reply received</span>
                          {sc && <span className={pillClass({ color: sc.color, shape: "sm", className: "leading-none" })}>{sc.label}</span>}
                        </div>
                      </div>
                      {thread && thread.messages.length > 1 && (
                        <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">{thread.messages.length}</span>
                      )}
                    </button>
                  );
                }

                const activity = getDraftActivity(cl);
                const status = cl.email_drafts?.status ?? "none";
                const delivery = deliveryBucket(cl);
                const inFlightColor: PillColor = "amber";
                const statusConfig: Record<string, { label: string; color: PillColor }> = {
                  generating: { label: "Generating", color: inFlightColor },
                  draft:      { label: "Draft",       color: "primary" },
                  approved:   { label: "Certified",   color: "green" },
                  sent:       { label: "Sent",        color: "neutral" },
                  failed:     { label: "Failed",      color: "red" },
                  none:       {
                    label: waitingLabel,
                    color: "neutral",
                  },
                };
                // An in-flight row wins over whatever draft_id still resolves to:
                // during a regeneration that's the superseded ('rejected') version,
                // which has no entry here and would otherwise fall through to
                // "No draft" — exactly the blink this is meant to remove.
                // Once mail has a delivery outcome, prefer that pill (Bounced /
                // Sending / Sent / Replied) over draft status — drafts stay
                // "sent" after a bounce, which hid the red Bounced pill here.
                const sc = activity
                  ? { label: DRAFT_ACTIVITY_LABEL[activity], color: inFlightColor }
                  : delivery !== "not_queued"
                    ? { label: deliveryLabel(cl), color: DELIVERY_PILL_COLOR[delivery] }
                    : statusConfig[status] ?? statusConfig.none;
                const showCheckbox = status !== "sent" && delivery === "not_queued";
                const canCheck = showCheckbox;
                return (
                  <div
                    key={cl.id}
                    className={cn(
                      "flex items-center cursor-pointer border-b border-border transition-colors",
                      isActive ? "bg-primary/5" : "hover:bg-hover",
                    )}
                    onClick={() => setSelectedId(cl.id)}
                    onMouseEnter={() => prefetchLead(cl.lead_id)}
                  >
                    {showCheckbox && (
                      <div
                        className="w-9 shrink-0 py-2 pl-3 flex items-center"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!canCheck) return;
                          setCheckedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(cl.id)) next.delete(cl.id); else next.add(cl.id);
                            return next;
                          });
                        }}
                      >
                        <AppCheckbox
                          checked={isChecked && canCheck}
                          disabled={!canCheck}
                        />
                      </div>
                    )}
                    <div className={cn("flex items-center gap-2 flex-1 min-w-0 py-2 pr-3", showCheckbox ? "pl-1" : "pl-3")}>
                      <Avatar name={name} size="sm" />
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-medium truncate text-foreground">{name}</p>
                        <span className="mt-1 flex flex-wrap items-center gap-1">
                          <span className={pillClass({ color: sc.color, shape: "sm", className: "leading-none" })}>
                            {activity && <Loader2 className="size-2.5 animate-spin" />}
                            {sc.label}
                          </span>
                          {!activity && isAiFailedDefault(cl) && (
                            <span className={pillClass({ color: "red", shape: "sm", className: "leading-none" })}>
                              AI failed
                            </span>
                          )}
                        </span>
                      </div>
                      {canGenerate && !activity && isAiFailedDefault(cl) && cl.email_drafts && status !== "sent" && (
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          title="Try AI again for this lead"
                          aria-label="Try AI again for this lead"
                          disabled={retryingId === cl.id}
                          className="size-6 shrink-0 text-destructive hover:text-destructive [&_svg]:size-3"
                          onClick={(e) => { e.stopPropagation(); void handleRetryOne(cl.email_drafts!.id, cl.id); }}
                        >
                          {retryingId === cl.id ? <Loader2 className="animate-spin" /> : <RotateCcw />}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: unified thread view */}
          <div className="flex-1 overflow-y-auto bg-background">
            {!selected ? (
              <EmptyState
                boxed={false}
                icon={Send}
                className="h-full"
                message="Select a lead to view their outbox"
              />
            ) : (
              <div className="w-full max-w-[1400px] mx-auto p-6 space-y-4">
                {/* Lead + org cards — half width each; click opens Lead / Org drawers */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex w-full items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:bg-hover" onMouseEnter={() => prefetchLead(selected.lead_id)}>
                    <button
                      type="button"
                      onClick={() => setDrawerLead(campaignLeadToDrawerLead(selected))}
                      className="shrink-0 rounded-full"
                      title="Open lead details"
                      aria-label="Open lead details"
                    >
                      <Avatar name={[selected.leads?.first_name, selected.leads?.last_name].filter(Boolean).join(" ") || "?"} size="sm" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setDrawerLead(campaignLeadToDrawerLead(selected))}
                        className="block w-full min-w-0 text-left rounded-sm"
                        title="Open lead details"
                      >
                        <p className="text-xs text-muted-foreground">Lead</p>
                        <p className="text-sm font-semibold text-foreground truncate">
                          {[selected.leads?.first_name, selected.leads?.last_name].filter(Boolean).join(" ") || "Unknown"}
                        </p>
                      </button>
                      {selected.leads?.email ? (
                        <a
                          href={`mailto:${selected.leads.email}`}
                          className="text-xs text-primary hover:underline truncate block max-w-full"
                          title={`Email ${selected.leads.email}`}
                        >
                          {selected.leads.email}
                        </a>
                      ) : (
                        <p className="text-xs text-muted-foreground truncate">No email</p>
                      )}
                      {selected.leads?.title && (
                        <p className="text-xs text-muted-foreground truncate">{selected.leads.title}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setDrawerLead(campaignLeadToDrawerLead(selected))}
                      className="flex shrink-0 flex-col items-end gap-1 rounded-sm"
                      title="Open lead details"
                    >
                      {(selected.email_drafts || getDraftActivity(selected)) && (
                        <DraftStatusBadge
                          label={getDisplayStatus(selected)}
                          color={getStatusColor(selected)}
                        />
                      )}
                      {selectedThread && (() => {
                        const temp = selectedThread.latest_temperature ?? "neutral";
                        const badge = TEMP_BADGE[temp] ?? TEMP_BADGE.neutral;
                        return (
                          <span className={pillClass({ color: "neutral", shape: "sm", className: cn("leading-none", badge.cls) })}>
                            {badge.icon}{badge.label}
                          </span>
                        );
                      })()}
                    </button>
                    {selected.leads?.replaces_lead_id && (
                      <span
                        title={replacesTooltip(selected)}
                        className={pillClass({ color: "neutral", shape: "sm", className: "leading-none shrink-0" })}
                      >
                        <UserPlus className="size-3" />
                        Replacement
                      </span>
                    )}
                    {/* Sits outside the card's open-lead button so the click
                        opens the replace dialog, not the lead drawer. */}
                    {deliveryBucket(selected) === "bounced" && (
                      selected.replaced_by_lead_id ? (
                        <button
                          type="button"
                          onClick={() => {
                            const r = replacementFor(selected);
                            if (r) handleOpenInOutbox(r.id);
                          }}
                          title={`${replacedTooltip(selected)} — open them`}
                          className={pillClass({ color: "green", shape: "sm", className: "leading-none shrink-0 transition-colors hover:opacity-80" })}
                        >
                          <Check className="size-3" />
                          Replaced
                        </button>
                      ) : canWrite && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="shrink-0 gap-1.5"
                          onClick={() => openReplace(selected)}
                          title="Add another contact at this company"
                        >
                          <UserPlus className="size-3.5" />
                          Replace
                        </Button>
                      )
                    )}
                  </div>

                  {selected.leads?.org_id ? (
                    (() => {
                      const org = selected.leads!;
                      const websiteRaw = (org.company_website || org.company_domain || "").trim();
                      const websiteHref = websiteRaw
                        ? (/^https?:\/\//i.test(websiteRaw) ? websiteRaw : `https://${websiteRaw}`)
                        : null;
                      const websiteLabel = websiteRaw.replace(/^https?:\/\//i, "").replace(/\/$/, "") || null;
                      const location = [org.company_city, org.company_country].filter(Boolean).join(", ");
                      return (
                        <div className="flex w-full items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:bg-hover" onMouseEnter={() => prefetchOrg(org.org_id!)}>
                          <button
                            type="button"
                            onClick={() => setDrawerOrgId(org.org_id!)}
                            className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-field text-muted-foreground"
                            title="Open organization details"
                            aria-label="Open organization details"
                          >
                            <Building2 className="size-4" />
                          </button>
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => setDrawerOrgId(org.org_id!)}
                              className="block w-full min-w-0 text-left rounded-sm"
                              title="Open organization details"
                            >
                              <p className="text-xs text-muted-foreground">Organization</p>
                              <p className="text-sm font-semibold text-foreground truncate">
                                {org.company_name || "Untitled organization"}
                              </p>
                            </button>
                            {websiteHref && websiteLabel && (
                              <a
                                href={websiteHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-primary hover:underline truncate block max-w-full"
                                title={websiteHref}
                              >
                                {websiteLabel}
                              </a>
                            )}
                            {location ? (
                              <p className="flex items-center gap-1 text-[11px] text-muted-foreground truncate">
                                <MapPin className="size-3 shrink-0" aria-hidden />
                                <span className="truncate">{location}</span>
                              </p>
                            ) : !websiteHref ? (
                              <p className="text-xs text-muted-foreground truncate">No website</p>
                            ) : null}
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="flex w-full items-center gap-3 rounded-lg border border-dashed border-border bg-card px-4 py-3 text-left">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-field text-muted-foreground" aria-hidden>
                        <Building2 className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-muted-foreground">Organization</p>
                        <p className="text-sm text-muted-foreground italic">
                          {selected.leads?.company_name || "No organization linked"}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {isDefaultEmail(selected) && selected.email_drafts?.fallback_reason && selected.email_drafts.status !== "sent" && (
                  isAiFailedDefault(selected) ? (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 space-y-2 dark:border-red-500/30 dark:bg-red-500/10">
                      <p className="text-[13px] font-semibold text-red-800 dark:text-red-300">AI couldn&apos;t write this one, so the default email is used</p>
                      <p className="text-xs text-foreground">{aiFailedReason(selected)} Nothing has been sent. Check the email below, or ask the AI again.</p>
                      <div className="flex flex-wrap gap-2">
                        {canGenerate && (
                          <Button
                            size="sm"
                            className="gap-1.5"
                            disabled={retryingId === selected.id}
                            onClick={() => void handleRetryOne(selected.email_drafts!.id, selected.id)}
                          >
                            {retryingId === selected.id ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
                            Try AI again
                          </Button>
                        )}
                        {canWrite && isRemovableLead(selected) && (
                          <Button size="sm" variant="outline" className="gap-1.5 text-destructive hover:text-destructive" onClick={() => setRemoveIds([selected.id])}>
                            <UserMinus className="size-3.5" />
                            Remove from campaign
                          </Button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                      <p className="text-[13px] font-semibold text-amber-800 dark:text-amber-300">Default email</p>
                      <p className="text-xs text-foreground">{aiFailedReason(selected)} Check it before certifying.</p>
                    </div>
                  )
                )}

                {/* A replacement carries its origin wherever it is opened —
                    otherwise a contact nobody imported just appears in a
                    running campaign with no explanation. */}
                {selectedOriginal && (
                  <div className="max-w-2xl mx-auto w-full flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-secondary px-3 py-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Replacement for
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenInOutbox(selectedOriginal.id)}
                      className="font-semibold text-primary underline-offset-2 hover:underline"
                    >
                      {[selectedOriginal.leads?.first_name, selectedOriginal.leads?.last_name].filter(Boolean).join(" ") || "the bounced contact"}
                    </button>
                    {selectedOriginal.leads?.email && (
                      <span className="line-through opacity-70">{selectedOriginal.leads.email}</span>
                    )}
                    <span>
                      bounced{selectedOriginal.bounced_at ? ` ${format(new Date(selectedOriginal.bounced_at), "d MMM")}` : ""}
                    </span>
                  </div>
                )}

                {/* The handoff: what a replaced bounce shows instead of a dead
                    thread. What happened, who covers it now, who decided that. */}
                {isReplacedBounce && !bouncedThreadOpen && (
                  <div className="max-w-2xl mx-auto w-full rounded-lg border border-border bg-card p-6 flex flex-col items-center gap-4 text-center">
                    <span className={pillClass({ color: "red", shape: "sm", className: "leading-none" })}>
                      Bounced{selected.bounced_at ? ` ${format(new Date(selected.bounced_at), "d MMM yyyy")}` : ""}
                    </span>
                    <div className="space-y-1.5">
                      <p className="text-sm font-semibold text-foreground">This mailbox rejected our email.</p>
                      <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                        The message was never read, so there is nothing here to review or send.
                        {" "}Outreach to {selected.leads?.company_name || "this company"} continues with the contact below.
                      </p>
                    </div>

                    {selectedReplacement ? (
                      <button
                        type="button"
                        onClick={() => handleOpenInOutbox(selectedReplacement.id)}
                        className="w-full max-w-sm flex items-center gap-3 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2.5 text-left transition-colors hover:border-primary hover:bg-primary/10"
                      >
                        <Avatar
                          name={[selectedReplacement.leads?.first_name, selectedReplacement.leads?.last_name].filter(Boolean).join(" ") || "?"}
                          size="sm"
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-foreground truncate">
                            {[selectedReplacement.leads?.first_name, selectedReplacement.leads?.last_name].filter(Boolean).join(" ") || "Replacement contact"}
                          </span>
                          <span className="block text-xs text-muted-foreground truncate">
                            {selectedReplacement.leads?.email}
                          </span>
                        </span>
                        <ArrowRight className="ml-auto size-4 shrink-0 text-primary" />
                      </button>
                    ) : (
                      // The replacement exists but isn't on this screen — a
                      // co-worker owns it, so an employee can't see it.
                      <p className="text-xs text-muted-foreground">A replacement contact was added at this company.</p>
                    )}
                    {selectedReplacement && (
                      <p className="text-[11px] text-muted-foreground">Opens their email, ready to certify</p>
                    )}

                    <div className="w-full border-t border-border pt-3 text-[11px] text-muted-foreground">
                      {selected.replaced_by_user_name && (
                        <>
                          Added by {selected.replaced_by_user_name}
                          {selected.replaced_at ? ` on ${format(new Date(selected.replaced_at), "d MMM")}` : ""}
                          {" · "}
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setBouncedThreadOpen(true)}
                        className="underline underline-offset-2 hover:text-foreground"
                      >
                        View the email that bounced
                      </button>
                    </div>
                  </div>
                )}

                {isReplacedBounce && bouncedThreadOpen && (
                  <div className="max-w-2xl mx-auto w-full flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary px-3 py-2">
                    <p className="text-xs text-muted-foreground">
                      This email bounced and was never read — kept only as a record.
                    </p>
                    <Button size="sm" variant="ghost" className="shrink-0 text-xs" onClick={() => setBouncedThreadOpen(false)}>
                      Hide
                    </Button>
                  </div>
                )}

                {/* Initial email — editor while pending, bubble once sent */}
                {(!isReplacedBounce || bouncedThreadOpen) && (<>
                {selected.email_drafts?.status === "generating" || regenerating || getDraftActivity(selected) ? (
                  <div className="max-w-2xl mx-auto rounded-lg border border-border bg-card p-6 space-y-4 animate-pulse">
                    <div className="flex items-center gap-2 mb-2">
                      <Loader2 className="size-4 text-muted-foreground animate-spin" />
                      <p className="text-xs text-muted-foreground">
                        {getDraftActivity(selected) === "regenerating" || regenerating
                          ? "Regenerating personalised email…"
                          : "Generating personalised email…"}
                      </p>
                    </div>
                    <div className="h-4 w-48 bg-secondary rounded" />
                    <div className="space-y-2">
                      <div className="h-3 w-full bg-secondary rounded" />
                      <div className="h-3 w-full bg-secondary rounded" />
                      <div className="h-3 w-3/4 bg-secondary rounded" />
                    </div>
                    <div className="space-y-2 pt-2">
                      <div className="h-3 w-full bg-secondary rounded" />
                      <div className="h-3 w-5/6 bg-secondary rounded" />
                      <div className="h-3 w-2/3 bg-secondary rounded" />
                    </div>
                  </div>
                ) : selected.email_drafts && selected.email_drafts.status !== "sent" ? (
                  <div className="max-w-2xl mx-auto rounded-lg border border-border bg-card p-5 space-y-4">
                    <div className="space-y-1.5">
                      <Label>Subject</Label>
                      <Input
                        value={editSubject}
                        onChange={(e) => setEditSubject(e.target.value)}
                        disabled={isPreviewingHistory || selectedBodyPending || selected.email_drafts.status === "approved"}
                        className="font-medium"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Body</Label>
                      <RichTextEditor
                        value={editBody}
                        onChange={setEditBody}
                        disabled={isPreviewingHistory || selectedBodyPending || selected.email_drafts.status === "approved"}
                        templateVars={LEAD_TEMPLATE_VARS}
                        minHeight={360}
                      />
                    </div>

                    {/* Attachment (delivered as a hosted download link — Instantly cannot send real attachments) */}
                    <div className="flex items-center gap-2 flex-wrap">
                      {/* eslint-disable-next-line no-restricted-syntax -- hidden file picker, never rendered; the visible control is the Button beside it */}
                      <input
                        ref={attachInputRef}
                        type="file"
                        className="hidden"
                        multiple
                        accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
                        onChange={(e) => void handleLeadAttachmentUpload(e.target.files)}
                      />
                      {selected.attachment?.files.length ? (
                        selected.attachment.files.map((f) => (
                          <span key={f.path} className="inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded-md border border-border bg-secondary text-foreground max-w-full">
                            <Paperclip className="size-3 shrink-0" />
                            <span className="truncate">{f.name}</span>
                            <span className="text-muted-foreground">
                              ({selected.attachment!.source === "lead" ? "this lead" : "campaign"} · sent as link)
                            </span>
                            {canWrite && selected.attachment!.source === "lead" && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={attaching}
                                onClick={() => void handleLeadAttachmentRemove(f.path)}
                                className="size-5 text-muted-foreground hover:text-destructive"
                                title={`Remove ${f.name} for this lead`}
                              >
                                <X className="size-3" />
                              </Button>
                            )}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
                          <Paperclip className="size-3" /> No attachment. The email will not mention a brochure
                        </span>
                      )}
                      {canWrite && !(selected.attachment?.source === "lead" && selected.attachment.files.length >= ATTACHMENT_MAX_FILES) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={attaching}
                          onClick={() => attachInputRef.current?.click()}
                          className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground [&_svg]:size-3"
                          title={selected.attachment?.source === "campaign" ? "This lead's own files replace the campaign's files" : undefined}
                        >
                          {attaching ? <Loader2 className="size-3 animate-spin" /> : <Paperclip className="size-3" />}
                          {selected.attachment?.source === "lead" ? "Add more for this lead" : selected.attachment?.source === "campaign" ? "Use other files for this lead" : "Add for this lead"}
                        </Button>
                      )}
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {selected.email_drafts.status === "draft" && !isPreviewingHistory && (
                        <>
                          {canWrite && <Button variant="outline" className="gap-1.5" disabled={saving} onClick={handleSaveEdit}>
                            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                            Save edits
                          </Button>}
                          {canSend && <Button className="gap-1.5" disabled={certifying || regenJobActive} title={regenJobActive ? "A regeneration is running — certifying is paused until it finishes" : undefined} onClick={() => (hasUnsavedEdits ? setCertifyPrompt({ bulk: false }) : void handleCertifyOne(selected.email_drafts!.id))}>
                            {certifying ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                            Certify
                          </Button>}
                        </>
                      )}
                      {canGenerate && isPromptStaleForSelected && !isPreviewingHistory && (
                        <Button
                          variant="outline"
                          className="gap-1.5 text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300"
                          disabled={regenerating}
                          onClick={handleRegenerateWithNewPrompt}
                          title="The system prompt was updated after this draft was generated"
                        >
                          {regenerating ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                          Regenerate using new system prompt
                        </Button>
                      )}
                      {selected.email_drafts.status === "approved" && !isPreviewingHistory && (
                        <>
                          <p className="text-[13px] text-green-700 dark:text-green-400 flex items-center gap-1.5 mr-1">
                            <CheckCircle2 className="size-4" /> Certified. Ready to send.
                          </p>
                          {canSend && (
                            <Button variant="outline" className="gap-1.5 text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300" disabled={certifying} onClick={handleReopen}>
                              <RotateCcw className="size-3.5" /> Undo certify
                            </Button>
                          )}
                        </>
                      )}
                      {/* Available for any lead not yet sent — draft, approved (certified), failed, or rejected —
                          so a fresh draft can be regenerated against the current prompt without an extra
                          reopen step, matching what the regenerate API already allows. */}
                      {canGenerate && ["draft", "approved", "failed", "rejected"].includes(selected.email_drafts.status) && !isPreviewingHistory && (
                        <Button
                          variant="outline"
                          className={cn("gap-1.5", regenOpen && "bg-accent hover:bg-accent")}
                          onClick={() => setRegenOpen((o) => !o)}
                        >
                          <RotateCcw className="size-3.5" /> Regenerate
                          <ChevronDown className={cn("size-3.5 transition-transform", regenOpen && "rotate-180")} />
                        </Button>
                      )}
                      {(selected.has_versions || versions.length > 1) && (
                        <Button
                          variant="outline"
                          className={cn("gap-1.5", historyOpen && "bg-accent hover:bg-accent")}
                          disabled={historyLoading}
                          onClick={() => void toggleHistory()}
                        >
                          {historyLoading ? <Loader2 className="size-3.5 animate-spin" /> : <History className="size-3.5" />}
                          Version history
                          <ChevronDown className={cn("size-3.5 transition-transform", historyOpen && "rotate-180")} />
                        </Button>
                      )}
                    </div>

                    {/* Version history */}
                    {historyOpen && versions.length > 1 && (
                      <div ref={historyPanelRef} className="space-y-2 rounded-lg border border-border bg-secondary p-3">
                        <div className="flex flex-wrap gap-2">
                          {versions.map((v) => (
                            <Button
                              key={v.id}
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => loadVersionPreview(v)}
                              className={cn(
                                "text-xs tabular-nums",
                                (previewVersionId === v.id || (!previewVersionId && v.id === selected.email_drafts?.id))
                                  ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/10"
                                  : "text-muted-foreground",
                              )}
                            >
                              v{v.version} · {format(new Date(v.created_at), versionsSpanOneDay ? "HH:mm" : "MMM d, HH:mm")}
                            </Button>
                          ))}
                        </div>
                        {isPreviewingHistory && (
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-xs text-amber-700 dark:text-amber-400">Viewing historical version (read-only)</p>
                            {canWrite && (
                              <Button size="sm" variant="outline" disabled={restoring} onClick={() => handleRestoreVersion(previewVersionId!)}>
                                {restoring ? <Loader2 className="size-3 animate-spin" /> : "Restore this version"}
                              </Button>
                            )}
                            <Button size="sm" variant="ghost" onClick={() => {
                              setPreviewVersionId(null);
                              setEditSubject(selected.email_drafts?.subject ?? "");
                              setEditBody(selected.email_drafts?.body ?? "");
                            }}>
                              Back to current
                            </Button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Regenerate panel */}
                    {regenOpen && (
                      <div ref={regenPanelRef} className="rounded-lg border border-border bg-secondary p-3 space-y-2">
                        {/* A multi-line instruction is normal here — people paste a block of
                            bullets and say "remove this". An <input> cannot hold newlines: the
                            browser strips them on paste and joins them onto one line, and Enter
                            submitted instead of breaking the line. Ctrl/Cmd+Enter still sends. */}
                        <Textarea
                          ref={regenTextareaRef}
                          value={regenQuery}
                          onChange={(e) => setRegenQuery(e.target.value)}
                          rows={4}
                          className="resize-y"
                          placeholder='Describe the change — multiple lines are fine, e.g. paste a block and say "remove this"'
                          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleRegenerate(); }}
                        />
                        <Button size="sm" onClick={handleRegenerate} disabled={regenerating || !regenQuery.trim()} className="gap-1.5">
                          {regenerating ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />} Regenerate
                        </Button>
                        {!regenQuery.trim() && (
                          <p className="text-[11px] text-muted-foreground">
                            Describe what to change — regenerating without an instruction would rewrite the email from scratch.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ) : !selected.detail ? (
                  // The list carries no email bodies; this lead's thread is on its way.
                  <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                    <Skeleton className="h-3 w-40" />
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-3/4" />
                  </div>
                ) : outboxMessageItems.length > 0 ? (
                  <div className="rounded-lg border border-border bg-card overflow-hidden">
                    <AddParticipantLeadDialog
                      open={!!outboxAddLeadFor}
                      email={outboxAddLeadFor}
                      organizationName={selectedThread?.lead_organization_name ?? null}
                      ownerName={selectedThread?.lead_owner_name ?? null}
                      saving={outboxSavingLead}
                      onCancel={() => setOutboxAddLeadFor(null)}
                      onConfirm={(f, l) => void handleOutboxConfirmAddLead(f, l)}
                    />
                    {outboxMessageItems.map((item) => (
                      <OutboxMessageRow
                        key={item.id}
                        senderName={item.sender}
                        toLabel={item.to}
                        ccLabel={item.cc}
                        fromThirdParty={item.fromThirdParty}
                        isUnanswered={item.isUnanswered}
                        isReplyTarget={outboxReplyOpen && !!item.replyTargetId && item.replyTargetId === outboxActiveTargetId}
                        inReplyToLabel={item.inReplyToLabel}
                        replyTargetName={item.replyTargetName}
                        stepLabel={item.stepLabel}
                        addingLead={outboxSavingLead && outboxAddLeadFor === item.promotableEmail}
                        onAddAsLead={item.promotableEmail && can("imports:manual")
                          ? () => setOutboxAddLeadFor(item.promotableEmail)
                          : null}
                        onReplyTo={item.replyTargetId && can("unibox:reply")
                          ? () => {
                              setOutboxReplyTargetId(item.replyTargetId);
                              setOutboxReplyAll(false);
                              setOutboxReplyOpen(true);
                            }
                          : null}
                        onReplyAll={item.replyTargetId && can("unibox:reply")
                          ? () => {
                              setOutboxReplyTargetId(item.replyTargetId);
                              setOutboxReplyAll(true);
                              setOutboxReplyOpen(true);
                            }
                          : null}
                        timestamp={item.timestamp}
                        bodyHtml={item.bodyHtml}
                        bodyText={item.bodyText}
                        expanded={(item.id === outboxLastItemId) !== outboxExpandOverrides.has(item.id)}
                        onToggle={() => setOutboxExpandOverrides((prev) => {
                          const next = new Set(prev);
                          if (next.has(item.id)) next.delete(item.id); else next.add(item.id);
                          return next;
                        })}
                      />
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    message={!isRemovableLead(selected) || selected.email_drafts
                      ? "No draft available for this lead."
                      : draftingPaused
                        ? "Waiting for AI credits. This email is written automatically once credits are topped up, or use the default email from the bar above."
                        : isGenerating
                          ? "The AI is writing this email. It appears here in a moment."
                          : "No draft available for this lead."}
                    className="max-w-2xl mx-auto"
                  />
                )}
                </>)}

                {/* Reply to the latest inbound message. Opens a plain composer;
                    the AI only writes a draft when "AI draft" is pressed.
                    Works even with no selectedThread at all (a never-replied
                    lead: getCampaignReplyThreads deliberately skips those, see
                    its own comment) as long as we at least have a thread id to
                    reply into, from this lead's own sequence sends. */}
                {/* Replying sends email: unibox:reply. */}
                {can("unibox:reply") && selected.detail && (selectedThread || outboxFallbackThreadId) && (() => {
                  const outboxThreadId = selectedThread?.thread_key ?? outboxFallbackThreadId!;
                  // No inbound message at all (a pure cold-outreach thread) is
                  // fine — there is simply no AI reply draft to prefill, and the
                  // composer falls straight to a manual reply against our own
                  // sent message (see outboxActiveTarget/replyTargetFor).
                  const lastMsg = selectedThread?.messages[selectedThread.messages.length - 1] ?? null;
                  const latestDraft = lastMsg?.reply_drafts[lastMsg.reply_drafts.length - 1] ?? null;
                  const hasDraftReady = !!latestDraft && latestDraft.status !== "generating" && latestDraft.status !== "sent" && latestDraft.status !== "rejected";
                  const isGenerating = latestDraft?.status === "generating" || outboxNewReplyLoading;
                  // AI drafting is only wired to a real reply-thread row — a
                  // never-replied lead still gets the plain manual composer.
                  const campaignLeadId = selectedThread?.campaign_lead_id ?? null;

                  // Same participant model as the Unibox: reply-all by default,
                  // recipients shown literally, and the target chosen per
                  // message. Without this the composer answers whoever spoke
                  // last and silently drops everyone else, the lead included.
                  const outboxParticipants = threadParticipants(outboxParticipantMessages, {
                    ourEmails: outboxOurEmails,
                    leadEmail: outboxLeadAddress,
                  });
                  // Reply all puts every participant in To (Instantly's
                  // additional_recipients); plain Reply addresses only the
                  // sender of the message being answered.
                  const outboxTo = replyRecipients(outboxActiveTarget, outboxParticipants, outboxLeadAddress);
                  const outboxRecipientsCtx: ReplyRecipientContext = {
                    to: outboxReplyAll ? [...outboxTo.to, ...outboxTo.cc] : outboxTo.to,
                    lockedTo: outboxTo.to[0] ?? null,
                    participants: outboxParticipants.map((p) => p.email),
                    leadEmail: outboxLeadAddress,
                    leadName: outboxReplyName,
                    replyToUuid: outboxActiveTargetId,
                  };

                  function handleReplyClick() {
                    if (outboxReplyOpen) {
                      setOutboxReplyOpen(false);
                      return;
                    }
                    setOutboxReplyOpen(true);
                    // Prefill saved drafts; only start blank for a new reply after send, or empty drafts
                    const hasContent = !!(
                      latestDraft?.subject?.trim() ||
                      (latestDraft?.body ?? "").replace(/<[^>]+>/g, "").replace(/&nbsp;/gi, " ").trim()
                    );
                    setOutboxReplyStartBlank(
                      !latestDraft || latestDraft.status === "sent" || latestDraft.status === "rejected" || !hasContent,
                    );
                  }

                  function handleAiDraftClick() {
                    if (!campaignLeadId) return;
                    setOutboxReplyOpen(true);
                    setOutboxReplyStartBlank(false);
                    void handleGenerateOutboxReply(campaignLeadId);
                  }

                  return (
                    <div className="pt-2 w-full">
                      <Button
                        size="sm"
                        onClick={handleReplyClick}
                        className="gap-1.5"
                      >
                        <Reply className="size-3.5" />
                        Reply
                        <ChevronDown className={cn("size-3.5 transition-transform", outboxReplyOpen && "rotate-180")} />
                      </Button>

                      {outboxReplyOpen && (
                        <div className="mt-3">
                          {isGenerating && !hasDraftReady ? (
                            <div className="flex items-center gap-2.5 text-sm text-muted-foreground py-4 justify-center w-full">
                              <Loader2 className="size-4 animate-spin" /> Writing reply draft…
                            </div>
                          ) : hasDraftReady ? (
                            <ReplyDraftBox
                              key={latestDraft!.id}
                              draft={latestDraft!}
                              token={appSession?.access_token ?? ""}
                              onChanged={() => void loadReplies()}
                              startBlank={outboxReplyStartBlank && !replyDraftHasContent(latestDraft)}
                              onNewAiDraft={campaignLeadId ? handleAiDraftClick : undefined}
                              newAiDraftPending={isGenerating}
                              recipients={outboxRecipientsCtx}
                            />
                          ) : (
                            <ManualReplyBox
                              threadId={outboxThreadId}
                              token={appSession?.access_token ?? ""}
                              replyToSubject={selectedThread?.original_email?.subject ?? null}
                              onSent={() => { setOutboxReplyOpen(false); void loadReplies(); }}
                              onCancel={() => setOutboxReplyOpen(false)}
                              onNewAiDraft={campaignLeadId ? handleAiDraftClick : undefined}
                              newAiDraftPending={isGenerating}
                              recipients={outboxRecipientsCtx}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Sequences ─────────────────────────────────────────────────────── */}
      {viewTab === "sequences" && (
        <div className="flex flex-col flex-1 min-h-0">
          {/* Campaign vs Lead sits right under the main tab bar, above
              everything else in this tab — so it reads as switching the whole
              screen, not as a control buried inside one pane's content. */}
          <div className="shrink-0 border-b border-border px-6 py-1.5 min-h-11 flex items-center justify-start">
            <SegmentedTabs
              size="md"
              value={seqPane}
              onValueChange={(v) => setSeqPane(v as "lead" | "template")}
              options={[
                { value: "template", label: "Campaign" },
                { value: "lead", label: "Lead" },
              ]}
            />
          </div>
          <div className="flex flex-1 min-h-0">
          {/* Left: the leads, laid out exactly like Outbox. Campaign pane has
              nothing to do with any one lead, so the list is not just muted
              there — it is not rendered at all, and the right pane takes the
              full width instead. */}
          {seqPane === "lead" && (
          <div className="w-[280px] h-full shrink-0 border-r border-border flex flex-col bg-card">
            <div className="border-b border-border shrink-0">
              <div className="px-3 pt-2 pb-2 space-y-2">
                <SearchInput
                  value={seqLeadSearch}
                  onChange={setSeqLeadSearch}
                  placeholder="Search name or company"
                  size="sm"
                />
                <Select value={seqLeadFilter} onValueChange={(v) => { setSeqLeadFilter(v as typeof seqLeadFilter); setSeqLeadId(null); }}>
                  <SelectTrigger className="h-8 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-[11px]">All leads ({seqCounts.all})</SelectItem>
                    <SelectItem value="active" className="text-[11px]">Still in sequence ({seqCounts.active})</SelectItem>
                    <SelectItem value="replied" className="text-[11px]">Replied ({seqCounts.replied})</SelectItem>
                    <SelectItem value="bounced" className="text-[11px]">Bounced ({seqCounts.bounced})</SelectItem>
                    {seqCounts.template > 0 && (
                      <SelectItem value="template" className="text-[11px]">Got a template ({seqCounts.template})</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>

              {/* How this step was written. The client bought a personalised
                  email per company; without this number a template is
                  indistinguishable from the real thing. */}
              {(seqQuality.ai > 0 || seqQuality.template > 0 || seqQuality.manual > 0) && (
                <div className="px-3 pb-2 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs flex-wrap">
                    <span className="tabular-nums font-semibold">{seqQuality.ai}</span>
                    <span className="text-muted-foreground">personalised</span>
                    {seqQuality.template > 0 && (
                      <>
                        <span className="text-muted-foreground">·</span>
                        <span className="tabular-nums font-semibold text-amber-700 dark:text-amber-400">{seqQuality.template}</span>
                        <span className="text-muted-foreground">template</span>
                      </>
                    )}
                    {seqQuality.manual > 0 && (
                      <>
                        <span className="text-muted-foreground">·</span>
                        <span className="tabular-nums font-semibold text-primary">{seqQuality.manual}</span>
                        <span className="text-muted-foreground">customized</span>
                      </>
                    )}
                  </div>
                  {seqQuality.reasons.map(([why, n]) => (
                    <p key={why} className="text-[11px] leading-snug text-muted-foreground">
                      <span className="tabular-nums">{n}</span> · {why}
                    </p>
                  ))}
                </div>
              )}
              {seqCounts.finished > 0 && (
                <div className="px-3 pb-2">
                  <p className="text-[11px] text-muted-foreground">
                    <span className="tabular-nums">{seqCounts.finished}</span> out of sequence
                    {seqCounts.replied > 0 ? ` · ${seqCounts.replied} replied` : ""}
                    {seqCounts.bounced > 0 ? ` · ${seqCounts.bounced} bounced` : ""}
                  </p>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto">
              {seqLeadRows.length === 0 ? (
                <p className="p-6 text-sm text-muted-foreground text-center">
                  No leads match this filter.
                </p>
              ) : seqLeadRows.map(({ cl, finished, sentCount, totalSteps, anyTemplateSent }) => {
                const lead = cl.leads;
                const name = [lead?.first_name, lead?.last_name].filter(Boolean).join(" ") || "Unknown";
                const isActive = seqActiveLeadRow?.cl.id === cl.id;
                return (
                  <button
                    key={cl.id}
                    type="button"
                    onClick={() => setSeqLeadId(cl.id)}
                    onMouseEnter={() => prefetchLead(cl.lead_id)}
                    className={cn(
                      "block w-full border-b border-border px-3 py-2 text-left transition-colors",
                      isActive ? "bg-primary/5" : "hover:bg-hover",
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <Avatar name={name} size="sm" />
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-medium truncate text-foreground">{name}</p>
                        <p className="text-xs text-muted-foreground truncate">{lead?.company_name ?? ""}</p>
                        <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                          {finished ? (
                            <span className={pillClass({ color: "neutral", shape: "sm", className: "leading-none capitalize" })}>
                              {finished}
                            </span>
                          ) : (
                            <>
                              <span className="text-[11px] tabular-nums text-muted-foreground">
                                {sentCount} of {totalSteps} sent
                              </span>
                              {/* A template actually REACHED this person. Worth a
                                  mark at lead level because it is the one thing
                                  here the client would want to chase; which step
                                  it was is on the card. */}
                              {anyTemplateSent && (
                                <span
                                  title="A template was sent to this lead"
                                  className="inline-block size-1.5 rounded-full bg-amber-500"
                                />
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
          )}

          {/* Right: everything this ONE lead is getting, step by step — full
              width in the Campaign pane, since there is no lead list beside it. */}
          <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden p-6">
            <div className={cn("mx-auto space-y-4", seqPane === "template" ? "max-w-5xl" : "max-w-2xl")}>
              {/* Campaign pane shows nothing lead-specific at all — no name,
                  no title, no company — since everything below it is shared
                  by every lead in the campaign, not the one selected on the
                  left. The Lead pane's identity lives on the Lead card just
                  underneath instead. */}
              {seqPane === "lead" && (
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold truncate">
                    {seqActiveLeadRow
                      ? [seqActiveLeadRow.cl.leads?.first_name, seqActiveLeadRow.cl.leads?.last_name].filter(Boolean).join(" ") || "Lead"
                      : "No lead selected"}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {seqActiveLeadRow?.cl.leads?.title ? `${seqActiveLeadRow.cl.leads.title} · ` : ""}
                    {seqActiveLeadRow?.cl.leads?.company_name ?? ""}
                  </p>
                </div>
              )}

              {seqPane === "lead" ? (
                !seqActiveLeadRow ? (
                  <p className="text-sm text-muted-foreground py-10 text-center">
                    Pick a lead to read every follow-up written for them.
                  </p>
                ) : (
                <>
                {/* Lead + org cards — same clickable pattern as Outbox. */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex w-full items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:bg-hover" onMouseEnter={() => prefetchLead(seqActiveLeadRow.cl.lead_id)}>
                    <button
                      type="button"
                      onClick={() => setDrawerLead(campaignLeadToDrawerLead(seqActiveLeadRow.cl))}
                      className="shrink-0 rounded-full"
                      title="Open lead details"
                      aria-label="Open lead details"
                    >
                      <Avatar name={[seqActiveLeadRow.cl.leads?.first_name, seqActiveLeadRow.cl.leads?.last_name].filter(Boolean).join(" ") || "?"} size="sm" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setDrawerLead(campaignLeadToDrawerLead(seqActiveLeadRow.cl))}
                        className="block w-full min-w-0 text-left rounded-sm"
                        title="Open lead details"
                      >
                        <p className="text-xs text-muted-foreground">Lead</p>
                        <p className="text-sm font-semibold text-foreground truncate">
                          {[seqActiveLeadRow.cl.leads?.first_name, seqActiveLeadRow.cl.leads?.last_name].filter(Boolean).join(" ") || "Unknown"}
                        </p>
                      </button>
                      {seqActiveLeadRow.cl.leads?.email ? (
                        <a
                          href={`mailto:${seqActiveLeadRow.cl.leads.email}`}
                          className="text-xs text-primary hover:underline truncate block max-w-full"
                          title={`Email ${seqActiveLeadRow.cl.leads.email}`}
                        >
                          {seqActiveLeadRow.cl.leads.email}
                        </a>
                      ) : (
                        <p className="text-xs text-muted-foreground truncate">No email</p>
                      )}
                      {seqActiveLeadRow.cl.leads?.title && (
                        <p className="text-xs text-muted-foreground truncate">{seqActiveLeadRow.cl.leads.title}</p>
                      )}
                    </div>
                    {(seqActiveLeadRow.cl.email_drafts || getDraftActivity(seqActiveLeadRow.cl)) && (
                      <button
                        type="button"
                        onClick={() => setDrawerLead(campaignLeadToDrawerLead(seqActiveLeadRow.cl))}
                        className="shrink-0 rounded-sm"
                        title="Open lead details"
                      >
                        <DraftStatusBadge
                          label={getDisplayStatus(seqActiveLeadRow.cl)}
                          color={getStatusColor(seqActiveLeadRow.cl)}
                        />
                      </button>
                    )}
                  </div>

                  {seqActiveLeadRow.cl.leads?.org_id ? (() => {
                    const org = seqActiveLeadRow.cl.leads!;
                    const websiteRaw = (org.company_website || org.company_domain || "").trim();
                    const websiteHref = websiteRaw
                      ? (/^https?:\/\//i.test(websiteRaw) ? websiteRaw : `https://${websiteRaw}`)
                      : null;
                    const websiteLabel = websiteRaw.replace(/^https?:\/\//i, "").replace(/\/$/, "") || null;
                    const location = [org.company_city, org.company_country].filter(Boolean).join(", ");
                    return (
                      <div className="flex w-full items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:bg-hover" onMouseEnter={() => prefetchOrg(org.org_id!)}>
                        <button
                          type="button"
                          onClick={() => setDrawerOrgId(org.org_id!)}
                          className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-field text-muted-foreground"
                          title="Open organization details"
                          aria-label="Open organization details"
                        >
                          <Building2 className="size-4" />
                        </button>
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => setDrawerOrgId(org.org_id!)}
                            className="block w-full min-w-0 text-left rounded-sm"
                            title="Open organization details"
                          >
                            <p className="text-xs text-muted-foreground">Organization</p>
                            <p className="text-sm font-semibold text-foreground truncate">
                              {org.company_name || "Untitled organization"}
                            </p>
                          </button>
                          {websiteHref && websiteLabel ? (
                            <a
                              href={websiteHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-primary hover:underline truncate block max-w-full"
                              title={websiteHref}
                            >
                              {websiteLabel}
                            </a>
                          ) : null}
                          {location && (
                            <p className="flex items-center gap-1 text-[11px] text-muted-foreground truncate">
                              <MapPin className="size-3 shrink-0" aria-hidden />
                              <span className="truncate">{location}</span>
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })() : (
                    <div className="flex w-full items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-muted-foreground">
                      <Building2 className="size-4 shrink-0" />
                      <p className="text-xs">No organization on record</p>
                    </div>
                  )}
                </div>
                {seqActiveLeadRow.finished ? (
                  <div className="rounded-lg border border-border bg-card p-6 text-center space-y-2">
                    <p className="text-sm font-medium capitalize">{seqActiveLeadRow.finished}</p>
                    <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                      {seqActiveLeadRow.finished === "replied"
                        ? "They answered, so Instantly stopped the sequence here. No further follow-up will be sent."
                        : "Their address rejected our email, so the sequence stopped here."}
                    </p>
                  </div>
                ) : seqLeadTimeline.length === 0 ? (
                  <EmptyState message="This campaign has no follow-up steps yet." />
                ) : (
                  // Workflow-style: one numbered node per step on a vertical
                  // connector, so the order and spacing of the sequence reads
                  // at a glance (Attio workflow builder look).
                  <ol className="relative space-y-3 before:absolute before:left-[13px] before:top-4 before:bottom-4 before:w-px before:bg-border">
                    {seqLeadTimeline.map((row) => (
                      <li key={row.step.step_order} className="relative flex gap-3">
                      <span
                        className={cn(
                          "z-[1] mt-3 grid size-7 shrink-0 place-items-center rounded-full border text-xs font-semibold tabular-nums",
                          row.sent ? "border-green-200 bg-green-100 text-green-800 dark:border-green-500/25 dark:bg-green-500/15 dark:text-green-300" : "border-border bg-field text-muted-foreground",
                        )}
                        aria-hidden
                      >
                        {row.sent ? <Check className="size-3.5" /> : sequenceDisplayStep(row.step.step_order)}
                      </span>
                      <div className="min-w-0 flex-1 rounded-lg border border-border bg-card p-4 space-y-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[13px] font-semibold text-foreground">
                            Follow-up {sequenceDisplayStep(row.step.step_order)}
                          </span>
                          {/* The landing day, not the raw delay. Delays stack, so
                              the number typed into the step is not the day it
                              goes out — showing the total is what stops that
                              being misread. */}
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {dayLabel(row.daysFromOpening)}
                          </span>
                          {row.dueAt && (
                            <span className="text-xs tabular-nums text-muted-foreground">
                              {row.sent ? "sent" : "due"} {format(row.dueAt, Number.isInteger(row.daysFromOpening) ? "MMM d" : "MMM d, h:mm a")}
                            </span>
                          )}
                          {row.sent && (
                            <Pill shape="sm" color="green">Sent</Pill>
                          )}
                          {row.written && (
                            row.draft?.source === "manual"
                              ? <Pill shape="sm" color="primary">Customized for this lead</Pill>
                              : row.isTemplate
                              ? <Pill shape="sm" color="amber">Template</Pill>
                              : <Pill shape="sm" color="violet">AI written</Pill>
                          )}
                        </div>

                        {row.isTemplate && row.draft?.fallback_reason && (
                          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                            {row.draft.fallback_reason}
                          </p>
                        )}

                        {row.written ? (
                          seqEditingDraftId === row.draft?.id ? (
                            <RichTextEditor value={seqEditBody} onChange={setSeqEditBody} templateVars={LEAD_TEMPLATE_VARS} attachments />
                          ) : (
                            <div
                              className="text-sm leading-relaxed [&_p]:mb-2"
                              dangerouslySetInnerHTML={{ __html: row.draft?.body ?? "" }}
                            />
                          )
                        ) : (
                          /* Not written yet — so this is the window where an
                             instruction still changes the outcome. Saying WHEN it
                             closes is the whole point; "the day before it is due"
                             is not something anyone can act on. */
                          <p className="text-xs text-muted-foreground">
                            {row.writesAt
                              ? <>Written automatically on <span className="font-medium text-foreground">{format(row.writesAt, "d MMM")}</span>. Anything added to this step&rsquo;s instruction before then will be used.</>
                              : "Written automatically once the opening email has gone out."}
                          </p>
                        )}

                        {!row.sent && row.written && canEditSettings && (
                          <div className="pt-3 border-t border-border flex items-center gap-2 flex-wrap">
                            {seqEditingDraftId === row.draft?.id ? (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={seqEditSaving}
                                  onClick={() => void handleSaveFollowupEdit(seqActiveLeadRow.cl.id, row.step.step_order)}
                                  className="h-7 gap-1.5 px-3 text-xs [&_svg]:size-3"
                                >
                                  {seqEditSaving ? <Loader2 className="animate-spin" /> : <Save />}
                                  Save
                                </Button>
                                <Button
                                  type="button" size="sm" variant="ghost"
                                  onClick={() => setSeqEditingDraftId(null)}
                                  className="h-7 px-3 text-xs"
                                >
                                  Cancel
                                </Button>
                              </>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={row.draft?.body === undefined}
                                onClick={() => { setSeqEditingDraftId(row.draft!.id); setSeqEditBody(row.draft!.body ?? ""); }}
                                className="h-7 gap-1.5 px-3 text-xs [&_svg]:size-3"
                              >
                                <Pencil />
                                Edit
                              </Button>
                            )}
                            {canGenerate && <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={seqLeadRegenerating === seqActiveLeadRow.cl.id}
                              onClick={() => {
                                setSeqRegenOpenFor((cur) => (cur === row.draft!.id ? null : row.draft!.id));
                                setSeqRegenQuery("");
                              }}
                              className={cn(
                                "h-7 gap-1.5 px-3 text-xs [&_svg]:size-3",
                                seqRegenOpenFor === row.draft?.id && "bg-accent hover:bg-accent",
                              )}
                            >
                              {seqLeadRegenerating === seqActiveLeadRow.cl.id
                                ? <Loader2 className="animate-spin" />
                                : <RotateCcw />}
                              Regenerate
                              <ChevronDown className={cn("transition-transform", seqRegenOpenFor === row.draft?.id && "rotate-180")} />
                            </Button>}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void toggleSeqHistory(row.draft!.id)}
                              className={cn(
                                "h-7 gap-1.5 px-3 text-xs [&_svg]:size-3",
                                seqHistoryOpen === row.draft!.id && "bg-accent hover:bg-accent",
                              )}
                            >
                              <History />
                              Version history
                              <ChevronDown className={cn("transition-transform", seqHistoryOpen === row.draft!.id && "rotate-180")} />
                            </Button>
                            <span className="text-[11px] text-muted-foreground">Saved automatically</span>
                          </div>
                        )}

                        {/* Ask before spending the credit. Firing straight away
                            replaced the email with no chance to say what was
                            wrong with it — and a blind reroll is rarely what
                            someone means when they press Regenerate. */}
                        {seqRegenOpenFor === row.draft?.id && (
                          <div className="rounded-lg border border-border bg-secondary p-3 space-y-2">
                            <Textarea
                              value={seqRegenQuery}
                              onChange={(e) => setSeqRegenQuery(e.target.value)}
                              rows={3}
                              className="resize-y"
                              placeholder="What should change? Leave empty to simply write it again."
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                                  void handleRegenerateLeadFollowup(seqActiveLeadRow.cl.id, row.draft!.id, seqRegenQuery);
                                }
                              }}
                            />
                            <div className="flex items-center gap-2">
                              <Button
                                type="button" size="sm"
                                disabled={seqLeadRegenerating === seqActiveLeadRow.cl.id}
                                onClick={() => void handleRegenerateLeadFollowup(seqActiveLeadRow.cl.id, row.draft!.id, seqRegenQuery)}
                                className="h-7 gap-1.5 px-3 text-xs [&_svg]:size-3"
                              >
                                {seqLeadRegenerating === seqActiveLeadRow.cl.id ? <Loader2 className="animate-spin" /> : <RotateCcw />}
                                {seqRegenQuery.trim() ? "Apply this change" : "Write it again"}
                              </Button>
                              <Button type="button" size="sm" variant="ghost"
                                onClick={() => setSeqRegenOpenFor(null)} className="h-7 px-3 text-xs">
                                Cancel
                              </Button>
                            </div>
                          </div>
                        )}

                        {/* Regenerating is cheap enough that people do it a few
                            times and then decide the second attempt was best. */}
                        {seqHistoryOpen === row.draft?.id && (
                          <div className="space-y-2 rounded-lg border border-border bg-secondary p-3">
                            {seqHistoryLoading ? (
                              <p className="text-xs text-muted-foreground flex items-center gap-2">
                                <Loader2 className="size-3 animate-spin" /> Loading versions…
                              </p>
                            ) : seqVersions.length < 2 ? (
                              <p className="text-xs text-muted-foreground">
                                Only one version so far. Regenerate and the earlier text shows up here.
                              </p>
                            ) : (
                              <>
                                <div className="flex flex-wrap gap-2">
                                  {seqVersions.map((v) => {
                                    const isCurrent = v.id === row.draft!.id;
                                    const isShown = seqPreviewVersion ? seqPreviewVersion.id === v.id : isCurrent;
                                    return (
                                      <Button
                                        key={v.id}
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setSeqPreviewVersion(isCurrent ? null : v)}
                                        className={cn(
                                          "text-xs tabular-nums",
                                          isShown
                                            ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/10"
                                            : "text-muted-foreground",
                                        )}
                                      >
                                        v{v.version} · {format(new Date(v.created_at), seqVersionsSpanOneDay ? "HH:mm" : "MMM d, HH:mm")}
                                      </Button>
                                    );
                                  })}
                                </div>
                                {seqPreviewVersion && (
                                  <>
                                    <div
                                      className="rounded-md border border-border bg-field p-3 text-sm leading-relaxed [&_p]:mb-2"
                                      dangerouslySetInnerHTML={{ __html: seqPreviewVersion.body ?? "" }}
                                    />
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <p className="text-xs text-amber-700 dark:text-amber-400">Viewing an older version (read-only)</p>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={seqRestoring}
                                        onClick={() => void handleRestoreSeqVersion(seqPreviewVersion.id)}
                                      >
                                        {seqRestoring ? <Loader2 className="size-3 animate-spin" /> : "Restore this version"}
                                      </Button>
                                      <Button size="sm" variant="ghost" onClick={() => setSeqPreviewVersion(null)}>
                                        Back to current
                                      </Button>
                                    </div>
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        )}
                        {row.sent && (
                          <p className="pt-3 border-t border-border text-[11px] text-muted-foreground">
                            Already sent, so it can no longer be changed.
                          </p>
                        )}
                      </div>
                      </li>
                    ))}
                  </ol>
                )}
                </>
                )
              ) : (
                /* Steps pane: the timing of every step, and adding one. This
                   lived in Options, two tabs from where you are standing when
                   you decide another step is needed. */
                <div className="space-y-3">
                  {/* Said plainly, because the pane sits under a lead's name and
                      everything in it is campaign-wide. Editing here changes the
                      schedule for everyone, not for the person on screen. */}
                  <div className="flex items-center gap-1.5">
                    <p className="text-[15px] font-semibold truncate">Sequence for {campaignName}</p>
                    <InfoTooltip
                      text={`Timing and instructions for all ${campaignLeads.length} leads in this campaign — not just the one you're viewing.`}
                    />
                  </div>

                  {/* One switch for the whole campaign. Off: each follow-up is
                      its step's default text with the name and company filled
                      in, so follow-ups cost no AI credits. Takes effect on
                      follow-ups not yet written; turning it back on lets unsent
                      default-text ones be rewritten by the AI. */}
                  <div className="flex items-start justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
                    <div className="space-y-0.5">
                      <Label htmlFor="seq-followups-ai" className="text-[13px] font-medium">Write follow-ups with AI</Label>
                      <p className="text-xs text-muted-foreground">
                        {seqFollowupsAi
                          ? "Each follow-up is personalised for the lead. Uses AI credits."
                          : "Each follow-up uses its step's text below, with the name and company filled in. No AI credits."}
                      </p>
                    </div>
                    <Switch
                      id="seq-followups-ai"
                      checked={seqFollowupsAi}
                      disabled={!canEditSettings}
                      onCheckedChange={setSeqFollowupsAi}
                    />
                  </div>

                  {seqFollowupsAi && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <Label>Applies to every follow-up</Label>
                      <InfoTooltip text="Extra guidance the AI applies to every future follow-up in this campaign, e.g. 'Mention our new Dubai warehouse.'" />
                    </div>
                    <Textarea
                      value={seqCampaignInstruction}
                      disabled={!canEditSettings}
                      onChange={(e) => setSeqCampaignInstruction(e.target.value)}
                      placeholder="Optional"
                      className="min-h-16"
                    />
                  </div>
                  )}
                  {/* Two columns once there's room — the Campaign pane has no
                      lead list beside it, so a single centered column just
                      left the rest of the drawer empty. */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {seqStepEdits.map((st, idx) => (
                    <div key={idx} className="rounded-lg border border-border bg-card p-3 space-y-3">
                      <div className="flex items-center gap-2">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full border border-border bg-field text-[11px] font-semibold tabular-nums text-muted-foreground" aria-hidden>
                        {idx + 1}
                      </span>
                      <span className="text-[13px] font-medium text-foreground shrink-0">
                        Follow-up {idx + 1}
                      </span>
                      <span className="text-xs text-muted-foreground shrink-0">after</span>
                      <Input
                        type="number"
                        min={1}
                        max={365}
                        value={st.delay}
                        disabled={!canEditSettings}
                        onChange={(e) => {
                          const v = Math.max(1, Math.min(365, Number(e.target.value) || 1));
                          setSeqStepEdits((prev) => prev.map((x, i) => (i === idx ? { ...x, delay: v } : x)));
                        }}
                        className="h-7 w-14 px-1 py-0 text-center tabular-nums"
                      />
                      <span className="text-xs text-muted-foreground">days</span>
                      <span className="ml-auto flex shrink-0 items-center gap-1">
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {dayLabel(seqStepEditDays[idx] ?? 0)}
                        </span>
                        <InfoTooltip text="Waits stack from the previous email — this is the actual day this follow-up goes out, not just its own gap." />
                      </span>
                      {canEditSettings && seqStepEdits.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setConfirmRemoveStepIdx(idx)}
                          title={`Remove follow-up ${idx + 1}`}
                          aria-label={`Remove follow-up ${idx + 1}`}
                          className="size-6 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                        >
                          <X className="size-3.5" />
                        </Button>
                      )}
                      </div>
                      {/* Adds to the campaign-wide box above rather than
                          replacing it: "mention the warehouse" belongs on every
                          follow-up while "ask for a call" belongs only on the
                          last, and that last step usually wants both.
                          
                          Closed once nobody is left to receive it. An
                          instruction only reaches a follow-up that has not been
                          written yet, so on a step every lead has already had,
                          the box is a promise the system cannot keep — and
                          typing into it and pressing Save changes nothing, with
                          nothing on screen to say why. */}
                      {seqFollowupsAi && (() => {
                        const stepOrder = idx + 2;
                        const stillToWrite = seqLive.filter((cl) =>
                          !hasReceivedFollowupStep(cl, stepOrder)
                          && !(cl.all_drafts ?? []).some((d) => d.step_number === stepOrder && hasBody(d)),
                        ).length;
                        const alreadySent = campaignLeads.filter((cl) => hasReceivedFollowupStep(cl, stepOrder)).length;

                        if (stillToWrite === 0) {
                          return (
                            <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                              Already written for everyone{alreadySent > 0 ? ` (${alreadySent} sent)` : ""}
                              <InfoTooltip text="An instruction here would not change any of them. Use Regenerate on the step or on a lead instead." />
                            </p>
                          );
                        }
                        return (
                          <>
                            <Textarea
                              value={st.ai_instruction ?? ""}
                              disabled={!canEditSettings}
                              onChange={(e) => setSeqStepEdits((prev) => prev.map((x, i) => (i === idx ? { ...x, ai_instruction: e.target.value } : x)))}
                              placeholder={`Extra instruction for follow-up ${idx + 1} only (optional)`}
                              className="min-h-12"
                            />
                            <p className="text-[11px] text-muted-foreground">
                              {stillToWrite} unwritten{alreadySent > 0 ? ` · ${alreadySent} sent` : ""}
                            </p>
                          </>
                        );
                      })()}

                      {/* The text sent when this follow-up CANNOT be personalised —
                          the lead has no company data, or the AI failed. Separate
                          from the instruction above, which only guides the AI. */}
                      <div className="space-y-1.5 pt-2 border-t border-border">
                        <div className="flex items-center gap-1.5">
                          <Label>{seqFollowupsAi ? "If it can't be personalised" : `Follow-up ${idx + 1} text`}</Label>
                          <InfoTooltip text={seqFollowupsAi
                            ? "Sent when the lead has no company details, or the AI cannot write. Leave empty to use the company default from Settings."
                            : "Sent to every lead for this step, with {{first_name}} and {{company}} filled in. Leave empty to use the company default from Settings."} />
                        </div>
                        <RichTextEditor
                          value={st.fallback_body ?? ""}
                          attachments
                          disabled={!canEditSettings}
                          onChange={(v) => setSeqStepEdits((prev) => prev.map((x, i) => (i === idx ? { ...x, fallback_body: v } : x)))}
                          templateVars={LEAD_TEMPLATE_VARS}
                          minHeight={90}
                          placeholder="Leave empty for the company default"
                        />
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          {!hasVisibleText(st.fallback_body) && (
                            <p className="text-[11px] text-muted-foreground">Using the company default</p>
                          )}
                          {canEditSettings && canGenerate && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 gap-1.5 text-[11px] ml-auto"
                              disabled={seqFallbackRegenerating !== null}
                              onClick={() => void handleRegenerateFallback(idx, "Make it shorter and more natural.")}
                            >
                              {seqFallbackRegenerating === idx
                                ? <Loader2 className="size-3 animate-spin" />
                                : <RotateCcw className="size-3" />}
                              Rewrite
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                  </div>
                  {canEditSettings && (
                    // mb-16: room to scroll Save steps clear of the floating Ask Kuber AI bubble (bottom-right).
                    <div className="mb-16 flex items-center gap-2.5 flex-wrap">
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {seqStepEdits.length} of {MAX_FOLLOWUP_STEPS} follow-ups{seqStepEdits.length >= MAX_FOLLOWUP_STEPS ? " · maximum reached" : ""}
                      </span>
                      {seqStepEdits.length < MAX_FOLLOWUP_STEPS && (
                        <Button
                          type="button"
                          variant="link"
                          size="sm"
                          onClick={() => setSeqStepEdits((prev) => [
                            ...prev,
                            // Repeat the previous gap rather than adding to it —
                            // adding is what made a 35-day sequence run 104 days.
                            { delay: prev[prev.length - 1]?.delay ?? 7, delay_unit: "days" as const },
                          ])}
                          className="h-auto p-0 text-xs font-medium"
                        >
                          + Add follow-up step
                        </Button>
                      )}
                      {/* Rewrites every LEAD's follow-up for a step — a
                          different thing from editing the timing above it, and
                          the natural next move after changing the instructions. */}
                      {campaignSteps.filter((st) => st.step_order > 1).map((st) => {
                        // Counted from EVERY lead in the campaign, not from the
                        // filtered rail. The button regenerates campaign-wide, so
                        // a count that moved with the dropdown promised one thing
                        // and did another.
                        const n = seqLive.filter((cl) => {
                          const d = (cl.all_drafts ?? []).find((x) => x.step_number === st.step_order);
                          return hasBody(d) && d.source !== "manual" && !hasReceivedFollowupStep(cl, st.step_order);
                        }).length;
                        const customized = seqLive.filter((cl) => {
                          const d = (cl.all_drafts ?? []).find((x) => x.step_number === st.step_order);
                          return hasBody(d) && d.source === "manual" && !hasReceivedFollowupStep(cl, st.step_order);
                        }).length;
                        if (n === 0 || !canGenerate) return null;
                        return (
                          <Button
                            key={st.step_order}
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={bulkRegenOpening}
                            title={`Rewrites this step for the ${n} lead${n === 1 ? "" : "s"} whose follow-up is written but not yet sent. Sent ones are never touched.${customized > 0 ? ` ${customized} customized for that lead ${customized === 1 ? "is" : "are"} left alone.` : ""}`}
                            onClick={() => void openBulkRegenerate(undefined, st.step_order)}
                            className="h-7 gap-1.5 px-3 text-xs text-muted-foreground hover:text-foreground [&_svg]:size-3"
                          >
                            {bulkRegenOpening ? <Loader2 className="animate-spin" /> : <Users />}
                            Rewrite follow-up {sequenceDisplayStep(st.step_order)} for {n} lead{n === 1 ? "" : "s"}
                          </Button>
                        );
                      })}
                      <Button
                        type="button"
                        size="sm"
                        disabled={seqStepSaving}
                        onClick={() => void handleSaveSeqSteps()}
                        className="h-7 gap-1.5 px-3 text-xs [&_svg]:size-3 ml-auto"
                      >
                        {seqStepSaving ? <Loader2 className="animate-spin" /> : <Save />}
                        Save steps
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          </div>
        </div>
      )}

      {/* ── Credits (managers) ────────────────────────────────────────────── */}
      {viewTab === "credits" && can("credits:read") && <CampaignCredits campaignId={campaign.id} />}

      {/* ── Options ───────────────────────────────────────────────────────── */}
      {viewTab === "options" && (
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          <EditCampaignForm
            variant="page"
            campaign={campaign}
            readOnly={!canEditSettings}
            onSaved={() => {
              if (appSession?.access_token) void loadCampaigns(appSession.access_token);
            }}
          />
          <CampaignAttachments campaignId={campaign.id} readOnly={!canEditSettings} />
          {/* Room so the floating Kuber AI button never covers the last row. */}
          <div className="h-16" aria-hidden />
        </div>
      )}

      {/* ── Discussion ────────────────────────────────────────────────────── */}
      {viewTab === "discussion" && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto">
            <div className="w-full max-w-3xl mx-auto px-6 py-6">
              {loadingComments ? (
                <div className="min-h-[320px] animate-pulse space-y-4 pt-4">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className={`flex gap-2.5 ${i % 2 === 0 ? "" : "flex-row-reverse"}`}>
                      <div className="size-7 rounded-full bg-secondary shrink-0" />
                      <div className="space-y-1.5 max-w-[65%]">
                        <div className="h-3 w-16 bg-secondary rounded" />
                        <div className="h-12 w-48 bg-secondary rounded-lg" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : comments.length === 0 ? (
                <EmptyState
                  boxed={false}
                  icon={MessageSquare}
                  className="min-h-[320px]"
                  title="Start the campaign discussion"
                  message="Notes here are visible to managers and employees who can access this campaign."
                />
              ) : (
                <div className="space-y-1">
                  {comments.map((comment, index) => {
                    const own = comment.author_id === appSession?.user.id;
                    const showDate = startsNewChatDay(
                      comment.created_at,
                      comments[index - 1]?.created_at,
                    );
                    return (
                      <div key={comment.id} className="space-y-1">
                        {showDate && (
                          <div className="flex items-center justify-center py-1">
                            <span className="rounded-md border border-border bg-field px-2 py-1 text-[11px] leading-none font-medium text-muted-foreground">
                              <span className="translate-y-px inline-block">{formatChatDate(comment.created_at)}</span>
                            </span>
                          </div>
                        )}
                        <DiscussionComment
                          comment={comment}
                          isOwn={own}
                          currentUserId={appSession?.user.id ?? ""}
                          onToggleReaction={(emoji) => handleToggleCommentReaction(comment.id, emoji)}
                        />
                      </div>
                    );
                  })}
                  <div ref={commentsEndRef} />
                </div>
              )}
            </div>
          </div>

          {/* Floating composer — no full-width bar, the input is its own card. */}
          <div className="shrink-0 w-full max-w-3xl mx-auto px-6 pb-6 pt-2">
            <div className="rounded-lg border border-border bg-field shadow-sm">
              <Textarea
                value={commentBody}
                onChange={(event) => setCommentBody(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    void handleSendComment();
                  }
                }}
                maxLength={2000}
                rows={3}
                placeholder="Write a message to the campaign team…"
                className="min-h-[76px] resize-none border-0 bg-transparent shadow-none px-3 pt-2.5"
              />
              <div className="flex items-center justify-between gap-2 px-3 pb-2.5">
                <span className="text-[11px] text-muted-foreground">
                  Ctrl/⌘ + Enter to send
                </span>
                <Button
                  type="button"
                  size="icon"
                  onClick={() => void handleSendComment()}
                  disabled={!commentBody.trim() || sendingComment}
                  aria-label="Send message"
                  title="Send message"
                  className="size-7"
                >
                  {sendingComment
                    ? <Loader2 className="size-3.5 animate-spin" />
                    : <ArrowUp className="size-4" strokeWidth={2.5} />}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      </div>

      {/* ── Shared modals ─────────────────────────────────────────────────── */}

      {confirmRemoveStepIdx !== null && (
        <ConfirmDialog
          open
          title={`Remove follow-up ${confirmRemoveStepIdx + 1}?`}
          description="This deletes the step's timing and text for the whole campaign — every lead still waiting on it will no longer get it. This can't be undone."
          confirmLabel="Remove"
          onClose={() => setConfirmRemoveStepIdx(null)}
          onConfirm={() => {
            setSeqStepEdits((prev) => prev.filter((_, i) => i !== confirmRemoveStepIdx));
            setConfirmRemoveStepIdx(null);
          }}
        />
      )}

      <ConfirmDialog
        open={certifyPrompt !== null}
        tone="warning"
        title="You have unsaved edits"
        description="The changes you made in the editor haven't been saved. Save them and certify, or certify the original draft and discard your changes?"
        confirmLabel="Save edits & certify"
        confirmIcon={<Save />}
        secondaryLabel="Use original"
        onSecondary={() => {
          if (certifyPrompt?.bulk) void handleBulkCertify(certifyPrompt.ids, "discard");
          else if (selected?.email_drafts) void handleCertifyOne(selected.email_drafts.id, "discard");
        }}
        onConfirm={() => {
          if (certifyPrompt?.bulk) void handleBulkCertify(certifyPrompt.ids, "save");
          else if (selected?.email_drafts) void handleCertifyOne(selected.email_drafts.id, "save");
        }}
        onClose={() => setCertifyPrompt(null)}
      />

      {removeIds && (
        <ConfirmDialog
          open
          title={`Remove ${removeIds.length} lead${removeIds.length !== 1 ? "s" : ""} from this campaign?`}
          description="They won't be emailed from this campaign and their unsent drafts are deleted. They stay in your Leads list and can be added to another campaign."
          confirmLabel={`Remove ${removeIds.length}`}
          loading={removing}
          onClose={() => setRemoveIds(null)}
          onConfirm={() => void handleRemoveLeads(removeIds)}
        />
      )}

      {sendAllWarnOpen && (
        <ConfirmDialog
          open
          tone="warning"
          title={`${unwrittenCount} lead${unwrittenCount !== 1 ? "s are" : " is"} still being written`}
          description={draftingPaused
            ? `Send all sends the ${certifiedCount} certified email${certifiedCount !== 1 ? "s" : ""} now. ${unwrittenCount} more are waiting because the AI is out of credits; they're written once credits are topped up, or you can give them the default email.`
            : `Send all sends the ${certifiedCount} certified email${certifiedCount !== 1 ? "s" : ""} now. The AI is still writing the opening email for ${unwrittenCount} more — this can take a few minutes. Those will appear in the Outbox as drafts; certify and send them when they're ready.`}
          confirmLabel={`Send ${certifiedCount} now`}
          onClose={() => setSendAllWarnOpen(false)}
          onConfirm={() => {
            setSendAllWarnOpen(false);
            void handlePrimaryAction(true);
          }}
        />
      )}

      {holdConfirmOpen && (
        <HoldSendingModal
          sent={holdImpact.sent}
          waiting={holdImpact.waiting}
          unwritten={holdImpact.unwritten}
          thenRegenerate={!!holdRequiredFor}
          submitting={holdBusy}
          onConfirm={() => void handleToggleHold(true)}
          onCancel={() => { setHoldConfirmOpen(false); setHoldRequiredFor(null); }}
        />
      )}

      {bulkRegenPreview && (
        <RegenerateDraftsModal
          counts={bulkRegenPreview.counts}
          skipped={bulkRegenPreview.skipped}
          isSubset={bulkRegenPreview.isSubset}
          stepNumber={bulkRegenPreview.stepNumber ?? 1}
          aiOff={(bulkRegenPreview.stepNumber ?? 1) > 1 && !seqFollowupsAi}
          submitting={bulkRegenSubmitting}
          onConfirm={(instruction) => void submitBulkRegenerate(instruction)}
          onCancel={() => setBulkRegenPreview(null)}
        />
      )}

      {replaceTarget && (
        <ReplaceLeadModal
          target={replaceTarget}
          submitting={replaceSubmitting}
          error={replaceError}
          onConfirm={(input) => void handleReplaceConfirm(input)}
          onCancel={() => { setReplaceTarget(null); setReplaceError(""); }}
        />
      )}

      {/* Lead detail drawer — opened when name card is clicked */}
      <LeadDrawer
        lead={drawerLead}
        onClose={() => setDrawerLead(null)}
        onOrgClick={(id) => { setDrawerLead(null); setDrawerOrgId(id); }}
      />
      <OrgDrawer
        orgId={drawerOrgId}
        onClose={() => setDrawerOrgId(null)}
        onLeadClick={(leadId) => {
          setDrawerOrgId(null);
          setDrawerLead({ id: leadId, firstName: "", lastName: "", email: "", company: "", domain: "", domainSource: null, phone: "", jobTitle: "", country: "", status: "Enriched", score: "—", source: "Apollo", campaign: "", campaigns: [], createdAt: new Date().toISOString(), orgId: null, enrichmentStage: null, companyDescription: null, sellsTo: null, lastError: null, hasScraped: false, importId: null, batchLabel: null, batchColor: null, assignedTo: null, orgShared: null });
        }}
      />
    </div>
  );
}

/** @deprecated Use CampaignDetail inline in page — kept for backwards compat */
export function CampaignDrawer({
  campaign,
  onClose,
}: {
  campaign: Campaign | null;
  onClose: () => void;
}) {
  if (!campaign) return null;
  return (
    <div className="fixed inset-0 z-40 bg-background">
      <CampaignDetail campaign={campaign} onBack={onClose} />
    </div>
  );
}
