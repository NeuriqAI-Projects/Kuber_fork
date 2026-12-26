"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ChevronRight, Loader2, Clock, Globe, Calendar, Paperclip, Upload, FileText, X, Check } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ChoiceCard } from "@/components/ui/choice-card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { InfoTip } from "@/components/ui/info-tip";
import { Switch } from "@/components/ui/switch";
import { Stepper } from "@/components/ui/stepper";
import type { Lead } from "@/lib/leads";
import { isCampaignEligible, CAMPAIGN_ACTION_HELP, getMostCommonCountry } from "@/lib/leads";
import { COUNTRY_TO_TIMEZONE } from "@/lib/constants";
import { ATTACHMENT_ALLOWED, ATTACHMENT_MAX_BYTES, ATTACHMENT_MAX_FILES, formatBytes } from "@/lib/services/attachment-upload";
import { createCampaign, addLeadsToCampaign, triggerDraftGeneration, checkAiReadiness, applyDefaultDrafts, mapDbCampaign, fetchMySettings, uploadCampaignAttachment, assignCampaign, queryCache, cacheKeys, cachedFetchers, type Profile } from "@/lib/api-client";
import { supabase } from "@/lib/supabase";
import { useAccess } from "@/lib/access-context";
import { activeLeadOwners } from "@/lib/lead-owners";
import { cumulativeDays, dayLabel, MAX_FOLLOWUP_STEPS } from "@/lib/followup-schedule-preview";
import type { BlockedPartSummary } from "@/lib/campaign-health";

export type Campaign = {
  id: string;
  name: string;
  status: "Draft" | "Scheduled" | "Live" | "Paused";
  leads: number;
  /** Delivered and still just sent — replied and bounced are counted separately. */
  sent: number;
  /** Every lead a mail reached, replied/bounced included. Reply rate's denominator. */
  delivered: number;
  replied: number;
  bounced: number;
  humanInLoop: boolean;
  createdAt: string;
  dailyLimit?: number;
  windowFrom?: string;
  windowTo?: string;
  timezone?: string;
  sendDays?: Record<string, boolean>;
  aiPromptContext?: string;
  senderName?: string;
  attachmentName?: string;
  hot?: number;
  cold?: number;
  followupDays?: number[];
  createdBy?: string;
  assignedTo?: string | null;
  /** Set while sending is held from the Sequences tab — drives the resume
   *  banner. A campaign can be Paused without being held (paused from the
   *  campaign list); only a held one is resumable from the banner. */
  sendingHeldAt?: string | null;
  /**
   * Whether this viewer may edit the campaign's shared Options/Sequences.
   * Decided by the server: a member with campaigns:all always may, others
   * only on a campaign no other lead owner is part of
   * (docs/notes/EDGE_CASES.md §2.10).
   */
  canEditSettings?: boolean;
  /** Country parts Instantly stopped by itself (bounces, broken mailbox). Empty = sending. */
  blockedParts?: BlockedPartSummary[];
};

function DayPill({ day, active, onClick }: { day: string; active: boolean; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant={active ? "default" : "outline"}
      size="icon"
      onClick={onClick}
      className="size-8 rounded-md text-xs leading-none font-semibold"
    >
      <span>{day[0].toUpperCase()}</span>
    </Button>
  );
}

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export const DAY_LABELS: Record<string, string> = {
  monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu",
  friday: "Fri", saturday: "Sat", sunday: "Sun",
};

const TIMEZONES = [
  "Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Asia/Bangkok",
  "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles",
];

const TIME_OPTIONS = Array.from({ length: 48 }, (_, index) => {
  const hours = Math.floor(index / 2);
  const minutes = index % 2 === 0 ? "00" : "30";
  const value = `${String(hours).padStart(2, "0")}:${minutes}`;
  const period = hours >= 12 ? "PM" : "AM";
  const displayHour = hours % 12 || 12;
  const label = `${String(displayHour).padStart(2, "0")}:${minutes} ${period}`;
  return { value, label };
});

function TimeSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-9 w-32 tabular-nums">
        <SelectValue placeholder="Select time" />
      </SelectTrigger>
      <SelectContent align="center" className="min-w-32 max-h-56">
        {TIME_OPTIONS.map((time) => (
          <SelectItem key={time.value} value={time.value}>
            {time.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function CreateCampaignModal({
  open, onClose, onCreated, leads,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (c: Campaign) => void;
  leads: Lead[];
}) {
  const { can } = useAccess();
  // "Assign entire campaign to": campaigns:assign; the picker list needs team:read.
  const canAssign = can("campaigns:assign") && can("team:read");
  const [name, setName] = useState("");
  const [humanInLoop, setHumanInLoop] = useState(true);
  const [dailyLimit] = useState(100);
  const [windowFrom, setWindowFrom] = useState("08:00");
  const [windowTo, setWindowTo] = useState("18:00");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [timezoneOverride, setTimezoneOverride] = useState(false);
  const [scheduleDate, setScheduleDate] = useState<Date | undefined>();
  const [senderName, setSenderName] = useState("");
  const [aiPromptContext, setAiPromptContext] = useState("");
  const [sendDays, setSendDays] = useState<Record<string, boolean>>({
    monday: true, tuesday: true, wednesday: true, thursday: true,
    friday: true, saturday: false, sunday: false,
  });
  const [followupSteps, setFollowupSteps] = useState<{ delay: number; delay_unit: "minutes" | "hours" | "days" }[]>([
    { delay: 30, delay_unit: "days" },
    { delay: 90, delay_unit: "days" },
  ]);
  const followupDays = cumulativeDays(followupSteps);
  const [creating, setCreating] = useState(false);
  /** Set when the AI check at Create said no credits: the model name, shown in
   *  the choice panel. null = not checked yet, or the AI is fine. */
  const [aiDownModel, setAiDownModel] = useState<string | null>(null);
  const [aiChoice, setAiChoice] = useState<"wait" | "default">("wait");
  const [error, setError] = useState("");

  const STEPS = ["Identity", "AI & Review", "Schedule", "Follow-ups", "Attachment"];
  const [step, setStep] = useState(0);

  function goNext() {
    if (step === 0 && !name.trim()) { setError("Campaign name is required."); return; }
    setError("");
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }
  function goBack() { setError(""); setStep((s) => Math.max(s - 1, 0)); }

  const [employees, setEmployees] = useState<Profile[]>([]);
  const [assignTo, setAssignTo] = useState("");

  // A campaign is a CONTAINER (spec §5): its leads keep their existing owners
  // and each employee sees only their own subset. Assigning the whole campaign
  // to one employee is an OPTIONAL convenience (it moves every lead to them);
  // by default we keep current owners and force nothing.
  const distinctOwners = new Set(leads.map((l) => l.assignedTo).filter((id): id is string => !!id));
  const multipleOwners = distinctOwners.size > 1;

  const [attachments, setAttachments] = useState<{ path: string; name: string; mime: string; size: number }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const all = Array.from(e.target.files ?? []);
    if (all.length === 0) return;
    // Bad files out first, so one can't take a slot from a good file.
    const errors: string[] = [];
    const picked = all.filter((f) => {
      const why = f.size > ATTACHMENT_MAX_BYTES ? "is over 25 MB" : !ATTACHMENT_ALLOWED.has(f.type) ? "is not a PDF, Word, Excel, PNG or JPG file" : "";
      if (why) errors.push(`${f.name} ${why}.`);
      return !why;
    });
    const paths = new Set(attachments.map((f) => f.path));
    let skipped = 0;
    setUploading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token ?? "";
      // One at a time: each is a browser -> Storage upload of up to 25 MB.
      // Fill until 5 really are listed: a file listed already doesn't use a slot.
      for (const file of picked) {
        if (paths.size >= ATTACHMENT_MAX_FILES) { skipped++; continue; }
        try {
          const r = await uploadCampaignAttachment(token, file);
          paths.add(r.attachment_path);
          // The same file picked twice resolves to the same stored path: keep one.
          setAttachments((prev) => prev.some((f) => f.path === r.attachment_path) ? prev
            : [...prev, { path: r.attachment_path, name: r.attachment_name, mime: r.attachment_mime, size: r.attachment_size }]);
        } catch (err) {
          errors.push(`${file.name}: ${(err as Error).message}`);
        }
      }
    } finally {
      if (skipped) errors.push(`Only ${ATTACHMENT_MAX_FILES} files per campaign; ${skipped} skipped.`);
      setUploadError(errors.join(" "));
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function removeAttachment(path: string) {
    setAttachments((prev) => prev.filter((f) => f.path !== path));
    setUploadError("");
  }

  useEffect(() => {
    if (!open) return;
    const country = getMostCommonCountry(leads);
    const autoTz = country ? (COUNTRY_TO_TIMEZONE[country] ?? "UTC") : "Asia/Kolkata";
    setTimezone(autoTz);
    setTimezoneOverride(false);
    setAssignTo(""); // default: container mode, keep current lead owners

    async function loadSettings() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const token = session?.access_token ?? "";
        // Default "From" name: the creator's personal sender name, else the company default.
        const s = await fetchMySettings(token);
        setSenderName(s.sender_name ?? s.defaults.sender_name ?? "");
        if (canAssign) {
          // Shared users cache (Leads / Campaigns read the same key).
          const users = await queryCache.fetch<Profile[]>(cacheKeys.users, cachedFetchers.users, { maxAgeMs: 60_000 });
          setEmployees(activeLeadOwners(users));
        }
      } catch { /* use empty default */ }
    }
    void loadSettings();
  }, [open, leads, canAssign]);

  function reset() {
    setName(""); setHumanInLoop(true);
    setWindowFrom("08:00"); setWindowTo("18:00"); setTimezone("Asia/Kolkata");
    setTimezoneOverride(false);
    setScheduleDate(undefined); setSenderName(""); setAiPromptContext("");
    setSendDays({ monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: false, sunday: false });
    setFollowupSteps([{ delay: 30, delay_unit: "days" }, { delay: 90, delay_unit: "days" }]);
    setCreating(false); setError("");
    setAiDownModel(null); setAiChoice("wait");
    setAttachments([]); setUploading(false); setUploadError("");
    setAssignTo("");
    setStep(0);
  }

  function handleClose() { reset(); onClose(); }

  async function handleCreate() {
    setError("");
    const eligibleLeads = leads.filter(isCampaignEligible);
    if (eligibleLeads.length === 0) {
      setError("None of the selected leads are ready for a campaign. Add leads that are Enriched, or Input Required (they'll use the generic template). New leads are still being enriched — wait for them to finish.");
      return;
    }
    setCreating(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token ?? "";

      // Say "no AI credits" before the campaign exists, not halfway through
      // drafting it. Asked once; the second press of Create uses the choice.
      if (aiDownModel === null) {
        const ai = await checkAiReadiness(token, name).catch(() => ({ available: true, model: "" }));
        if (!ai.available) {
          setAiDownModel(ai.model || "The AI");
          setCreating(false);
          return;
        }
      }
      const useDefault = aiDownModel !== null && aiChoice === "default";

      const dbCampaign = await createCampaign(token, {
        name,
        human_in_loop: humanInLoop,
        daily_limit: dailyLimit,
        window_from: windowFrom,
        window_to: windowTo,
        schedule_timezone: timezone,
        send_days: sendDays,
        ai_prompt_context: aiPromptContext || undefined,
        sender_name: senderName || undefined,
        followup_steps: followupSteps,
        ...(scheduleDate ? {
          send_mode: "scheduled" as const,
          schedule_start_at: new Date(
            scheduleDate.getFullYear(),
            scheduleDate.getMonth(),
            scheduleDate.getDate(),
            9, 0, 0,
          ).toISOString(),
        } : { send_mode: "now" as const }),
        ...(attachments.length ? { attachments } : {}),
      });

      const addResult = await addLeadsToCampaign(token, dbCampaign.id, eligibleLeads.map((l) => l.id));

      // Problem 6: some of these people are already in another live campaign —
      // allowed, but warn so the manager knows they'll get more than one sequence.
      const alsoIn = addResult.also_in_other_campaigns ?? [];
      if (alsoIn.length > 0) {
        const uniqueLeads = new Set(alsoIn.map((a) => a.lead_id)).size;
        toast.warning(
          `${uniqueLeads} lead${uniqueLeads === 1 ? " is" : "s are"} already in another active campaign — they'll receive more than one sequence.`,
          { duration: 8000 },
        );
      }

      // Container by default (spec §5): leads keep their existing owners. Only
      // if a member with campaigns:assign explicitly picked "assign entire
      // campaign to X" do we move every lead to that one lead owner.
      const owner = canAssign && assignTo ? assignTo : null;
      if (owner) {
        const assignResult = await assignCampaign(token, dbCampaign.id, owner, true);
        if (assignResult.manual_target_offline) {
          toast.warning("Heads up: that employee is currently marked offline (away).");
        }
      }

      if (useDefault) {
        // No AI: every lead gets the default email now, ready to certify.
        for (let i = 0; i < 20; i++) {
          const r = await applyDefaultDrafts(token, dbCampaign.id);
          if (r.remaining === 0 || r.written === 0) break;
        }
        toast.success("Campaign created with the default email. Certify the drafts to send.");
      } else {
        // fire-and-forget — drafts generate in background, don't block the redirect.
        // With no credits this waits, and starts by itself once they're back.
        void triggerDraftGeneration(token, dbCampaign.id);
      }

      const campaign = { ...mapDbCampaign({ ...dbCampaign, total_leads: eligibleLeads.length }), assignedTo: owner };
      onCreated(campaign);
      handleClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent className="max-w-3xl overflow-hidden p-0">
        <DialogHeader className="border-b border-border px-5 py-4 text-left">
          <DialogTitle>New campaign</DialogTitle>
          <DialogDescription>
            <span className="tabular-nums">{leads.length}</span> lead{leads.length !== 1 ? "s" : ""} ready for outreach
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[68vh] min-h-96 space-y-5 overflow-y-auto px-5 py-4">
          <Stepper steps={STEPS} current={step} className="pb-4 border-b border-border" />

          {/* ── Step 1: Identity ─────────────────────────────────────────── */}
          {step === 0 && (<>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium">
                Campaign name <span className="text-destructive">*</span>
              </Label>
              <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Q3 Plastics Outreach" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium">Sender name</Label>
              <Input value={senderName} onChange={(e) => setSenderName(e.target.value)} placeholder="Kuber Polyplast" />
            </div>
          </div>

          {canAssign && (
            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium">Assign entire campaign to (optional)</Label>
              <Select value={assignTo || "keep"} onValueChange={(v) => setAssignTo(v === "keep" ? "" : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="keep">Keep current lead owners</SelectItem>
                  {employees.map((e) => (
                    <SelectItem key={e.id} value={e.id}>{e.full_name || e.email}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {assignTo
                  ? "Every lead in this campaign will be reassigned to this employee."
                  : multipleOwners
                    ? "This campaign holds leads from several employees — each will see only their own leads in it. Pick a single owner above only if you want to hand the whole campaign to one person."
                    : "Leads keep their current owners; each employee sees only their own leads in this campaign."}
              </p>
            </div>
          )}
          </>)}

          {/* ── Step 2: AI & Review ──────────────────────────────────────── */}
          {step === 1 && (<>
          <div className="space-y-1.5">
            <Label className="text-[13px] font-medium">Additional context for AI</Label>
            <Textarea
              value={aiPromptContext}
              onChange={(e) => setAiPromptContext(e.target.value)}
              placeholder="e.g. Mention our new biodegradable masterbatch line. Focus on sustainability angle. Avoid mentioning pricing."
              rows={3}
            />
          </div>

          <div className="rounded-lg border border-border bg-card overflow-hidden">
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <div className="flex items-start gap-2">
                <div>
                  <p className="text-[13px] font-medium leading-none">Human in the loop</p>
                  <p className="text-xs text-muted-foreground mt-1">Certify each draft before it can be sent to Instantly.</p>
                </div>
                <InfoTip text={CAMPAIGN_ACTION_HELP.humanInLoop} className="mt-0.5" />
              </div>
              <Switch checked={humanInLoop} onCheckedChange={setHumanInLoop} />
            </div>
          </div>
          </>)}

          {/* ── Step 3: Schedule ─────────────────────────────────────────── */}
          {step === 2 && (
          <div className="rounded-lg border border-border bg-card overflow-hidden divide-y divide-border">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Clock className="size-4 text-muted-foreground shrink-0" />
                  <div>
                    <p className="text-[13px] font-medium leading-none">Sending window</p>
                    <p className="text-xs text-muted-foreground">Local time of recipient</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <TimeSelect value={windowFrom} onChange={setWindowFrom} />
                  <span className="text-xs text-muted-foreground">to</span>
                  <TimeSelect value={windowTo} onChange={setWindowTo} />
                </div>
              </div>

            <div className="flex flex-col gap-2 px-4 py-3">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <Globe className="size-4 text-muted-foreground shrink-0" />
                  <div>
                    {/* Named for what it actually does. Every lead with a known
                        country sends in that country's own time, decided per
                        country at send time — this value is only the stand-in
                        for leads whose country we can't resolve. Labelling it
                        plain "Timezone" read as "the timezone this campaign
                        sends in", which is what led to it being pushed over
                        every country's schedule. See docs/campaign-timezone-rca.md. */}
                    <p className="text-[13px] font-medium leading-none">Fallback timezone</p>
                    <p className="text-xs text-muted-foreground">
                      Leads send in their own country&apos;s time. Used only for leads with no country: <span className="font-medium text-foreground">{timezone}</span>
                    </p>
                  </div>
                </div>
                {!timezoneOverride ? (
                  <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setTimezoneOverride(true)}>
                    Override
                  </Button>
                ) : (
                  <Select value={timezone} onValueChange={setTimezone}>
                    <SelectTrigger className="h-8 w-45">
                      <SelectValue placeholder="Select timezone" />
                    </SelectTrigger>
                    <SelectContent align="end" className="min-w-45">
                      {TIMEZONES.map((tz) => (
                        <SelectItem key={tz} value={tz}>{tz}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <Calendar className="size-4 text-muted-foreground shrink-0" />
                <div>
                  <p className="text-[13px] font-medium leading-none">Send date</p>
                  <p className="text-xs text-muted-foreground">Optional — leave empty to send when ready</p>
                </div>
              </div>
              <DatePicker date={scheduleDate} onChangeDate={setScheduleDate} placeholder="Pick send date" className="w-auto" />
            </div>

            <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <Calendar className="size-4 text-muted-foreground shrink-0" />
                <div>
                  <p className="text-[13px] font-medium leading-none">Send days</p>
                  <p className="text-xs text-muted-foreground">Days emails will be sent</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 sm:justify-end">
                {DAYS.map((day) => (
                  <DayPill
                    key={day}
                    day={DAY_LABELS[day]}
                    active={sendDays[day] ?? false}
                    onClick={() => setSendDays((prev) => ({ ...prev, [day]: !prev[day] }))}
                  />
                ))}
              </div>
            </div>
          </div>
          )}

          {/* ── Step 4: Follow-ups ───────────────────────────────────────── */}
          {step === 3 && (
          <div className="rounded-lg border border-border bg-card overflow-hidden">
            <div className="px-4 py-3 space-y-3">
              <div className="flex items-center gap-2.5">
                <Clock className="size-4 text-muted-foreground shrink-0" />
                <div>
                  <p className="text-[13px] font-medium leading-none">Follow-up schedule</p>
                  <p className="text-xs text-muted-foreground">Wait time after the previous email before each follow-up sends</p>
                </div>
              </div>
              <div className="space-y-2">
                {/* Up to MAX_FOLLOWUP_STEPS rows: only the rows scroll, so the counter and Add stay in view. */}
                <div className="max-h-[22rem] space-y-2 overflow-y-auto pr-1">
                {followupSteps.map((fu, idx) => (
                  <div key={idx} className="flex items-center gap-2 rounded-md border border-border bg-secondary px-3 py-1.5">
                    <span className="grid size-5 shrink-0 place-items-center rounded-full border border-border bg-field text-[11px] font-semibold tabular-nums text-muted-foreground" aria-hidden>{idx + 1}</span>
                    <span className="text-xs text-muted-foreground shrink-0 w-28 whitespace-nowrap">Follow-up {idx + 1} after</span>
                    <Input
                      type="number"
                      min={1}
                      max={365}
                      value={fu.delay}
                      onChange={(e) => {
                        const v = Math.max(1, Math.min(365, Number(e.target.value) || 1));
                        setFollowupSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, delay: v } : s)));
                      }}
                      className="h-7 w-14 px-1 py-0 text-center tabular-nums"
                    />
                    <Select
                      value={fu.delay_unit}
                      onValueChange={(unit) =>
                        setFollowupSteps((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, delay_unit: unit as "minutes" | "hours" | "days" } : s)),
                        )
                      }
                    >
                      <SelectTrigger className="h-7 w-fit min-w-0 justify-start gap-1 border-0 bg-transparent px-1 text-xs text-muted-foreground shadow-none">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent align="start" className="min-w-24">
                        <SelectItem value="minutes">minutes</SelectItem>
                        <SelectItem value="hours">hours</SelectItem>
                        <SelectItem value="days">days</SelectItem>
                      </SelectContent>
                    </Select>
                    {/* The day this one actually lands on. Each number above is a
                        GAP from the previous email, so they stack — 7/14/21 is
                        days 7, 21 and 42, not 7, 14 and 21. Showing the total
                        here is what stops that being discovered months later. */}
                    <span className="text-[11px] tabular-nums text-muted-foreground shrink-0">
                      {dayLabel(followupDays[idx] ?? 0)}
                    </span>
                    <div className="flex-1" />
                    {followupSteps.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setFollowupSteps((prev) => prev.filter((_, i) => i !== idx))}
                        className="h-auto p-0 text-xs text-muted-foreground hover:text-destructive hover:bg-transparent shrink-0"
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                ))}
                </div>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {followupSteps.length} of {MAX_FOLLOWUP_STEPS} follow-ups{followupSteps.length >= MAX_FOLLOWUP_STEPS ? " · maximum reached" : ""}
                </p>
                {followupSteps.length < MAX_FOLLOWUP_STEPS && (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    onClick={() =>
                      setFollowupSteps((prev) => {
                        const last = prev[prev.length - 1];
                        // Repeat the previous GAP rather than adding to it. The old version
                        // pre-filled previous+30, which walks 30/60/90 and reads like a
                        // running total — teaching exactly the mistake that stretched the
                        // client's 35-day sequence to 104 days. A repeated gap is the
                        // common case ("every 7 days") and cannot be misread.
                        return [...prev, { delay: last?.delay ?? 7, delay_unit: last?.delay_unit ?? "days" }];
                      })
                    }
                    className="h-auto p-0 text-xs font-medium"
                  >
                    + Add follow-up step
                  </Button>
                )}
              </div>
            </div>
          </div>
          )}

          {/* ── Step 5: Attachment ───────────────────────────────────────── */}
          {step === 4 && (<>
          <div className="rounded-lg border border-border bg-card p-4 space-y-3">
            <div className="flex items-start gap-2">
              <Paperclip className="size-4 text-muted-foreground mt-0.5" />
              <div>
                <p className="font-medium text-[13px]">Attachments (optional)</p>
                <p className="text-xs text-muted-foreground">
                  Up to {ATTACHMENT_MAX_FILES} files, 25 MB each. PDF, DOC, XLS, PNG, JPG. Sent as download links at the end of
                  the first email. Use clear file names (e.g. &quot;Brochure.pdf&quot;): the AI reads them.
                </p>
              </div>
            </div>

            {attachments.length > 0 && (
              <div className="space-y-2">
                {attachments.map((f) => (
                  <div key={f.path} className="flex items-center justify-between rounded-lg border border-border bg-secondary p-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="size-4 text-muted-foreground shrink-0" />
                      <span className="text-sm truncate">{f.name}</span>
                      <span className="text-xs text-muted-foreground shrink-0 tabular-nums">({formatBytes(f.size)})</span>
                    </div>
                    <Button type="button" variant="ghost" size="icon-sm" onClick={() => removeAttachment(f.path)}
                            aria-label={`Remove ${f.name}`}
                            className="text-muted-foreground hover:text-foreground">
                      <X />
                    </Button>
                  </div>
                ))}
                <p className="text-xs text-green-700 dark:text-green-400 flex items-center gap-1">
                  <Check className="size-3" /> The AI will mention these files in the first email.
                </p>
              </div>
            )}

            {attachments.length < ATTACHMENT_MAX_FILES && (
              <>
                {/* eslint-disable-next-line no-restricted-syntax -- hidden file picker; the visible control is the Button beside it */}
                <input
                  ref={fileInputRef} type="file" className="hidden" multiple
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
                  onChange={handleFileSelect}
                />
                <Button
                  type="button" variant="outline" size="sm"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
                  {uploading ? "Uploading…" : attachments.length ? "Add more files" : "Choose files"}
                </Button>
              </>
            )}

            {uploadError && <p className="text-xs text-destructive">{uploadError}</p>}
          </div>

          <p className="text-xs text-muted-foreground">
            Drafts will be generated in the background. Review and certify them from the campaign view.
          </p>
          </>)}

          {aiDownModel !== null && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-3 dark:border-amber-500/30 dark:bg-amber-500/10">
              <div>
                <p className="text-[13px] font-semibold text-amber-800 dark:text-amber-300">AI credits are not available</p>
                <p className="text-xs text-foreground">{aiDownModel} is out of credits, so personalised emails can&apos;t be written right now. You can still create the campaign.</p>
              </div>
              <div className="grid gap-2" role="radiogroup" aria-label="What to do without AI credits">
                {([
                  { id: "wait", title: "Wait for credits", help: "Emails are written automatically once credits are topped up." },
                  { id: "default", title: "Use the default email for everyone", help: "Ready to certify and send now. No AI used." },
                ] as const).map((o) => (
                  <ChoiceCard
                    key={o.id}
                    indicator="radio"
                    selected={aiChoice === o.id}
                    onSelect={() => setAiChoice(o.id)}
                    title={o.title}
                    description={o.help}
                    className="rounded-md px-3 py-2"
                  />
                ))}
              </div>
            </div>
          )}

          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        <div className="border-t border-border px-5 py-3 flex items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={goBack} disabled={step === 0}>
            Back
          </Button>
          {step < STEPS.length - 1 ? (
            <Button type="button" onClick={goNext}>
              Continue <ChevronRight />
            </Button>
          ) : (
            <Button disabled={!name.trim() || creating || uploading || leads.length === 0} onClick={handleCreate} className="gap-1.5">
              {creating ? (
                <><Loader2 className="animate-spin" /> Creating…</>
              ) : (
                <>Create campaign <ChevronRight /></>
              )}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
