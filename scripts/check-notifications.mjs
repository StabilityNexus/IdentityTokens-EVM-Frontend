// Self-check for lib/notifications.ts — run with `npm run check:notifications`.
import assert from "node:assert/strict";
import {
  MAX_STORED,
  bellItems,
  capStored,
  classify,
  describe,
  fromAttestations,
  gapItem,
  isOfferRow,
  isShown,
  keepNewest,
  leavesGap,
  limitOfferRows,
  loadState,
  OFFER_ROWS,
  mergeItems,
  movesProfile,
  rowSenderName,
  saveState,
  scanLogs,
  senderContracts,
  senderName,
  sendersByToken,
  staleReads,
  storageKey,
  touchesWallet,
  unreadCount,
} from "../lib/notifications.ts";
import { formatTokenId } from "../lib/tokenId.ts";

const ME = "0x00000000000000000000000000000000000000aa";
const ALICE = "0x00000000000000000000000000000000000000bb";
const BOB = "0x00000000000000000000000000000000000000cc";
const MINE = 20000000001n;
const ATTESTED = 20000000002n;
const OTHER = 20000000009n;
// Profile ids carry type 2 (pf-…)
const PROFILE = 30000000001n;

const ctx = {
  wallet: ME,
  rootId: 10000000001n,
  myTokens: new Set([String(MINE)]),
  attestedTokens: new Set([String(ATTESTED)]),
};
const disconnected = { myTokens: new Set(), attestedTokens: new Set() };

let logIndex = 0;
const log = (eventName, args) => ({
  eventName,
  args,
  blockNumber: 1n,
  transactionHash: "0x01",
  logIndex: logIndex++,
});
const kind = (l, c = ctx) => classify(l, c)?.kind ?? null;
const transfer = (tokenId, from, to) =>
  log("TokenTransferred", { tokenId, from, to });

// Each kind; the wallet's own actions never notify.
assert.equal(kind(transfer(OTHER, ALICE, ME)), "received");
assert.equal(kind(transfer(MINE, ME, ALICE)), null);
assert.equal(kind(transfer(ATTESTED, ALICE, BOB)), "attestedMoved");
assert.equal(kind(transfer(OTHER, ALICE, BOB)), null);
assert.equal(
  kind(log("TokenFlagged", { tokenId: MINE, flagger: ALICE, flagCount: 2n })),
  "flagged"
);
assert.equal(
  kind(log("TokenFlagged", { tokenId: OTHER, flagger: ALICE, flagCount: 2n })),
  null
);
assert.equal(
  kind(log("TokenAutoFlagged", { tokenId: MINE, reason: "x" })),
  "autoFlagged"
);
// Attestations come from contract state, not logs.
assert.equal(
  kind(
    log("AttestationGiven", {
      attesterRootId: 1n,
      tokenId: MINE,
      expiresAt: 9n,
    })
  ),
  null
);
assert.equal(kind(log("DevFeeSet", { devFee: 50n })), "devFee");

// Profile offers: the recipient hears of offers and withdrawals by others.
const offer = (eventName, from, to) =>
  log(eventName, { tokenId: PROFILE, from, to });
assert.equal(
  kind(offer("ProfileTransferOffered", ALICE, ME)),
  "profileOffered"
);
assert.equal(
  kind(offer("ProfileTransferCancelled", ALICE, ME)),
  "profileOfferWithdrawn"
);
// The row names the sender, not the recipient
assert.equal(
  classify(offer("ProfileTransferOffered", ALICE, ME), ctx).actor,
  ALICE
);
assert.equal(
  classify(offer("ProfileTransferCancelled", ALICE, ME), ctx).actor,
  ALICE
);
// Checksummed addresses in a log still match the wallet
const upper = (a) => `0x${a.slice(2).toUpperCase()}`;
const mixed = offer("ProfileTransferOffered", upper(ALICE), upper(ME));
assert.equal(kind(mixed), "profileOffered");
assert.equal(classify(mixed, ctx).actor, ALICE);
assert.equal(kind(offer("ProfileTransferOffered", ME, ALICE)), null);
assert.equal(
  kind(offer("ProfileTransferOffered", ME, ME)),
  null,
  "not to oneself"
);
assert.equal(kind(offer("ProfileTransferCancelled", ME, ALICE)), null);
assert.equal(kind(offer("ProfileTransferOffered", ALICE, BOB)), null);
// A profile moves on the recipient's accept: the old holder is told, and the
// recipient's own accept is kept only to date its hold, never listed.
assert.equal(kind(transfer(PROFILE, ME, ALICE)), "offerAccepted");
assert.equal(classify(transfer(PROFILE, ME, ALICE), ctx).actor, ALICE);
const accepted = classify(transfer(PROFILE, ALICE, ME), ctx);
assert.equal(accepted.kind, "accepted");
assert.equal(isShown(accepted), false);
assert.equal(isShown({ id: "r", kind: "received", at: 0 }), true);
assert.equal(kind(transfer(PROFILE, ALICE, BOB)), null);
// A profile the wallet attests still reports moving between two others.
assert.equal(
  kind(transfer(PROFILE, ALICE, BOB), {
    ...ctx,
    attestedTokens: new Set([String(PROFILE)]),
  }),
  "attestedMoved"
);
// A profile minted or burned refreshes profile reads too (hasProfile).
assert.equal(
  movesProfile(log("TokenBurned", { tokenId: PROFILE, rootId: 1n })),
  true
);
assert.equal(
  movesProfile(
    log("TokenCreated", {
      tokenId: PROFILE,
      rootId: ctx.rootId,
      tokenName: "Profile",
      tokenType: "PROFILE",
    })
  ),
  true
);
assert.equal(
  movesProfile(log("TokenBurned", { tokenId: OTHER, rootId: 1n })),
  false
);
// A token minted under the wallet's identity elsewhere touches it; one
// minted under another identity doesn't.
assert.equal(
  touchesWallet(
    log("TokenCreated", { tokenId: PROFILE, rootId: ctx.rootId }),
    ctx
  ),
  true
);
assert.equal(
  touchesWallet(log("TokenCreated", { tokenId: PROFILE, rootId: 5n }), ctx),
  false
);
// The wallet's own outgoing move touches it even after its holdings stop
// listing the token.
assert.equal(
  touchesWallet(transfer(PROFILE, ME, ALICE), {
    ...ctx,
    myTokens: new Set(),
  }),
  true
);

// So does a burn of a token minted under its identity.
assert.equal(
  touchesWallet(log("TokenBurned", { tokenId: PROFILE, rootId: ctx.rootId }), {
    ...ctx,
    myTokens: new Set(),
  }),
  true
);
assert.equal(
  touchesWallet(log("TokenBurned", { tokenId: PROFILE, rootId: 5n }), {
    ...ctx,
    myTokens: new Set(),
  }),
  false
);

// Each token's newest received/accepted marker survives a flood of newer rows.
{
  const marker = { id: "m", kind: "accepted", at: 1, tokenId: "777" };
  const older = { id: "m0", kind: "accepted", at: 0, tokenId: "777" };
  const flood = Array.from({ length: MAX_STORED + 20 }, (_, i) => ({
    id: `o${i}`,
    kind: "profileOffered",
    at: 1000 - i,
    tokenId: "888",
  }));
  const kept = capStored([...flood, marker, older], (item) => item);
  assert.equal(kept.length, MAX_STORED + 1);
  assert.ok(kept.includes(marker));
  assert.ok(!kept.includes(older), "only the newest marker per token");
  // Within the cap nothing extra is added.
  assert.equal(capStored([marker, older], (item) => item).length, 2);
}

// Items at the same time: the later block, then the later log, comes first.
{
  const at = 100;
  const sorted = mergeItems([
    { id: "0x1:0", kind: "profileOfferWithdrawn", at, block: "5" },
    { id: "0x2:3", kind: "profileOffered", at, block: "5" },
    { id: "0x3:0", kind: "profileOffered", at, block: "4" },
    { id: "0x4:1", kind: "devFee", at: 101 },
  ]);
  assert.deepEqual(
    sorted.map((i) => i.id),
    ["0x4:1", "0x2:3", "0x1:0", "0x3:0"]
  );
}

// A blockless item (gap marker, attestation) in the same second goes after the
// log items, whatever the input order, so the comparator stays consistent.
{
  const at = 100;
  const rows = [
    { id: "0x3:0", kind: "profileOffered", at, block: "4" },
    { id: "gap-1", kind: "gap", at },
    { id: "0x5:0", kind: "profileOffered", at, block: "5" },
  ];
  for (const order of [
    [0, 1, 2],
    [2, 1, 0],
    [1, 0, 2],
    [1, 2, 0],
  ]) {
    assert.deepEqual(
      mergeItems(order.map((i) => rows[i])).map((i) => i.id),
      ["0x5:0", "0x3:0", "gap-1"]
    );
  }
}
// Among blockless items in the same second, the id decides, after every log
// item, whatever the input order.
for (const order of [
  ["gap:9", "att:1", "0x2:0"],
  ["0x2:0", "gap:9", "att:1"],
  ["att:1", "0x2:0", "gap:9"],
]) {
  const rows = {
    "gap:9": { id: "gap:9", kind: "gap", at: 7 },
    "att:1": { id: "att:1", kind: "attested", at: 7 },
    "0x2:0": { id: "0x2:0", kind: "received", at: 7, block: "3" },
  };
  assert.deepEqual(
    mergeItems(order.map((id) => rows[id])).map((i) => i.id),
    ["0x2:0", "att:1", "gap:9"]
  );
}

// A kind this build doesn't know (a newer build's row) is skipped.
assert.equal(isShown({ id: "u", kind: "someFutureKind", at: 0 }), false);
// Profile offers and moves refresh profile reads; other tokens' moves and
// flags don't.
assert.equal(movesProfile(transfer(PROFILE, ALICE, BOB)), true);
// A burn seen only as the ERC-721 Transfer to the zero address
const ZERO = "0x0000000000000000000000000000000000000000";
assert.equal(
  movesProfile(log("Transfer", { tokenId: PROFILE, from: ME, to: ZERO })),
  true
);
assert.equal(
  movesProfile(log("Transfer", { tokenId: OTHER, from: ME, to: ZERO })),
  false
);
assert.equal(
  movesProfile(log("Transfer", { tokenId: PROFILE, from: ME, to: ALICE })),
  false
);
assert.equal(movesProfile(offer("ProfileTransferCancelled", ALICE, ME)), true);
assert.equal(movesProfile(transfer(OTHER, ALICE, ME)), false);
assert.equal(
  movesProfile(log("TokenFlagged", { tokenId: PROFILE, flagger: ALICE })),
  false
);

// Disconnected: only the global notices.
assert.equal(
  kind(log("DevFeeReceiverSet", { receiver: BOB }), disconnected),
  "devFeeReceiver"
);
assert.equal(kind(transfer(OTHER, ALICE, ME), disconnected), null);

// Checksummed addresses from the RPC still match the lowercased wallet.
const checksummed = "0x00000000000000000000000000000000000000AA";
assert.equal(kind(transfer(MINE, checksummed, ALICE)), null);

// Which logs make the wallet's reads stale.
assert.equal(touchesWallet(transfer(OTHER, ALICE, ME), ctx), true);
assert.equal(touchesWallet(transfer(ATTESTED, ALICE, BOB), ctx), true);
assert.equal(
  touchesWallet(
    log("AttestationGiven", { attesterRootId: ctx.rootId, tokenId: OTHER }),
    ctx
  ),
  true
);
assert.equal(touchesWallet(transfer(OTHER, ALICE, BOB), ctx), false);
// An offer to the wallet changes its offers list.
assert.equal(
  touchesWallet(
    log("ProfileTransferOffered", { tokenId: PROFILE, from: ALICE, to: ME }),
    ctx
  ),
  true
);
assert.equal(touchesWallet(log("DevFeeSet", { devFee: 1n }), ctx), false);
assert.equal(touchesWallet(transfer(OTHER, ALICE, ME), disconnected), false);

// Attestations: one item each, plus one per revocation.
const attestation = (timestamp, revokedAt) => ({
  attestation: {
    attesterTokenId: 1n,
    attesterAddress: ALICE,
    timestamp,
    revokedAt,
    expiresAt: 0n,
  },
  displayName: "Alice",
  tokenId: MINE,
  tokenName: "GitHub",
});
const kindsAt = (items) => items.map((i) => [i.kind, i.at]);
assert.deepEqual(
  kindsAt(fromAttestations([attestation(10n, 0n), attestation(20n, 30n)], [])),
  [
    ["attested", 10],
    ["attested", 20],
    ["revoked", 30],
  ]
);
// A received token's attestations from before the wallet held it are dropped.
const received = {
  id: "r",
  kind: "received",
  at: 25,
  tokenId: String(MINE),
};
assert.deepEqual(
  kindsAt(
    fromAttestations([attestation(10n, 0n), attestation(20n, 30n)], [received])
  ),
  [["revoked", 30]]
);

// An accepted profile's earlier attestations are dropped the same way.
assert.deepEqual(
  kindsAt(
    fromAttestations(
      [attestation(10n, 0n), attestation(20n, 30n)],
      [{ ...received, kind: "accepted" }]
    )
  ),
  [["revoked", 30]]
);

// Newest first, one per id; unread counts items after lastReadAt.
const items = mergeItems(
  [
    { id: "a", kind: "devFee", at: 5 },
    { id: "b", kind: "devFee", at: 9 },
  ],
  [
    { id: "a", kind: "devFee", at: 5 },
    { id: "c", kind: "devFee", at: 7 },
  ]
);
assert.deepEqual(
  items.map((i) => i.id),
  ["b", "c", "a"]
);
assert.equal(unreadCount(items, 6), 2);
assert.equal(unreadCount(items, null), 0, "no baseline yet");

// scanLogs against an RPC that rejects ranges over 10 blocks.
const calls = [];
const rpc = async (from, to) => {
  calls.push([from, to]);
  if (to - from + 1n > 10n) throw new Error("block range too large");
  return [Number(from)];
};
// Halving starts from the range actually sent, so no request repeats; logs
// come back oldest first.
let result = await scanLogs(rpc, 0n, 39n, { range: 10_000n, budget: 50 });
assert.equal(result.skippedTo, null);
assert.deepEqual(calls, [
  [0n, 39n],
  [20n, 39n],
  [30n, 39n],
  [20n, 29n],
  [10n, 19n],
  [0n, 9n],
]);
assert.deepEqual(result.logs, [0, 10, 20, 30]);
// A short budget keeps the newest blocks.
calls.length = 0;
result = await scanLogs(rpc, 0n, 99n, { range: 10n, budget: 3 });
assert.equal(result.skippedTo, 69n);
assert.deepEqual(calls, [
  [90n, 99n],
  [80n, 89n],
  [70n, 79n],
]);
assert.deepEqual(result.logs, [70, 80, 90]);
// An error that isn't about the range fails a 2-block poll in 2 requests.
calls.length = 0;
const down = async (from, to) => {
  calls.push([from, to]);
  throw new Error("down");
};
await assert.rejects(scanLogs(down, 10n, 11n, { range: 10_000n, budget: 50 }));
assert.deepEqual(calls, [
  [10n, 11n],
  [11n, 11n],
]);

// saveState merges with what another tab stored.
const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  },
};
saveState("k", {
  cursor: "100",
  lastReadAt: 50,
  items: [{ id: "x", kind: "devFee", at: 40 }],
});
const merged = saveState("k", {
  cursor: "90",
  lastReadAt: 30,
  items: [{ id: "y", kind: "devFee", at: 60 }],
});
assert.equal(merged.cursor, "100", "cursor never moves back");
assert.equal(merged.lastReadAt, 50, "read state never moves back");
assert.deepEqual(
  merged.items.map((i) => i.id),
  ["y", "x"]
);

// Across scans too, stored rows are capped at MAX_STORED, and a token's newest
// received/accepted row outlives the cap (it dates the wallet's hold).
{
  saveState("cap", {
    items: [{ id: "0x1:0", kind: "received", tokenId: "7", at: 1 }],
  });
  const newer = Array.from({ length: MAX_STORED + 20 }, (_, i) => ({
    id: `0x${(i + 2).toString(16)}:0`,
    kind: "devFee",
    at: i + 2,
  }));
  const capped = saveState("cap", { items: newer });
  assert.equal(capped.items.length, MAX_STORED + 1);
  assert.equal(capped.items[0].at, MAX_STORED + 21);
  assert.equal(capped.items[MAX_STORED - 1].at, 22);
  assert.equal(capped.items.at(-1).id, "0x1:0");
  assert.equal(JSON.parse(store.get("cap")).items.length, MAX_STORED + 1);
}

// The bell's storage key: v2, lowercase addresses, "none" without a wallet.
assert.equal(
  storageKey(11155111, "0xABCdef", "0xAA00BB"),
  "dit:notifications:v2:11155111:0xabcdef:0xaa00bb"
);
assert.equal(
  storageKey(1, "0xAB", undefined),
  "dit:notifications:v2:1:0xab:none"
);

// Remaining ties are settled by id, so the order doesn't depend on input order.
for (const input of [
  ["b", "a"],
  ["a", "b"],
]) {
  assert.deepEqual(
    mergeItems(input.map((id) => ({ id, kind: "gap", at: 5 }))).map(
      (i) => i.id
    ),
    ["a", "b"]
  );
}
assert.deepEqual(
  mergeItems([
    { id: "0xb:1", kind: "received", at: 5, block: "9" },
    { id: "0xa:1", kind: "received", at: 5, block: "9" },
  ]).map((i) => i.id),
  ["0xa:1", "0xb:1"]
);

// Which reads a scan makes stale: the wallet's when a log touches it (first
// scan included: a transfer can land between the wallet's reads and the
// scan), and profile reads when that log also moves a profile.
{
  const offered = offer("ProfileTransferOffered", ALICE, ME);
  assert.deepEqual(staleReads([offered], ctx), { wallet: true, profile: true });
  assert.deepEqual(staleReads([transfer(OTHER, ALICE, ME)], ctx), {
    wallet: true,
    profile: false,
  });
  assert.deepEqual(staleReads([transfer(MINE, ME, ALICE)], ctx), {
    wallet: true,
    profile: false,
  });
  assert.deepEqual(staleReads([transfer(OTHER, ALICE, BOB)], ctx), {
    wallet: false,
    profile: false,
  });
  // A profile moving or offered between two other wallets changes none of
  // this wallet's reads.
  assert.deepEqual(staleReads([transfer(PROFILE, ALICE, BOB)], ctx), {
    wallet: false,
    profile: false,
  });
  assert.deepEqual(
    staleReads([offer("ProfileTransferOffered", ALICE, BOB)], ctx),
    { wallet: false, profile: false }
  );
}

// A scan stores the newest MAX_STORED rows, still oldest first, so a first
// scan over a long history keeps its latest activity.
{
  const classified = Array.from({ length: MAX_STORED + 50 }, (_, i) => ({
    log: i,
    item: { id: `0x${i.toString(16)}:0`, kind: "attestedMoved", at: i },
  }));
  const kept = keepNewest(classified).map((entry) => entry.log);
  assert.equal(kept.length, MAX_STORED);
  assert.equal(kept[0], 50);
  assert.equal(kept.at(-1), MAX_STORED + 49);
  // Re-offer withdrawals are dropped before the cap.
  const reoffer = [
    {
      log: "w",
      item: { id: "0xa:0", kind: "profileOfferWithdrawn", tokenId: "1" },
    },
    { log: "o", item: { id: "0xa:1", kind: "profileOffered", tokenId: "1" } },
  ];
  assert.deepEqual(
    keepNewest(reoffer).map((entry) => entry.log),
    ["o"]
  );
}

// The bell lists only the kinds it shows.
assert.deepEqual(
  bellItems(
    [
      { id: "0x1:0", kind: "received", at: 3 },
      { id: "0x2:0", kind: "accepted", at: 2 },
      { id: "0x3:0", kind: "fromANewerBuild", at: 1 },
    ],
    [{ id: "att:1", kind: "attested", at: 4 }]
  ).map((item) => item.id),
  ["att:1", "0x1:0"]
);

// The dating rows kept beyond the cap are bounded too: tokens pushed to the
// wallet without limit can't grow storage, rows or timestamp reads.
{
  const received = Array.from({ length: 2000 }, (_, i) => ({
    id: `0x${(i + 1).toString(16)}:0`,
    kind: "received",
    tokenId: String(20000000100n + BigInt(i)),
    at: 2000 - i, // newest first
  }));
  const capped = capStored(received, (item) => item);
  assert.equal(capped.length, 2 * MAX_STORED);
  assert.equal(capped[0].at, 2000);
  assert.equal(capped.at(-1).at, 2000 - 2 * MAX_STORED + 1);
  // and through saveState
  delete globalThis.window;
  const saved = saveState("many", { items: received });
  assert.equal(saved.items.length, 2 * MAX_STORED);
}

// A browser that blocks storage keeps the state in memory, so the next scan
// isn't a first scan again; a failed write doesn't lose newer items either.
{
  const blocked = () => {
    throw new Error("blocked");
  };
  globalThis.window = { localStorage: { getItem: blocked, setItem: blocked } };
  assert.equal(loadState("blocked").cursor, null);
  saveState("blocked", {
    cursor: "500",
    items: [{ id: "0x1:0", kind: "devFee", at: 1 }],
  });
  assert.equal(loadState("blocked").cursor, "500");
  assert.equal(loadState("blocked").items.length, 1);
  // Storage holding an older copy that a later write couldn't replace
  globalThis.window = {
    localStorage: {
      getItem: (k) =>
        k === "quota"
          ? JSON.stringify({
              cursor: "50",
              lastReadAt: null,
              items: [{ id: "0xa:0", kind: "devFee", at: 1 }],
            })
          : null,
      setItem: blocked,
    },
  };
  saveState("quota", {
    cursor: "100",
    items: [{ id: "0xb:0", kind: "devFee", at: 2 }],
  });
  const state = loadState("quota");
  assert.equal(state.cursor, "100");
  assert.deepEqual(
    state.items.map((i) => i.id),
    ["0xb:0", "0xa:0"]
  );
  delete globalThis.window;
}

// Re-offering to the same wallet emits a withdrawal and then the offer in one
// transaction: only the offer, the newer row, is kept, so the open offer
// doesn't read as withdrawn. An offer then a cancel in one transaction (a
// contract wallet) keeps the withdrawal.
{
  const scan = (...rows) =>
    keepNewest(
      rows.map(([id, kind]) => ({ item: { id, kind, tokenId: "1" } }))
    ).map((entry) => entry.item.id);
  assert.deepEqual(
    scan(["0xa:0", "profileOfferWithdrawn"], ["0xa:1", "profileOffered"]),
    ["0xa:1"]
  );
  assert.deepEqual(
    scan(["0xa:1", "profileOffered"], ["0xa:2", "profileOfferWithdrawn"]),
    ["0xa:2"]
  );
}

// A stored row whose block isn't a number is skipped, not thrown on.
{
  const row = (id, block) => ({ id, kind: "devFee", at: 1, block });
  const bad = JSON.stringify({ items: [row("0x1:0", "x")] });
  globalThis.window = { localStorage: { getItem: () => bad, setItem() {} } };
  assert.deepEqual(saveState("bad", { items: [row("0x2:0", "5")] }).items, [
    row("0x2:0", "5"),
  ]);
  delete globalThis.window;
}

// Two tabs: this tab's memory holds an older state than the storage another
// tab wrote since; loading gives the newer cursor, read time and all items.
{
  const store2 = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => store2.get(k) ?? null,
      setItem: (k, v) => store2.set(k, v),
    },
  };
  saveState("tabs", {
    cursor: "100",
    items: [{ id: "0x1:0", kind: "devFee", at: 1 }],
  });
  store2.set(
    "tabs",
    JSON.stringify({
      cursor: "200",
      lastReadAt: 7,
      items: [
        { id: "0x2:0", kind: "devFee", at: 2 },
        { id: "0x1:0", kind: "devFee", at: 1 },
      ],
    })
  );
  const state = loadState("tabs");
  assert.equal(state.cursor, "200");
  assert.equal(state.lastReadAt, 7);
  assert.deepEqual(
    state.items.map((i) => i.id),
    ["0x2:0", "0x1:0"]
  );
  delete globalThis.window;
}

// Offer and withdrawal rows take at most OFFER_ROWS of the capped history,
// one row per token, so 150 of them leave this flag in place.
{
  const flagged = { id: "0x1:0", kind: "flagged", tokenId: "5", at: 1 };
  const offers = Array.from({ length: 150 }, (_, i) => ({
    id: `0x${(i + 2).toString(16)}:0`,
    kind: i % 2 ? "profileOffered" : "profileOfferWithdrawn",
    tokenId: String(30000000000n + BigInt(i % 40)),
    at: i + 2,
  }));
  globalThis.window = undefined;
  const saved = saveState("crowd", { items: [flagged, ...offers] });
  assert.ok(
    saved.items.some((i) => i.id === "0x1:0"),
    "flag kept"
  );
  const offerRows = saved.items.filter((i) => i.kind !== "flagged");
  assert.equal(offerRows.length, OFFER_ROWS);
  assert.equal(new Set(offerRows.map((i) => i.tokenId)).size, OFFER_ROWS);
  // the newest row per token is the one kept
  assert.equal(offerRows[0].at, 151);
  assert.deepEqual(
    limitOfferRows(
      [
        { kind: "profileOffered", tokenId: "1" },
        { kind: "profileOfferWithdrawn", tokenId: "1" },
        { kind: "received", tokenId: "1" },
      ],
      (i) => i
    ).map((i) => i.kind),
    ["profileOffered", "received"]
  );
  delete globalThis.window;
}

// Once the wallet accepts an offered profile, the offer row goes: the bell
// no longer tells it to accept. An offer made after the accept still shows.
{
  const offered = { id: "0x1:0", kind: "profileOffered", tokenId: "7", at: 1 };
  const accepted = { id: "0x2:0", kind: "accepted", tokenId: "7", at: 2 };
  assert.deepEqual(
    bellItems(limitOfferRows(mergeItems([offered, accepted]), (i) => i)).map(
      (i) => i.id
    ),
    []
  );
  const again = { id: "0x3:0", kind: "profileOffered", tokenId: "7", at: 3 };
  assert.deepEqual(
    limitOfferRows(mergeItems([offered, accepted, again]), (i) => i).map(
      (i) => i.id
    ),
    ["0x3:0", "0x2:0"]
  );
  // and through a scan, oldest first as read
  const scanned = keepNewest([
    { log: "o", item: offered },
    { log: "a", item: accepted },
  ]).map((entry) => entry.log);
  assert.deepEqual(scanned, ["a"]);
}

// Offers flooding one scan can't push a flag out either.
{
  const flagged = {
    log: "flag",
    item: { id: "0x1:0", kind: "flagged", tokenId: "5" },
  };
  const offers = Array.from({ length: 150 }, (_, i) => ({
    log: i,
    item: {
      id: `0x${(i + 2).toString(16)}:0`,
      kind: "profileOffered",
      tokenId: String(30000000000n + BigInt(i)),
    },
  }));
  const kept = keepNewest([flagged, ...offers]).map((entry) => entry.log);
  assert.ok(kept.includes("flag"), "flag kept");
  assert.equal(kept.length, OFFER_ROWS + 1);
}

// An offer stored before a catch-up gap is left out of the bell: its cancel
// may be in the skipped blocks. Offer at 100; the next scan, budget 1, reads
// only 4501-5000, so the cancel at 150 is skipped.
{
  const gapStore = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => gapStore.get(k) ?? null,
      setItem: (k, v) => gapStore.set(k, v),
    },
  };
  const at100 = {
    ...offer("ProfileTransferOffered", ALICE, ME),
    blockNumber: 100n,
  };
  const at150 = {
    ...offer("ProfileTransferCancelled", ALICE, ME),
    blockNumber: 150n,
  };
  const chain = [at100, at150];
  const getLogs = async (from, to) =>
    chain.filter((l) => l.blockNumber >= from && l.blockNumber <= to);
  const stored = (logs) =>
    keepNewest(
      logs.flatMap((l) => {
        const item = classify(l, ctx);
        return item ? [{ log: l, item }] : [];
      })
    ).map(({ log: l, item }) => ({
      ...item,
      at: Number(l.blockNumber),
      block: l.blockNumber.toString(),
    }));
  const first = await scanLogs(getLogs, 0n, 100n, { range: 500n, budget: 50 });
  saveState("gap", { cursor: "100", items: stored(first.logs) });
  const next = await scanLogs(getLogs, 101n, 5000n, { range: 500n, budget: 1 });
  assert.equal(next.skippedTo, 4500n);
  assert.equal(leavesGap(loadState("gap"), next.skippedTo), true);
  assert.equal(next.logs.length, 0, "the cancel is in the skipped blocks");
  const state = saveState("gap", {
    cursor: "5000",
    items: [...stored(next.logs), gapItem(next.skippedTo, 4500)],
  });
  assert.deepEqual(
    bellItems(state.items).map((i) => i.kind),
    ["gap"]
  );
  // An offer after the gap still shows
  const later = {
    ...offer("ProfileTransferOffered", ALICE, ME),
    blockNumber: 4800n,
  };
  assert.deepEqual(
    bellItems([...state.items, ...stored([later])]).map((i) => i.kind),
    ["profileOffered", "gap"]
  );
}

// Moving the key to v2 keeps the v1 read time, so unread rows stay unread,
// and the v1 key stays for a tab or build still on it.
{
  const gapStore = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => gapStore.get(k) ?? null,
      setItem: (k, v) => gapStore.set(k, v),
    },
  };
  const v1 = storageKey(1, ALICE, ME).replace(":v2:", ":v1:");
  const v2 = storageKey(1, ALICE, ME);
  gapStore.set(
    v1,
    JSON.stringify({ cursor: "900", lastReadAt: 50, items: [] })
  );
  const moved = loadState(v2);
  assert.equal(moved.lastReadAt, 50);
  assert.equal(leavesGap(moved, 4500n), true, "a v1 carry-over leaves a gap");
  // A v1 user who closes the panel before the first v2 scan: that read-only
  // save has no cursor, and the v1 key still marks the carry-over
  const early = storageKey(2, ALICE, ME);
  gapStore.set(
    early.replace(":v2:", ":v1:"),
    JSON.stringify({ cursor: "900", lastReadAt: 40, items: [] })
  );
  saveState(early, { lastReadAt: 60 });
  assert.equal(loadState(early).lastReadAt, 60);
  assert.equal(
    leavesGap(loadState(early), 4500n),
    true,
    "closed early: still a carry-over"
  );
  // Once a scan saves a cursor, the mark is gone (and the cursor decides)
  saveState(early, { cursor: "1000" });
  assert.equal(loadState(early).fromV1, undefined);

  // A first visit with no v1 key leaves none, even after the panel closed
  // before its first scan finished
  const fresh = storageKey(1, BOB, ME);
  assert.equal(
    leavesGap(loadState(fresh), 4500n),
    false,
    "a first visit leaves no gap"
  );
  saveState(fresh, { lastReadAt: 50 });
  assert.equal(
    leavesGap(loadState(fresh), 4500n),
    false,
    "closed early: still a first visit"
  );
  assert.equal(moved.cursor, null, "v2 re-reads the history");
  const rows = [
    { id: "0xa:0", kind: "devFee", at: 70 },
    { id: "0xb:0", kind: "devFee", at: 60 },
    { id: "0xc:0", kind: "devFee", at: 40 },
  ];
  const saved = saveState(v2, { cursor: "1000", items: rows });
  assert.ok(
    !("fromV1" in JSON.parse(gapStore.get(v2))),
    "the v1 mark isn't stored"
  );
  assert.equal(unreadCount(bellItems(saved.items), saved.lastReadAt), 2);
  assert.equal(gapStore.has(v1), true, "v1 key kept for a tab still on it");
  // Once v2 exists, v1 isn't read again
  gapStore.set(
    v1,
    JSON.stringify({ cursor: "900", lastReadAt: 999, items: [] })
  );
  assert.equal(loadState(v2).lastReadAt, 50);

  // A v2 write that fails (storage full) leaves v1 in place
  const v1b = storageKey(1, ALICE, BOB).replace(":v2:", ":v1:");
  gapStore.set(
    v1b,
    JSON.stringify({ cursor: "900", lastReadAt: 40, items: [] })
  );
  const setItem = globalThis.window.localStorage.setItem;
  globalThis.window.localStorage.setItem = () => {
    throw new Error("QuotaExceededError");
  };
  try {
    saveState(storageKey(1, ALICE, BOB), { cursor: "1000", items: rows });
  } finally {
    globalThis.window.localStorage.setItem = setItem;
  }
  assert.equal(
    JSON.parse(gapStore.get(v1b)).lastReadAt,
    40,
    "v1 survives a failed write"
  );
}

// A tab's remembered offer row doesn't come back once storage has scanned
// further and dropped it. Tab A stores offer X (cursor 100) and keeps it in
// memory. Tab B, from storage only, later reads X's cancel and 20 newer
// offers (the limit drops X's rows), then accepts one of them (19 left), and
// stores cursor 500. Tab A's next load must not show X again.
{
  const tabStore = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => tabStore.get(k) ?? null,
      setItem: (k, v) => tabStore.set(k, v),
    },
  };
  const X = String(30000000999n);
  const offerRow = (id, tokenId, at) => ({
    id,
    kind: "profileOffered",
    tokenId,
    at,
    block: String(at),
  });
  const first = saveState("offer-tabs", {
    cursor: "100",
    items: [offerRow("0xa0:0", X, 100)],
  });
  assert.ok(
    first.items.some((i) => i.tokenId === X),
    "tab A holds X"
  );
  const newer = Array.from({ length: 20 }, (_, i) =>
    offerRow(`0xb${i}:0`, String(30000000000n + BigInt(i)), 200 + i)
  );
  // Tab B's two scans, each merged into storage with the offer limit: first
  // X's cancel and 20 newer offers, then its accept of one of them. Tab B
  // writes storage directly (its memory isn't tab A's).
  const merge = (rows, more) =>
    limitOfferRows(
      [...rows, ...more].sort((a, b) => b.at - a.at),
      (i) => i
    );
  const scan1 = merge(JSON.parse(tabStore.get("offer-tabs")).items, [
    {
      id: "0xa1:0",
      kind: "profileOfferWithdrawn",
      tokenId: X,
      at: 150,
      block: "150",
    },
    ...newer,
  ]);
  const scan2 = merge(scan1, [
    {
      id: "0xc0:0",
      kind: "accepted",
      tokenId: newer[19].tokenId,
      at: 400,
      block: "400",
    },
  ]);
  const storedByB = { cursor: "500", lastReadAt: null, items: scan2 };
  assert.ok(
    !storedByB.items.some((i) => i.tokenId === X),
    "B dropped X's rows"
  );
  assert.equal(
    storedByB.items.filter((i) => i.kind === "profileOffered").length,
    19
  );
  tabStore.set("offer-tabs", JSON.stringify(storedByB));
  const seenByA = loadState("offer-tabs");
  assert.ok(!seenByA.items.some((i) => i.tokenId === X), "X stays withdrawn");
  assert.equal(seenByA.cursor, "500");

  // A scan that started before tab B moved on can't bring X back either:
  // tab A saves its rows from blocks up to 450 after storage reached 500.
  const scanned = saveState("offer-tabs", {
    cursor: "450",
    items: [
      offerRow("0xa0:0", X, 100),
      {
        id: "0xa1:0",
        kind: "profileOfferWithdrawn",
        tokenId: X,
        at: 150,
        block: "150",
      },
    ],
  });
  assert.ok(
    !scanned.items.some((i) => i.tokenId === X),
    "in-flight scan: X stays out"
  );
  assert.equal(scanned.cursor, "500");
  // At the same cursor too (another tab read the same blocks and dropped it)
  const same = saveState("offer-tabs", {
    cursor: "500",
    items: [offerRow("0xa0:0", X, 100)],
  });
  assert.ok(
    !same.items.some((i) => i.tokenId === X),
    "equal cursor: X stays out"
  );
  // A newer scan's rows are kept
  const newerScan = saveState("offer-tabs", {
    cursor: "600",
    items: [offerRow("0xe0:0", String(30000000777n), 550)],
  });
  assert.ok(
    newerScan.items.some((i) => i.id === "0xe0:0"),
    "newer scan kept"
  );

  // Memory ahead of stale storage (writes failing) decides too. Storage keeps
  // X from cursor 100; memory reads X's cancel and 20 newer offers (the limit
  // drops X's rows), then an accept of one of them (19 left).
  const stuck = new Map([
    [
      "stale",
      JSON.stringify({
        cursor: "100",
        lastReadAt: null,
        items: [offerRow("0xf0:0", X, 100)],
      }),
    ],
  ]);
  globalThis.window = {
    localStorage: {
      getItem: (k) => stuck.get(k) ?? null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    },
  };
  saveState("stale", {
    cursor: "300",
    items: [
      {
        id: "0xf1:0",
        kind: "profileOfferWithdrawn",
        tokenId: X,
        at: 150,
        block: "150",
      },
      ...newer,
    ],
  });
  saveState("stale", {
    cursor: "400",
    items: [
      {
        id: "0xf2:0",
        kind: "accepted",
        tokenId: newer[19].tokenId,
        at: 400,
        block: "400",
      },
    ],
  });
  assert.ok(
    !loadState("stale").items.some((i) => i.tokenId === X),
    "stale storage doesn't restore X"
  );
  globalThis.window = {
    localStorage: {
      getItem: (k) => tabStore.get(k) ?? null,
      setItem: (k, v) => tabStore.set(k, v),
    },
  };

  // Memory ahead of storage (a failed write) still fills in what storage lacks
  saveState("ahead", { cursor: "300", items: [offerRow("0xd0:0", X, 300)] });
  tabStore.set(
    "ahead",
    JSON.stringify({ cursor: "200", lastReadAt: null, items: [] })
  );
  assert.ok(
    loadState("ahead").items.some((i) => i.tokenId === X),
    "memory ahead kept"
  );
}

// The three transfer rows' text
{
  const id = formatTokenId(PROFILE);
  const row = (kind) => ({
    id: "0x9:0",
    kind,
    tokenId: String(PROFILE),
    tokenName: "Profile",
    actor: ALICE,
    actorName: "Alice",
    at: 1,
  });
  assert.equal(
    describe(row("profileOffered")),
    `Profile Transfer by Alice: Profile (${id}). Accept it on Home`
  );
  assert.equal(
    describe(row("profileOfferWithdrawn")),
    `The Profile Transfer of Profile (${id}) from Alice was cancelled`
  );
  assert.equal(
    describe(row("offerAccepted")),
    `Alice accepted your Profile Transfer of Profile (${id})`
  );
}

// The sender's name on an offer or withdrawal row: the offered profile's
// name, else @username, else (undefined) the row keeps the short address.
assert.equal(
  senderName({ name: " Alice Example ", username: "alice" }),
  "Alice Example"
);
assert.equal(senderName({ name: "", username: "alice" }), "@alice");
assert.equal(senderName({ name: " ", username: "" }), undefined);
assert.equal(senderName(undefined), undefined);
{
  const fallback = describe({
    id: "0x9:1",
    kind: "profileOffered",
    tokenId: String(PROFILE),
    actor: ALICE,
    actorName: senderName(undefined),
    at: 1,
  });
  assert.match(fallback, /^Profile Transfer by 0x0000…00bb: /);
}

// A row names the sender only while the profile is still the sender's; once
// it has moved on (and maybe been renamed), the row keeps the address.
assert.equal(
  rowSenderName({ name: "Alice", username: "alice" }, ALICE, ALICE),
  "Alice"
);
assert.equal(
  rowSenderName(
    { name: "Alice" },
    ALICE.toUpperCase().replace("0X", "0x"),
    ALICE
  ),
  "Alice"
);
assert.equal(rowSenderName({ name: "Bob" }, BOB, ALICE), undefined);
assert.equal(rowSenderName({ name: "Alice" }, undefined, ALICE), undefined);

// A failed read in the senders multicall leaves its field undefined.
{
  const reads = [
    { status: "success", result: { name: "Alice", username: "alice" } },
    { status: "success", result: ALICE },
    { status: "failure", error: new Error("burned") },
    { status: "failure", error: new Error("burned") },
  ];
  const byToken = sendersByToken(["7", "8"], reads);
  assert.deepEqual(byToken.get("7"), {
    profile: { name: "Alice", username: "alice" },
    owner: ALICE,
  });
  assert.deepEqual(byToken.get("8"), { profile: undefined, owner: undefined });
  const seven = byToken.get("7");
  assert.equal(rowSenderName(seven.profile, seven.owner, ALICE), "Alice");
  assert.equal(sendersByToken(["7"], undefined).get("7").owner, undefined);
}

// Gap rows: none on a first visit; yes with a saved cursor or after a v1
// carry-over.
assert.equal(leavesGap({ cursor: null }, 4500n), false);
assert.equal(leavesGap({ cursor: null, fromV1: true }, 4500n), true);
assert.equal(leavesGap({ cursor: "100" }, 4500n), true);
assert.equal(leavesGap({ cursor: "100" }, null), false);
assert.equal(gapItem(4500n, 7).id, "gap:4500");
assert.equal(gapItem(4500n, 7).at, 7);

// Which rows get the sender's name: offers and cancels only. An accepted
// profile still carries the sender's own name, so that row keeps the address.
for (const [kind, named] of [
  ["profileOffered", true],
  ["profileOfferWithdrawn", true],
  ["offerAccepted", false],
  ["accepted", false],
  ["received", false],
  ["gap", false],
  ["attested", false],
]) {
  assert.equal(isOfferRow(kind), named, kind);
}

// A first visit whose panel closed before the first scan: that read time
// isn't kept, so the scan's baseline counts the history as read instead of
// all of it reading as unread. After a scan has saved a cursor, closing the
// panel saves its read time.
{
  const firstStore = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => firstStore.get(k) ?? null,
      setItem: (k, v) => firstStore.set(k, v),
    },
  };
  const key = storageKey(3, ALICE, ME);
  saveState(key, { lastReadAt: 0 });
  const history = [1, 2, 3, 4, 5].map((i) => ({
    id: `0x${i}:0`,
    kind: "devFee",
    at: 100 + i,
    block: String(100 + i),
  }));
  const scanned = saveState(key, { cursor: "200", items: history });
  assert.equal(scanned.lastReadAt, null, "the baseline still runs");
  const read = saveState(key, { lastReadAt: 105 });
  assert.equal(read.lastReadAt, 105, "later read times are kept");
  assert.equal(unreadCount(bellItems(read.items), read.lastReadAt), 0);

  // A v1 upgrade carries v1's rows over too, and v1's cursor bounds the gap
  // row: blocks v1 had scanned aren't "couldn't be loaded".
  const v2 = storageKey(4, ALICE, ME);
  firstStore.set(
    v2.replace(":v2:", ":v1:"),
    JSON.stringify({
      cursor: "5000",
      lastReadAt: 50,
      items: [
        { id: "0xr:0", kind: "received", tokenId: "7", actor: BOB, at: 40 },
        {
          id: "0xf:1",
          kind: "flagged",
          tokenId: "7",
          actor: BOB,
          value: "1",
          at: 45,
        },
        { id: "gap:4000", kind: "gap", at: 44 },
      ],
    })
  );
  const upgraded = loadState(v2);
  assert.deepEqual(
    upgraded.items.map((i) => i.id).sort(),
    ["0xf:1", "0xr:0"],
    "v1's rows, not its gap rows"
  );
  // A v1 key with no read time carries nothing over
  const unread = storageKey(5, ALICE, ME);
  firstStore.set(
    unread.replace(":v2:", ":v1:"),
    JSON.stringify({
      cursor: "5000",
      lastReadAt: null,
      items: [{ id: "0xz:0", kind: "devFee", at: 1 }],
    })
  );
  assert.deepEqual(loadState(unread).items, []);
  assert.equal(loadState(unread).fromV1, undefined);
  // A first-visit v2 state (no cursor, no read time) that a v1 tab writes to
  // afterwards still takes v1's read time, and then a read time is kept
  const late = storageKey(6, ALICE, ME);
  saveState(late, { lastReadAt: 10 });
  assert.equal(loadState(late).lastReadAt, null);
  firstStore.set(
    late.replace(":v2:", ":v1:"),
    JSON.stringify({
      cursor: "5000",
      lastReadAt: 50,
      items: [
        { id: "0xr:1", kind: "received", tokenId: "7", actor: BOB, at: 40 },
      ],
    })
  );
  assert.equal(loadState(late).lastReadAt, 50, "v1's read time carries over");
  assert.deepEqual(
    loadState(late).items.map((i) => i.id),
    ["0xr:1"]
  );
  assert.equal(
    saveState(late, { lastReadAt: 60 }).lastReadAt,
    60,
    "no longer a first visit"
  );
  assert.equal(upgraded.lastReadAt, 50);
  assert.equal(leavesGap(upgraded, 4500n), false, "within v1's range");
  assert.equal(leavesGap(upgraded, 5000n), false, "up to v1's cursor");
  assert.equal(leavesGap(upgraded, 6000n), true, "past v1's cursor");
  const firstV2 = saveState(v2, { cursor: "9000", items: [] });
  assert.deepEqual(
    firstV2.items.map((i) => i.id).sort(),
    ["0xf:1", "0xr:0"],
    "v1's rows are kept"
  );
  const raw = JSON.parse(firstStore.get(v2));
  assert.ok(
    !("fromV1" in raw) && !("v1Cursor" in raw),
    "the v1 marks aren't stored"
  );
}

// The newest gap decides which offer rows are left out, even with several
// gaps; an offer at exactly the gap's block is left out too.
{
  const offerAt = (block) => ({
    id: `0x${block}:0`,
    kind: "profileOffered",
    tokenId: String(30000000000n + BigInt(block)),
    actor: ALICE,
    at: block,
    block: String(block),
  });
  const rows = bellItems([
    gapItem(1000n, 1000),
    gapItem(4500n, 4500),
    offerAt(3000),
    offerAt(4500),
    offerAt(4501),
  ]);
  assert.deepEqual(
    rows.filter((r) => r.kind === "profileOffered").map((r) => r.block),
    ["4501"]
  );
  // Only profileOffered rows are left out behind a gap; a withdrawal stays
  const cancelAt3000 = {
    ...offerAt(3000),
    id: "0xc:0",
    kind: "profileOfferWithdrawn",
  };
  assert.ok(
    bellItems([gapItem(4500n, 4500), cancelAt3000]).some(
      (r) => r.id === "0xc:0"
    )
  );
}

// The senders multicall reads back in the order senderContracts builds it.
{
  const PS = "0x00000000000000000000000000000000000000d1";
  const IS = "0x00000000000000000000000000000000000000d2";
  const contracts = senderContracts(["7", "8"], PS, IS, 1);
  const profile = { name: "Alice", username: "alice" };
  const reads = contracts.map((c) =>
    c.functionName === "getProfile"
      ? { status: "success", result: profile }
      : { status: "success", result: ALICE }
  );
  const seven = sendersByToken(["7", "8"], reads).get("7");
  assert.deepEqual(seven, { profile, owner: ALICE });
  assert.equal(contracts[0].address, PS);
  assert.equal(contracts[1].address, IS);
}

console.log("notifications: all checks passed");
