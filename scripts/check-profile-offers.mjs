// Self-check for lib/profileOffers.ts — run with `npm run check:offers`.
import assert from "node:assert/strict";
import {
  CANDIDATE_READS,
  OVERLAP_BUDGET,
  REQUEST_BUDGET,
  RESCAN_BLOCKS,
  SECOND_READ_DEPTH,
  START_RANGE,
  forgetSeenBlocks,
  forEachLimited,
  isCatchingUp,
  latestAttempt,
  loadScan,
  noteSeenBlock,
  offerStillMatches,
  parseStoredScan,
  readBlock,
  readIncomingOffers,
  scanOffers,
  seenBlock,
  settle,
  storeScan,
  visibleOffers,
} from "../lib/profileOffers.ts";

// Stored scans: the expected shape loads, anything else starts over.
const good = {
  cursor: "100",
  rescanned: "90",
  tokenIds: ["30000000001"],
  closedAt: {},
};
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
  JSON.stringify({ ...good, cursor: "-2" }),
  JSON.stringify({ ...good, tokenIds: ["x"] }),
  JSON.stringify({ cursor: "100", tokenIds: [] }), // earlier shape
  JSON.stringify({ ...good, rescanned: undefined }),
  JSON.stringify({ ...good, closedAt: { 1: "x" } }),
]) {
  assert.equal(parseStoredScan(bad), null, String(bad));
}
// A scan saved before the range stopped being stored still loads.
for (const range of ["10000", "1", "0"]) {
  assert.equal(
    parseStoredScan(JSON.stringify({ ...good, range })).cursor,
    "100"
  );
}

// On a chain deployed at block 0 the floor is -1, and a saved scan can hold
// it (rescanned stays -1 until a second read): it must load again, or every
// poll would start over and never reach the head.
assert.deepEqual(
  parseStoredScan(JSON.stringify({ ...good, cursor: "42", rescanned: "-1" })),
  { ...good, cursor: "42", rescanned: "-1" }
);

// scanOffers against a simulated chain and RPC.
// `events` maps block -> token id. `cap` is the widest range the RPC takes.
// `lag` hides logs in the newest `lag` blocks of the head at call time, as a
// load-balanced node behind the head would, without an error.
// `advance(i)` is how many blocks the head moves before poll i: 0 for several
// polls inside one block (focus, retries and refreshes do that).
function simulate({
  events,
  cap,
  lag = 0n,
  blocksPerPoll,
  advance = () => blocksPerPoll,
  polls,
  start = 0n,
}) {
  let head = start;
  let progress = { cursor: -1n, rescanned: -1n };
  const found = new Set();
  let requests = 0;
  return (async () => {
    for (let i = 0; i < polls; i++) {
      head += advance(i);
      const latest = head;
      progress = await scanOffers({
        getLogs: async (from, to) => {
          requests++;
          if (to - from + 1n > cap) throw new Error("block range too large");
          const ids = [];
          for (const [block, id] of events) {
            if (block >= from && block <= to && block <= latest - lag)
              ids.push(id);
          }
          return ids;
        },
        progress,
        latest,
        floor: -1n,
        overlapBudget: OVERLAP_BUDGET,
        totalBudget: REQUEST_BUDGET,
        isAborted: () => false,
        onChunk: (next, ids) => ids.forEach((id) => found.add(id)),
      });
      assert.ok(progress.cursor <= latest);
      assert.ok(progress.rescanned <= progress.cursor);
      // Nothing counts as read twice until it is SECOND_READ_DEPTH deep.
      assert.ok(
        progress.rescanned <= latest - SECOND_READ_DEPTH ||
          progress.rescanned === -1n
      );
    }
    return { progress, found, head, requests };
  })();
}

const spread = (n, every) =>
  new Map(
    Array.from({ length: n }, (_, i) => [BigInt(i * every + 3), `id${i}`])
  );

// Normal RPC: a long history in one poll, then one request per phase.
{
  const events = spread(30, 997);
  const r = await simulate({
    events,
    cap: 100_000n,
    blocksPerPoll: 30_000n,
    polls: 3,
  });
  assert.equal(r.found.size, 30);
  assert.equal(r.progress.cursor, r.head);
}

// A 1-block cap still reaches the head.
{
  const events = new Map([
    [5n, "a"],
    [40n, "b"],
    [79n, "c"],
  ]);
  const r = await simulate({ events, cap: 1n, blocksPerPoll: 12n, polls: 12 });
  assert.equal(r.progress.cursor, r.head);
  assert.deepEqual([...r.found].sort(), ["a", "b", "c"]);
}

// Logs a node lagging up to SECOND_READ_DEPTH blocks hid on the first read
// are found by the second read, under a normal RPC, a 10-block cap and a
// 1-block cap, whether polls run several times per block or blocks come fast.
// [advance, polls]: enough polls for the head to pass block 330
const schedules = {
  "3 polls per block": [(i) => (i % 3 === 2 ? 1n : 0n), 1000],
  "1 block per poll": [() => 1n, 340],
  "5 blocks per poll": [() => 5n, 70],
};
for (const cap of [100_000n, 10n, 1n]) {
  for (const lag of [1n, 3n, 6n, SECOND_READ_DEPTH]) {
    for (const [name, [advance, polls]] of Object.entries(schedules)) {
      const events = spread(40, 7); // a log every 7 blocks up to block ~276
      const r = await simulate({ events, cap, lag, advance, polls });
      assert.ok(r.head > 330n);
      assert.equal(
        r.found.size,
        40,
        `cap ${cap}, lag ${lag}, ${name}: found ${r.found.size}/40`
      );
    }
  }
}

// A catch-up that needs several polls still gives every block a second read
// once it is near the head.
{
  const events = spread(20, 50);
  const r = await simulate({
    events,
    cap: 10n,
    blocksPerPoll: 600n,
    polls: 4,
  });
  assert.ok(r.progress.cursor < r.head, "still catching up");
  // keep polling with the head still
  let progress = r.progress;
  for (let i = 0; i < 40; i++) {
    progress = await scanOffers({
      getLogs: async (from, to) => {
        if (to - from + 1n > 10n) throw new Error("too large");
        return [...events]
          .filter(([b]) => b >= from && b <= to)
          .map(([, id]) => id);
      },
      progress,
      latest: r.head,
      floor: -1n,
      overlapBudget: OVERLAP_BUDGET,
      totalBudget: REQUEST_BUDGET,
      isAborted: () => false,
      onChunk: (_, ids) => ids.forEach((id) => r.found.add(id)),
    });
  }
  assert.equal(progress.cursor, r.head);
  assert.equal(progress.rescanned, r.head - SECOND_READ_DEPTH);
  assert.equal(r.found.size, 20);
}

// A first visit with a long history reports that it is still catching up,
// until the scan reaches the head.
{
  let progress = { cursor: -1n, rescanned: -1n };
  const latest = 2_000_000n; // more than one poll's budget at 10,000 blocks
  const poll = async () => {
    progress = await scanOffers({
      getLogs: async () => [],
      progress,
      latest,
      floor: -1n,
      overlapBudget: OVERLAP_BUDGET,
      totalBudget: REQUEST_BUDGET,
      isAborted: () => false,
      onChunk: () => {},
    });
  };
  await poll();
  assert.equal(isCatchingUp(progress, latest), true);
  for (let i = 0; i < 10 && isCatchingUp(progress, latest); i++) await poll();
  assert.equal(isCatchingUp(progress, latest), false);
}

// An aborted run stops reading at once.
{
  let calls = 0;
  const out = await scanOffers({
    getLogs: async () => {
      calls++;
      return [];
    },
    progress: { cursor: 0n, rescanned: 0n },
    latest: 100_000n, // several requests at START_RANGE
    floor: -1n,
    overlapBudget: OVERLAP_BUDGET,
    totalBudget: REQUEST_BUDGET,
    isAborted: () => calls >= 2,
    onChunk: () => {},
  });
  assert.equal(calls, 2);
  assert.ok(out.cursor < 100_000n);
}

// A single block the RPC still refuses is a real error.
await assert.rejects(
  scanOffers({
    getLogs: async () => {
      throw new Error("down");
    },
    progress: { cursor: 0n, rescanned: 0n },
    latest: 5n,
    floor: -1n,
    overlapBudget: OVERLAP_BUDGET,
    totalBudget: REQUEST_BUDGET,
    isAborted: () => false,
    onChunk: () => {},
  })
);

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

// Request counts. One poll's scan against an RPC that takes up to `cap`
// blocks per request; returns the progress and every range asked for.
async function onePoll(progress, latest, cap) {
  const calls = [];
  const next = await scanOffers({
    getLogs: async (from, to) => {
      calls.push([from, to]);
      if (to - from + 1n > cap) throw new Error("block range too large");
      return [];
    },
    progress,
    latest,
    floor: -1n,
    overlapBudget: OVERLAP_BUDGET,
    totalBudget: REQUEST_BUDGET,
    isAborted: () => false,
    onChunk: () => {},
  });
  return { next, calls };
}

// A caught-up poll costs one second read and one new read.
{
  const { calls } = await onePoll(
    { cursor: 1000n, rescanned: 1000n - 20n },
    1010n,
    100_000n
  );
  assert.equal(calls.length, 2);
}

// Second reads stay within RESCAN_BLOCKS of the cursor: a scan that has never
// read anything twice doesn't re-read the whole history.
{
  const { calls } = await onePoll(
    { cursor: 100_000n, rescanned: -1n },
    100_000n,
    100_000n
  );
  assert.ok(calls.length > 0);
  for (const [from] of calls) assert.ok(from > 100_000n - RESCAN_BLOCKS - 1n);
}

// Second reads use at most the overlap budget, so new blocks still advance
// under a 1-block cap with more blocks owed a second read than the budget.
{
  const { next } = await onePoll(
    { cursor: 1000n, rescanned: 1000n - RESCAN_BLOCKS },
    1100n,
    1n
  );
  // OVERLAP_BUDGET second reads (after six refused tries, halving from the
  // 64 blocks owed to 1), then new blocks with the rest of REQUEST_BUDGET
  assert.equal(next.rescanned, 1000n - RESCAN_BLOCKS + BigInt(OVERLAP_BUDGET));
  assert.equal(
    next.cursor,
    1000n + BigInt(REQUEST_BUDGET - OVERLAP_BUDGET - 6)
  );
}

// A poll after a failed one starts at START_RANGE again: the range halved
// while the RPC refused requests isn't carried into the next poll.
{
  const latest = 1_000_000n;
  const failed = await onePoll({ cursor: 0n, rescanned: 0n }, latest, 1n);
  const [from, to] = failed.calls.at(-1);
  assert.equal(to - from + 1n, 1n); // halved down to one block
  const { cursor } = failed.next;
  const { calls } = await onePoll(failed.next, latest, 100_000n);
  assert.deepEqual(
    calls.find(([from]) => from === cursor + 1n),
    [cursor + 1n, cursor + START_RANGE]
  );
}

// readIncomingOffers: one poll with storage, reads and abort faked.
const WALLET = "0x00000000000000000000000000000000000000aa";
const HOLDER = "0x00000000000000000000000000000000000000bb";
const NOBODY = "0x0000000000000000000000000000000000000000";
function offerSource({
  chainId,
  latest,
  events = new Map(),
  pending = () => NOBODY,
  cap = 100_000n,
  store,
  aborted = () => false,
  restarts = false,
}) {
  const reads = [];
  let getLogsCalls = 0;
  const source = {
    chainId,
    wallet: WALLET,
    deployBlock: 1n,
    restarts,
    latest,
    load: () => parseStoredScan(store.raw),
    store: (scan) => {
      store.raw = JSON.stringify(scan);
      store.writes++;
    },
    getLogs: async (from, to) => {
      getLogsCalls++;
      if (to - from + 1n > cap) throw new Error("block range too large");
      return [...events]
        .filter(([block]) => block >= from && block <= to)
        .map(([, id]) => id);
    },
    readPending: async (tokenId, blockNumber) => {
      reads.push(blockNumber);
      return pending(tokenId, blockNumber);
    },
    readOwner: async () => HOLDER,
    signal: {
      get aborted() {
        return aborted(getLogsCalls);
      },
    },
  };
  return { source, reads };
}
const newStore = () => ({ raw: null, writes: 0 });

// An offer is listed with its holder, read at the head.
{
  const store = newStore();
  const { source, reads } = offerSource({
    chainId: 101,
    latest: 500n,
    events: new Map([[100n, "30000000001"]]),
    pending: () => WALLET,
    store,
  });
  const out = await readIncomingOffers(source);
  assert.deepEqual(out.offers, [{ tokenId: 30000000001n, from: HOLDER }]);
  assert.equal(out.block, 500n);
  assert.equal(out.catchingUp, false);
  assert.deepEqual(reads, [500n]);
  // Later reads in this tab, the accept/cancel check included, stay at or
  // after the block these offers were read at.
  assert.equal(seenBlock(101), 500n);
}

// Offers are listed by token id, whatever order their logs came in.
{
  const store = newStore();
  const { source } = offerSource({
    chainId: 109,
    latest: 500n,
    events: new Map([
      [100n, "30000000009"],
      [200n, "30000000002"],
    ]),
    pending: () => WALLET,
    store,
  });
  const out = await readIncomingOffers(source);
  assert.deepEqual(
    out.offers.map((o) => o.tokenId),
    [30000000002n, 30000000009n]
  );
}

// Reads stay at the highest block this tab has seen, above a lagging head.
{
  noteSeenBlock(102, 520n);
  const store = newStore();
  const { source, reads } = offerSource({
    chainId: 102,
    latest: 500n,
    events: new Map([[100n, "30000000001"]]),
    pending: () => WALLET,
    store,
  });
  const out = await readIncomingOffers(source);
  assert.equal(out.block, 520n);
  assert.deepEqual(reads, [520n]);
}

// A run React Query replaced saves nothing, reads nothing and returns nothing,
// even with a saved candidate to check.
{
  const store = newStore();
  store.raw = JSON.stringify({
    cursor: "500",
    rescanned: "500",
    tokenIds: ["30000000001"],
    closedAt: {},
  });
  const { source, reads } = offerSource({
    chainId: 103,
    latest: 500n,
    events: new Map([[100n, "30000000001"]]),
    pending: () => WALLET,
    store,
    aborted: () => true,
  });
  const out = await readIncomingOffers(source);
  assert.deepEqual(out.offers, []);
  assert.equal(store.writes, 0);
  assert.deepEqual(reads, []);
  assert.equal(seenBlock(103), 0n);
}
// Aborted once its first chunk is saved: that save stays, nothing after it.
{
  const store = newStore();
  const { source } = offerSource({
    chainId: 104,
    latest: 500_000n,
    store,
    aborted: () => store.writes > 0,
  });
  await readIncomingOffers(source);
  assert.equal(store.writes, 1);
  assert.equal(JSON.parse(store.raw).cursor, "10000");
}

// A closed offer is re-checked until the close is RESCAN_BLOCKS deep: a reorg
// that undoes the close inside the window lists it again without a new log.
{
  const store = newStore();
  const id = "30000000001";
  let open = true;
  const poll = async (latest) => {
    const { source } = offerSource({
      chainId: 105,
      latest,
      events: new Map([[100n, id]]),
      pending: () => (open ? WALLET : NOBODY),
      store,
    });
    return readIncomingOffers(source);
  };
  assert.equal((await poll(500n)).offers.length, 1);
  open = false;
  assert.equal((await poll(510n)).offers.length, 0);
  assert.deepEqual(JSON.parse(store.raw).tokenIds, [id]);
  assert.deepEqual(JSON.parse(store.raw).closedAt, { [id]: "510" });
  open = true; // reorged back
  assert.equal((await poll(520n)).offers.length, 1);
  assert.deepEqual(JSON.parse(store.raw).closedAt, {});
  open = false;
  await poll(530n);
  await poll(530n + RESCAN_BLOCKS);
  assert.deepEqual(JSON.parse(store.raw).tokenIds, [id]);
  await poll(531n + RESCAN_BLOCKS);
  assert.deepEqual(JSON.parse(store.raw).tokenIds, []);
}

// With a 1-block cap and more blocks owed a second read than the overlap
// budget, a poll still advances the cursor.
{
  const store = newStore();
  store.raw = JSON.stringify({
    cursor: "1000",
    rescanned: String(1000n - RESCAN_BLOCKS),
    range: "1", // saved by an earlier version; ignored and not saved again
    tokenIds: [],
    closedAt: {},
  });
  const { source } = offerSource({
    chainId: 106,
    latest: 1100n,
    cap: 1n,
    store,
  });
  const out = await readIncomingOffers(source);
  assert.equal(out.catchingUp, true);
  // OVERLAP_BUDGET second reads (after six refused tries, halving from the
  // 64 blocks owed to 1), then new blocks with the rest of REQUEST_BUDGET
  const saved = JSON.parse(store.raw);
  assert.equal("range" in saved, false);
  assert.equal(
    saved.rescanned,
    String(1000n - RESCAN_BLOCKS + BigInt(OVERLAP_BUDGET))
  );
  assert.equal(
    saved.cursor,
    String(1000n + BigInt(REQUEST_BUDGET - OVERLAP_BUDGET - 6))
  );
}

// A saved cursor past the head is a lagging node: the scan and the seen block
// are kept. A local chain restarts from block 0, so both start over there.
for (const [chainId, restarts, cursor, block] of [
  [107, false, "900", 900n],
  [117, true, "400", 400n],
]) {
  noteSeenBlock(chainId, 900n);
  const store = newStore();
  store.raw = JSON.stringify({
    cursor: "900",
    rescanned: "900",
    tokenIds: [],
    closedAt: {},
  });
  const { source } = offerSource({ chainId, latest: 400n, store, restarts });
  const out = await readIncomingOffers(source);
  assert.equal(JSON.parse(store.raw).cursor, cursor);
  assert.equal(out.block, block);
}

// A local chain restarted below what this tab saw, while the saved scan is
// below the new head (another tab saved it after the restart): the seen
// block and the saved scan are dropped, so the old chain's offers don't show.
{
  noteSeenBlock(127, 900n);
  const store = newStore();
  store.raw = JSON.stringify({
    cursor: "300",
    rescanned: "300",
    tokenIds: ["30000000001"],
    closedAt: {},
  });
  const { source } = offerSource({
    chainId: 127,
    latest: 400n,
    store,
    restarts: true,
    pending: () => WALLET,
  });
  const out = await readIncomingOffers(source);
  assert.deepEqual(out.offers, []);
  assert.equal(out.block, 400n);
  assert.deepEqual(JSON.parse(store.raw).tokenIds, []);
}
// Not on a public chain: there it is a lagging node, and nothing is dropped.
{
  noteSeenBlock(128, 900n);
  const store = newStore();
  store.raw = JSON.stringify({
    cursor: "300",
    rescanned: "300",
    tokenIds: ["30000000001"],
    closedAt: {},
  });
  const { source } = offerSource({
    chainId: 128,
    latest: 400n,
    store,
    pending: () => WALLET,
  });
  const out = await readIncomingOffers(source);
  assert.equal(out.block, 900n);
  assert.equal(out.offers.length, 1);
}

// The saved cursor alone past the head of a local chain (no block seen in
// this tab, e.g. after a reload) is a restart too: the old chain's scan and
// offers are dropped.
{
  const store = newStore();
  store.raw = JSON.stringify({
    cursor: "900",
    rescanned: "900",
    tokenIds: ["30000000001"],
    closedAt: {},
  });
  const { source } = offerSource({
    chainId: 137,
    latest: 400n,
    store,
    restarts: true,
    pending: () => WALLET,
  });
  const out = await readIncomingOffers(source);
  assert.deepEqual(out.offers, []);
  assert.equal(out.block, 400n);
  assert.deepEqual(JSON.parse(store.raw).tokenIds, []);
  assert.equal(JSON.parse(store.raw).cursor, "400");
}

// Scan storage: kept in memory too, so a browser that blocks storage still
// keeps its place, and memory wins over an older stored copy.
{
  const scan = (cursor) => ({
    cursor,
    rescanned: cursor,
    tokenIds: [],
    closedAt: {},
  });
  // No storage at all
  storeScan("scan:none", scan("100"));
  assert.deepEqual(loadScan("scan:none"), scan("100"));
  // Storage that throws (blocked)
  const blocked = () => {
    throw new Error("blocked");
  };
  globalThis.window = { localStorage: { getItem: blocked, setItem: blocked } };
  storeScan("scan:blocked", scan("200"));
  assert.deepEqual(loadScan("scan:blocked"), scan("200"));
  // Storage holding an older copy, and a write that fails (quota)
  globalThis.window = {
    localStorage: {
      getItem: (key) =>
        key === "scan:quota" ? JSON.stringify(scan("50")) : null,
      setItem: blocked,
    },
  };
  assert.deepEqual(loadScan("scan:quota"), scan("50"));
  storeScan("scan:quota", scan("300"));
  assert.deepEqual(loadScan("scan:quota"), scan("300"));
  delete globalThis.window;
}

// A failed candidate read rejects the poll (React Query keeps the last
// offers and retries); the offer is not marked closed or dropped.
{
  const store = newStore();
  store.raw = JSON.stringify({
    cursor: "500",
    rescanned: "500",
    tokenIds: ["30000000001"],
    closedAt: {},
  });
  const { source } = offerSource({ chainId: 147, latest: 500n, store });
  source.readPending = async () => {
    throw new Error("header not found");
  };
  await assert.rejects(readIncomingOffers(source), /header not found/);
  const saved = JSON.parse(store.raw);
  assert.deepEqual(saved.tokenIds, ["30000000001"]);
  assert.deepEqual(saved.closedAt, {});
}

// Candidates are read at most CANDIDATE_READS at a time, all at one block.
{
  const store = newStore();
  const ids = Array.from({ length: 30 }, (_, i) =>
    String(30000000100n + BigInt(i))
  );
  store.raw = JSON.stringify({
    cursor: "500",
    rescanned: "500",
    tokenIds: ids,
    closedAt: {},
  });
  const { source } = offerSource({ chainId: 157, latest: 500n, store });
  let inFlight = 0;
  let most = 0;
  const blocks = new Set();
  const track = (result) => async (_, block) => {
    blocks.add(block);
    most = Math.max(most, ++inFlight);
    await new Promise((resolve) => setTimeout(resolve, 2));
    inFlight--;
    return result;
  };
  source.readPending = track(WALLET);
  source.readOwner = track(HOLDER);
  const out = await readIncomingOffers(source);
  assert.equal(out.offers.length, 30);
  assert.ok(most <= CANDIDATE_READS, `most ${most}`);
  // and the limit itself stays small, whatever the constant is set to
  assert.ok(most <= 6, `most ${most}`);
  assert.ok(most > 1, "reads run in parallel");
  assert.deepEqual([...blocks], [500n]);
}
// After a failure no new task starts.
{
  let started = 0;
  await assert.rejects(
    forEachLimited([1, 2, 3, 4, 5, 6, 7, 8], 2, async (n) => {
      started++;
      await new Promise((resolve) => setTimeout(resolve, 1));
      if (n === 1) throw new Error("boom");
    }),
    /boom/
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(started <= 3, `started ${started}`);
}

// A later offer doesn't inherit an earlier offer's close marker: closed at
// 100, offered again at 135, cancelled at 160. A reorg that then undoes the
// cancel must still list the offer at 170, without a new offer log.
{
  const id = "30000000001";
  const store = newStore();
  store.raw = JSON.stringify({
    cursor: "100",
    rescanned: "100",
    tokenIds: [id],
    closedAt: { [id]: "100" },
  });
  let reorged = false;
  const poll = (latest) => {
    const { source } = offerSource({
      chainId: 167,
      latest,
      events: new Map([[135n, id]]),
      pending: (_, block) =>
        (block >= 135n && block < 160n) || reorged ? WALLET : NOBODY,
      store,
    });
    return readIncomingOffers(source);
  };
  assert.equal((await poll(160n)).offers.length, 0);
  assert.equal((await poll(166n)).offers.length, 0);
  reorged = true;
  assert.equal((await poll(170n)).offers.length, 1);
}

// A run aborted during its candidate reads stops reading and records nothing.
{
  const store = newStore();
  const ids = Array.from({ length: 20 }, (_, i) =>
    String(30000000200n + BigInt(i))
  );
  store.raw = JSON.stringify({
    cursor: "500",
    rescanned: "500",
    tokenIds: ids,
    closedAt: {},
  });
  let reads = 0;
  const { source } = offerSource({
    chainId: 177,
    latest: 500n,
    store,
    aborted: () => reads >= 3,
  });
  source.readPending = async () => {
    reads++;
    return WALLET;
  };
  const out = await readIncomingOffers(source);
  assert.deepEqual(out.offers, []);
  assert.ok(reads < ids.length, `reads ${reads}`);
  assert.equal(seenBlock(177), 0n);
}

// The check before accept or cancel: the offer must still be the one confirmed.
{
  const reads = [];
  const check = (expected, pendingNow, ownerNow) =>
    offerStillMatches({
      chainId: 108,
      tokenId: 1n,
      expected,
      latest: 700n,
      readPending: async (_, block) => {
        reads.push(["pending", block]);
        return pendingNow;
      },
      readOwner: async (_, block) => {
        reads.push(["owner", block]);
        return ownerNow;
      },
    });
  const BOB = "0x00000000000000000000000000000000000000cc";
  // accept: same recipient and holder
  assert.equal(
    await check({ pending: WALLET, owner: HOLDER }, WALLET, HOLDER),
    true
  );
  // replaced by an offer to someone else
  assert.equal(
    await check({ pending: WALLET, owner: HOLDER }, BOB, HOLDER),
    false
  );
  // the same recipient, but the profile moved to another holder who offered it
  assert.equal(
    await check({ pending: WALLET, owner: HOLDER }, WALLET, BOB),
    false
  );
  // cancel checks the recipient only
  reads.length = 0;
  assert.equal(await check({ pending: BOB }, BOB, HOLDER), true);
  assert.deepEqual(reads, [["pending", 700n]]);
  // case doesn't matter
  assert.equal(
    await check(
      { pending: WALLET.toUpperCase().replace("0X", "0x") },
      WALLET,
      HOLDER
    ),
    true
  );
  // the block it checked at becomes this tab's floor, so a later check on a
  // node behind can't validate an offer replaced since
  await offerStillMatches({
    chainId: 158,
    tokenId: 1n,
    expected: { pending: WALLET },
    latest: 800n,
    readPending: async () => WALLET,
    readOwner: async () => HOLDER,
  });
  assert.equal(seenBlock(158), 800n);
  const later = [];
  await offerStillMatches({
    chainId: 158,
    tokenId: 1n,
    expected: { pending: WALLET },
    latest: 790n,
    readPending: async (_, block) => {
      later.push(block);
      return WALLET;
    },
    readOwner: async () => HOLDER,
  });
  assert.deepEqual(later, [800n]);
  // a failed read rejects (the caller then refuses to send, with its cause)
  await assert.rejects(
    offerStillMatches({
      chainId: 108,
      tokenId: 1n,
      expected: { pending: WALLET, owner: HOLDER },
      latest: 700n,
      readPending: async () => {
        throw new Error("header not found");
      },
      readOwner: async () => HOLDER,
    }),
    /header not found/
  );
  await assert.rejects(
    offerStillMatches({
      chainId: 108,
      tokenId: 1n,
      expected: { pending: WALLET, owner: HOLDER },
      latest: 700n,
      readPending: async () => WALLET,
      readOwner: async () => {
        throw new Error("timeout");
      },
    }),
    /timeout/
  );
  // read at the highest block seen
  noteSeenBlock(108, 750n);
  reads.length = 0;
  await check({ pending: WALLET, owner: HOLDER }, WALLET, HOLDER);
  assert.deepEqual(reads, [
    ["pending", 750n],
    ["owner", 750n],
  ]);
}

// An offer accepted here stays hidden until the offers are read at or after
// the accept's block; a later offer of the same profile shows again.
{
  const offers = [
    { tokenId: 1n, from: HOLDER },
    { tokenId: 2n, from: HOLDER },
  ];
  const acceptedAt = new Map([[1n, 100n]]);
  const ids = (readAt) =>
    visibleOffers(offers, readAt, acceptedAt).map((o) => o.tokenId);
  assert.deepEqual(ids(99n), [2n]);
  assert.deepEqual(ids(100n), [1n, 2n]);
  assert.deepEqual(ids(150n), [1n, 2n]);
}

// Only the latest attempt goes on: a newer one or a cancel (reset) ends it.
{
  const attempts = latestAttempt();
  const first = attempts.start();
  assert.equal(first(), true);
  const second = attempts.start();
  assert.equal(first(), false);
  assert.equal(second(), true);
  attempts.cancel();
  assert.equal(second(), false);
  const third = attempts.start();
  assert.equal(third(), true);
  // separate trackers don't interfere
  const other = latestAttempt();
  other.start();
  other.cancel();
  assert.equal(third(), true);
}

console.log("profileOffers: all checks passed");
