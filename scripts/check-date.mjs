// Self-check for lib/date.ts — run with `npm run check:date`.
import assert from "node:assert/strict";
import { endOfLocalDayTimestamp, toLocalDateInputValue } from "../lib/date.ts";

assert.equal(
  toLocalDateInputValue(new Date(2026, 11, 19, 21, 0)),
  "2026-12-19"
);
assert.equal(
  toLocalDateInputValue(new Date(2026, 11, 20, 0, 30)),
  "2026-12-20"
);
assert.equal(toLocalDateInputValue(new Date(2026, 0, 5)), "2026-01-05");

const e = new Date(Number(endOfLocalDayTimestamp("2026-12-20")) * 1000);
assert.equal(e.getFullYear(), 2026);
assert.equal(e.getMonth(), 11);
assert.equal(e.getDate(), 20);
assert.equal(e.getHours(), 23);
assert.equal(e.getMinutes(), 59);
assert.equal(e.getSeconds(), 59);
assert.equal(toLocalDateInputValue(e), "2026-12-20");

console.log("date: all checks passed");
