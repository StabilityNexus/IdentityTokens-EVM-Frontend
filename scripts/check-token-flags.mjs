// Self-check for lib/tokenFlags.ts — run with `npm run check:flags`.
import assert from "node:assert/strict";
import { tokenFlag } from "../lib/tokenFlags.ts";

assert.equal(tokenFlag(false, 0n), null);

// Flagged by people.
assert.deepEqual(tokenFlag(false, 1n), { label: "1 flag", auto: false });
assert.deepEqual(tokenFlag(false, 3n), { label: "3 flags", auto: false });

// Auto-flagged wins over any count.
const auto = { label: "Auto-flagged", auto: true };
assert.deepEqual(tokenFlag(true, 1n), auto);
assert.deepEqual(tokenFlag(true, 5n), auto);

console.log("tokenFlags: all checks passed");
