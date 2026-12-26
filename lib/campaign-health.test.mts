import { test } from "node:test";
import assert from "node:assert/strict";
import {
  campaignsWithBlockedInfo,
  isBlockedStatus, instantlyStopReason, bounceRatePct, bounceWarning, countPart, isRiskyUnmailed, statusChanges,
  type PartLeadRow,
} from "./campaign-health.ts";

test("blocked = Instantly stopped it, not a pause or a finish", () => {
  for (const s of [-1, -2, -99]) assert.equal(isBlockedStatus(s), true, String(s));
  for (const s of [0, 1, 2, 3, 4, null, undefined]) assert.equal(isBlockedStatus(s), false, String(s));
  assert.equal(instantlyStopReason(-2), "Too many bounces");
  assert.equal(instantlyStopReason(2), null);
});

test("bounce warning needs 20 mailed and more than 3%", () => {
  assert.equal(bounceRatePct(15, 164), 9);
  assert.equal(bounceRatePct(3, 0), 0);
  assert.equal(bounceWarning(15, 164), true);
  assert.equal(bounceWarning(5, 19), false); // too few mailed
  assert.equal(bounceWarning(3, 100), false); // exactly 3% is fine
});

const row = (crm_status: string, sent: boolean, catchall: boolean | null, asArray = false): PartLeadRow => ({
  crm_status, first_sent_at: sent ? "2026-11-01T00:00:00Z" : null,
  leads: asArray ? [{ email_domain_catchall: catchall }] : { email_domain_catchall: catchall },
});

test("countPart: mailed, bounced, never mailed, risky", () => {
  const rows = [
    row("sent", true, false),
    row("sent", true, true),      // catch-all but already mailed fine: not risky
    row("failed", true, true),    // bounced
    row("failed", false, null),   // failed before sending: not a bounce, not never-mailed
    row("sent", false, false),    // never mailed
    row("sent", false, true),     // never mailed + risky
    row("sent", false, true, true), // join as array shape
    row("closed", false, true),   // already removed: not counted
  ];
  assert.deepEqual(countPart(rows), { leads: 8, mailed: 3, bounced: 1, neverMailed: 3, riskyUnmailed: 2 });
  assert.equal(isRiskyUnmailed(row("sent", true, true)), false);
  assert.equal(isRiskyUnmailed(row("sent", false, null)), false);
});

test("statusChanges groups changed rows, skips unchanged and unknown", () => {
  const remote = new Map([["a", -2], ["b", 1], ["c", -2]]);
  const out = statusChanges([
    { id: "1", instantly_campaign_id: "a", instantly_status: null },
    { id: "2", instantly_campaign_id: "b", instantly_status: 1 },
    { id: "3", instantly_campaign_id: "c", instantly_status: 1 },
    { id: "4", instantly_campaign_id: "gone", instantly_status: 1 },
  ], remote);
  assert.deepEqual([...out], [[-2, ["1", "3"]]]);
});

test("Blocked info: everyone with campaigns:all, otherwise only the creator", () => {
  const rows = [{ id: "a", created_by: "employeeA" }, { id: "b", created_by: "employeeB" }, { id: "c", created_by: null }];
  // Manager / owner (campaigns:all): no creator filter.
  assert.deepEqual(campaignsWithBlockedInfo(rows).map((r) => r.id), ["a", "b", "c"]);
  // Employee B sees a's campaign (has leads in it) but gets no Blocked info for it.
  assert.deepEqual(campaignsWithBlockedInfo(rows, "employeeB").map((r) => r.id), ["b"]);
  assert.deepEqual(campaignsWithBlockedInfo(rows, "employeeA").map((r) => r.id), ["a"]);
  assert.deepEqual(campaignsWithBlockedInfo(rows, "nobody"), []);
});
