/**
 * npx tsx --test lib/services/temperature-leads.test.mts
 *
 * The dashboard's lists by reply temperature: how a campaign-lead row becomes a line in the list.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { shapeTemperatureLead as shapeHotLead, TEMPERATURES } from "./temperature-leads.ts";

test("name, company and campaign come from the embedded rows", () => {
  const r = shapeHotLead({
    id: "cl1", lead_id: "l1", last_reply_at: "2026-12-01T10:00:00Z",
    campaigns: { name: "Spring masterbatch" },
    leads: { first_name: "Ana", last_name: "Silva", email: "ana@x.com", organizations: { name: "Plastix SA" } },
  });
  assert.deepEqual(r, {
    campaign_lead_id: "cl1", lead_id: "l1", name: "Ana Silva", organization: "Plastix SA",
    campaign: "Spring masterbatch", last_reply_at: "2026-12-01T10:00:00Z",
  });
});

test("PostgREST may return embedded rows as arrays", () => {
  const r = shapeHotLead({
    id: "cl1", lead_id: "l1", last_reply_at: null,
    campaigns: [{ name: "C" }],
    leads: [{ first_name: "Bo", last_name: null, email: null, organizations: [{ name: "Org" }] }],
  });
  assert.equal(r.name, "Bo");
  assert.equal(r.organization, "Org");
  assert.equal(r.campaign, "C");
});

test("a lead without a name falls back to the email, then to a label", () => {
  assert.equal(shapeHotLead({ id: "1", lead_id: "l", last_reply_at: null, leads: { first_name: null, last_name: null, email: "e@x.com" } }).name, "e@x.com");
  assert.equal(shapeHotLead({ id: "1", lead_id: "l", last_reply_at: null }).name, "Unnamed lead");
});

test("missing company and campaign are null, not undefined", () => {
  const r = shapeHotLead({ id: "1", lead_id: "l", last_reply_at: null, leads: { first_name: "A", last_name: "B", email: null } });
  assert.equal(r.organization, null);
  assert.equal(r.campaign, null);
});

test("the temperatures are the four the dashboard shows", () => {
  assert.deepEqual([...TEMPERATURES], ["hot", "cold", "ooo", "unsubscribed"]);
});
