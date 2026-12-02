import { test } from "node:test";
import assert from "node:assert/strict";
import { LeadListQuerySchema } from "./leads.ts";

test("temperatures: comma list -> array, absent -> undefined", () => {
  const ok = LeadListQuerySchema.safeParse({ temperatures: "hot, cold,,ooo,unsubscribed" });
  assert.ok(ok.success);
  assert.deepEqual(ok.data.temperatures, ["hot", "cold", "ooo", "unsubscribed"]);
  const none = LeadListQuerySchema.safeParse({});
  assert.ok(none.success);
  assert.equal(none.data.temperatures, undefined);
});

test("temperatures: unknown value is rejected", () => {
  assert.equal(LeadListQuerySchema.safeParse({ temperatures: "hot,warm" }).success, false);
});
