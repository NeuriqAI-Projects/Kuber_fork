import { test } from "node:test";
import assert from "node:assert/strict";
import { openaiDefaultTemperatureOnly } from "./registry.ts";

test("GPT-5.6 / GPT-6 run at default temperature; older models keep 0.2", () => {
  for (const m of ["gpt-6-luna", "gpt-5.6-luna", "gpt-6.1-sol", "openai/gpt-6-luna", "openai/gpt-5.6-luna"]) {
    assert.equal(openaiDefaultTemperatureOnly(m), true, m);
  }
  for (const m of ["gpt-5.4-mini", "gpt-4o-mini", "gpt-4o", "anthropic/claude-sonnet-4-6", "google/gemini-3.1-flash-lite"]) {
    assert.equal(openaiDefaultTemperatureOnly(m), false, m);
  }
});
