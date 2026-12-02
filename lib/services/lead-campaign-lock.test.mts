import { test } from "node:test";
import assert from "node:assert/strict";
import { groupLocks, capExisting } from "./lead-campaign-lock.ts";

test("groupLocks: one lead in two campaigns, embed as object or array, dup rows collapse", () => {
  const m = groupLocks([
    { lead_id: "a", campaign_id: "c1", campaigns: { id: "c1", name: "RUSSIA", status: "active" } },
    { lead_id: "a", campaign_id: "c2", campaigns: [{ id: "c2", name: "INDIA", status: "paused" }] },
    { lead_id: "a", campaign_id: "c1", campaigns: { id: "c1", name: "RUSSIA", status: "active" } },
    { lead_id: "b", campaign_id: "c1", campaigns: null },
  ]);
  assert.deepEqual(m.get("a"), [{ id: "c1", name: "RUSSIA", status: "active" }, { id: "c2", name: "INDIA", status: "paused" }]);
  assert.deepEqual(m.get("b"), [{ id: "c1", name: "", status: "" }]);
  assert.equal(m.has("z"), false);
});

test("groupLocks: a soft-deleted campaign gives no lock (other campaigns still do)", () => {
  const m = groupLocks([
    { lead_id: "a", campaign_id: "c1", campaigns: { id: "c1", name: "OLD", status: "active", is_deleted: true } },
    { lead_id: "b", campaign_id: "c1", campaigns: [{ id: "c1", name: "OLD", status: "active", is_deleted: true }] },
    { lead_id: "b", campaign_id: "c2", campaigns: { id: "c2", name: "LIVE", status: "active", is_deleted: false } },
  ]);
  assert.equal(m.has("a"), false);
  assert.deepEqual(m.get("b"), [{ id: "c2", name: "LIVE", status: "active" }]);
});

test("capExisting: 1500 items cut to 1000 in order, duplicates dropped", () => {
  const items = Array.from({ length: 1500 }, (_, i) => ({ id: `id${i}` }));
  const out = capExisting(items, 1000);
  assert.equal(out.length, 1000);
  assert.equal(out[0].id, "id0");
  assert.equal(out[999].id, "id999");
  assert.deepEqual(capExisting([{ id: "x" }, { id: "x" }, { id: "y" }], 5).map((i) => i.id), ["x", "y"]);
  assert.equal(capExisting([], 10).length, 0);
});
