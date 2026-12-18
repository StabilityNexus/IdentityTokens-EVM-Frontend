// Self-check for lib/profileOffers.ts — run with `npm run check:offers`.
import assert from "node:assert/strict";
import {
  RESCAN_BLOCKS,
  forgetSeenBlocks,
  noteSeenBlock,
  parseStoredScan,
  readBlock,
  scanStart,
  seenBlock,
  settle,
} from "../lib/profileOffers.ts";

// Stored scans: the expected shape loads, anything else starts over.
const good = { cursor: "100", tokenIds: ["30000000001"], closedAt: {} };
assert.deepEqual(parseStoredScan(JSON.stringify(good)), good);
assert.deepEqual(
  parseStoredScan(JSON.stringify({ ...good, closedAt: { 30000000001: "90" } }))
    .closedAt,
  { 30000000001: "90" }
);
for (const bad of [
  null,
  "",
  "not json",
  "null",
  JSON.stringify({ ...good, cursor: "-1" }),
  JSON.stringify({ ...good, tokenIds: ["x"] }),
  JSON.stringify({ cursor: "100", tokenIds: [] }), // v1 shape, no closedAt
  JSON.stringify({ ...good, closedAt: { 1: "x" } }),
]) {
  assert.equal(parseStoredScan(bad), null, String(bad));
}

// Each poll's overlap re-reads the last RESCAN_BLOCKS, not before the deploy block.
assert.equal(RESCAN_BLOCKS, 64n);
assert.equal(scanStart(1000n, -1n), 936n);
assert.equal(scanStart(10n, -1n), -1n);
assert.equal(scanStart(5000n, 4990n), 4990n);

// Reads use the highest block seen: a lagging head can't pull them back.
assert.equal(readBlock(1000n, 990n, 990n, 0n), 1000n);
assert.equal(readBlock(1000n, 1010n, 1010n, 1012n), 1012n);

// Closed offers are re-checked until the close is RESCAN_BLOCKS deep.
assert.deepEqual(settle(undefined, true, 100n), { status: "open" });
assert.deepEqual(settle("90", true, 100n), { status: "open" });
assert.deepEqual(settle(undefined, false, 100n), {
  status: "keep",
  since: "100",
});
assert.deepEqual(settle("100", false, 164n), { status: "keep", since: "100" });
assert.deepEqual(settle("100", false, 165n), { status: "drop" });
// A reorg that undoes the close inside the window reopens the offer.
assert.deepEqual(settle("100", true, 120n), { status: "open" });

// The seen block per chain only goes up, until a local chain restart forgets it.
assert.equal(seenBlock(1), 0n);
noteSeenBlock(1, 50n);
noteSeenBlock(1, 40n);
assert.equal(seenBlock(1), 50n);
assert.equal(seenBlock(2), 0n);
forgetSeenBlocks(1);
assert.equal(seenBlock(1), 0n);

console.log("profileOffers: all checks passed");
