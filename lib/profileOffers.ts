// The offers scan's bookkeeping, kept out of React so check:offers can test it

import { readKey, writeKey } from "./storage";

/**
 * How far below the cursor blocks are owed a second read. A load-balanced RPC
 * can answer `getLogs` from a node behind the head without an error, and a
 * shallow reorg can move a log or undo a close; a second read once the block
 * is SECOND_READ_DEPTH deep covers both. Also how long a closed offer is
 * re-checked.
 */
export const RESCAN_BLOCKS = 64n;

/**
 * A block counts as read twice only once it is this far below the head, so
 * for a node lagging up to this many blocks (or a reorg that shallow) the
 * second read can't miss what the first missed, however soon the next poll
 * runs: focus, retries and refreshes can run scans seconds apart, inside one
 * block. A node further behind that answers without an error can still hide
 * an offer.
 */
export const SECOND_READ_DEPTH = 12n;

/** The first `getLogs` range tried; it halves while the RPC rejects it. */
export const START_RANGE = 10_000n;

/** What the offers scan keeps per device. Blocks and ids are decimal strings. */
export interface StoredScan {
  /** Highest block scanned */
  cursor: string;
  /** Blocks up to here have been read twice (or are older than the window) */
  rescanned: string;
  /** The last `getLogs` range the RPC accepted */
  range: string;
  /** Token ids to check: open offers, plus closed ones still in `closedAt` */
  tokenIds: string[];
  /**
   * Block each closed offer was first read as closed at. It is kept and
   * re-checked until that block is RESCAN_BLOCKS deep, since a reorg can undo
   * the close without a new offer log for the scan to find.
   */
  closedAt: Record<string, string>;
}

/**
 * The scans in memory too, for a browser that blocks storage: without them
 * every poll would start again at the deploy block and could never catch up.
 */
const memoryScans = new Map<string, string>();

/** The scan stored under `key`, or null. */
export function loadScan(key: string): StoredScan | null {
  // Memory first: it is never older than what this tab stored, and a write to
  // storage can fail (quota) while reads still return an older value.
  return parseStoredScan(memoryScans.get(key) ?? readKey(key));
}

/** Stores the scan in memory and, where the browser allows, in storage. */
export function storeScan(key: string, scan: StoredScan): void {
  const raw = JSON.stringify(scan);
  memoryScans.set(key, raw);
  writeKey(key, raw);
}

const digits = (value: unknown): value is string =>
  typeof value === "string" && /^\d+$/.test(value);
/** A block number, or -1: the block before a deploy block of 0 (local Anvil). */
const block = (value: unknown): value is string =>
  typeof value === "string" && /^(-1|\d+)$/.test(value);

/** The stored scan, or null when missing or not in the expected shape. */
export function parseStoredScan(raw: string | null): StoredScan | null {
  if (!raw) return null;
  try {
    const scan = JSON.parse(raw) as StoredScan;
    if (
      !scan ||
      !block(scan.cursor) ||
      !block(scan.rescanned) ||
      !digits(scan.range) ||
      scan.range === "0" ||
      !Array.isArray(scan.tokenIds) ||
      !scan.tokenIds.every(digits) ||
      typeof scan.closedAt !== "object" ||
      scan.closedAt === null ||
      !Object.entries(scan.closedAt).every(
        ([id, block]) => digits(id) && digits(block)
      )
    ) {
      return null;
    }
    return scan;
  } catch {
    return null;
  }
}

const max = (...values: bigint[]) => values.reduce((a, b) => (a > b ? a : b));
const min = (...values: bigint[]) => values.reduce((a, b) => (a < b ? a : b));

/**
 * The highest block this tab has seen per chain: a receipt, or a block offers
 * were read at. Offer reads never go below it, so a node behind it fails the
 * read instead of answering from before what this tab already saw.
 */
const seenBlocks = new Map<number, bigint>();

/** The highest block this tab has seen on `chainId`, or 0. */
export function seenBlock(chainId: number): bigint {
  return seenBlocks.get(chainId) ?? 0n;
}

/** Records a block this tab has seen on `chainId`; never lowers it. */
export function noteSeenBlock(chainId: number, block: bigint): void {
  seenBlocks.set(chainId, max(block, seenBlock(chainId)));
}

/** Forgets what was seen on `chainId`, for a restarted local chain. */
export function forgetSeenBlocks(chainId: number): void {
  seenBlocks.delete(chainId);
}

/**
 * Whether the scan hasn't reached the head yet, as on a first visit with a
 * long history: offers in blocks not read yet can't be listed, so the UI says
 * it is still checking instead of showing nothing.
 */
export function isCatchingUp(progress: ScanProgress, latest: bigint): boolean {
  return progress.cursor < latest;
}

/** Where a poll's scan stands; kept per device between polls. */
export interface ScanProgress {
  /** Highest block read once */
  cursor: bigint;
  /** Blocks up to here have been read twice (or are older than the window) */
  rescanned: bigint;
  /** The last `getLogs` range the RPC accepted */
  range: bigint;
}

export interface ScanOptions {
  /** Offered token ids in `[from, to]`; rejects when the RPC refuses the range */
  getLogs: (from: bigint, to: bigint) => Promise<readonly string[]>;
  progress: ScanProgress;
  /** The head block */
  latest: bigint;
  /** The block before the deploy block */
  floor: bigint;
  /** Successful second reads per poll */
  overlapBudget: number;
  /** Requests per poll, failed ones included */
  totalBudget: number;
  isAborted: () => boolean;
  /** After each successful read: the progress so far and the ids it found */
  onChunk: (progress: ScanProgress, tokenIds: readonly string[]) => void;
}

/**
 * One poll of the offers scan.
 *
 * First the second reads: blocks read once but not yet twice, within
 * RESCAN_BLOCKS of the cursor and at least SECOND_READ_DEPTH below the head,
 * oldest first, up to `overlapBudget` successful reads. They come first so a
 * long catch-up can't skip them, and they are remembered across polls, so a
 * tight range cap can't leave a gap.
 *
 * Then new blocks, oldest first, with the rest of `totalBudget`. When the
 * second reads use their whole budget, the new-block reads that follow can't
 * outrun them by more than the window, so the blocks still owed a second read
 * stay within RESCAN_BLOCKS.
 *
 * A rejected range halves and is retried; the range that worked is kept, and
 * each poll first tries twice it, so a cap that was only a transient failure
 * is outgrown. A single block still failing is a real error and is thrown.
 */
export async function scanOffers({
  getLogs,
  progress,
  latest,
  floor,
  overlapBudget,
  totalBudget,
  isAborted,
  onChunk,
}: ScanOptions): Promise<ScanProgress> {
  let { cursor, rescanned } = progress;
  let size = max(min(progress.range * 2n, START_RANGE), 1n);
  let requests = 0;
  const now = (): ScanProgress => ({ cursor, rescanned, range: size });

  /** Reads `(from, to]`; returns after `budget` successful reads at most. */
  const read = async (
    from: bigint,
    to: bigint,
    budget: number,
    onRead: (end: bigint) => void
  ) => {
    let low = from;
    let reads = 0;
    while (
      low < to &&
      reads < budget &&
      requests < totalBudget &&
      !isAborted()
    ) {
      requests++;
      const end = min(low + size, to);
      let ids: readonly string[];
      try {
        ids = await getLogs(low + 1n, end);
      } catch (error) {
        if (low + 1n === end) throw error;
        size = (end - low) / 2n;
        continue;
      }
      reads++;
      low = end;
      onRead(end);
      onChunk(now(), ids);
    }
  };

  await read(
    max(rescanned, cursor - RESCAN_BLOCKS, floor),
    min(cursor, latest - SECOND_READ_DEPTH),
    overlapBudget,
    (end) => {
      rescanned = end;
    }
  );
  await read(cursor, latest, totalBudget, (end) => {
    cursor = end;
  });
  return now();
}

/**
 * The block the offers are read at: the highest one already seen (head, saved
 * cursor, scan cursor, a receipt). A node behind it fails the read, so the
 * next poll retries instead of answering from before an offer or an accept.
 */
export function readBlock(...seen: bigint[]): bigint {
  return max(...seen);
}

/**
 * What to do with a candidate after its read: `open` lists it; a closed one is
 * kept, with the block it was first read closed at, until that block is
 * RESCAN_BLOCKS deep, then dropped.
 */
export function settle(
  closedSince: string | undefined,
  isOpen: boolean,
  blockNumber: bigint
): { status: "open" } | { status: "keep"; since: string } | { status: "drop" } {
  if (isOpen) return { status: "open" };
  const since = closedSince === undefined ? blockNumber : BigInt(closedSince);
  return blockNumber - since > RESCAN_BLOCKS
    ? { status: "drop" }
    : { status: "keep", since: since.toString() };
}

type Address = `0x${string}`;

const sameAddress = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase();

/** `getLogs` requests per poll; a longer history is read over several polls. */
export const REQUEST_BUDGET = 50;
/** Of those, at most this many successful second reads, so new blocks advance too. */
export const OVERLAP_BUDGET = 25;

/** Candidates checked at once; a long list of offers mustn't flood the RPC. */
export const CANDIDATE_READS = 6;

/**
 * Runs `task` on every item, at most `limit` at a time. Rejects on the first
 * failure, after which no new task starts.
 */
export async function forEachLimited<T>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<void>
): Promise<void> {
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < items.length) {
      const item = items[next++];
      try {
        await task(item);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker)
  );
}

/** A profile token offered to the connected wallet and still open. */
export interface ProfileOffer {
  tokenId: bigint;
  /** The wallet holding the profile, which made the offer */
  from: Address;
}

/** The open offers and the block they were read at. */
export interface ProfileOffers {
  offers: ProfileOffer[];
  /** The block the offers were read at */
  block: bigint;
  /** The scan hasn't reached the head yet, so more offers may still show up */
  catchingUp: boolean;
}

/** What one poll of the incoming offers reads from and writes to. */
export interface OfferSource {
  chainId: number;
  wallet: Address;
  deployBlock: bigint;
  /** A local chain, which restarts from block 0 */
  restarts: boolean;
  /** The head block */
  latest: bigint;
  load: () => StoredScan | null;
  store: (scan: StoredScan) => void;
  /** Ids of profiles offered to `wallet` in `[from, to]` */
  getLogs: ScanOptions["getLogs"];
  readPending: (tokenId: bigint, blockNumber: bigint) => Promise<Address>;
  readOwner: (tokenId: bigint, blockNumber: bigint) => Promise<Address>;
  /** Set once React Query has replaced or dropped this run */
  signal: { readonly aborted: boolean };
}

/**
 * One poll of the profile offers waiting for `wallet` to accept. Every
 * `ProfileTransferOffered` log to the wallet is read from the deploy block on
 * (the contract keeps no per-recipient list), then each token's
 * `pendingProfileTransfer` is checked, since an offer can have been accepted,
 * cancelled, replaced or burned since. The scanned range, the open offers and
 * recently closed ones are stored, so later polls read only new blocks plus a
 * short overlap; a long history is read over several polls.
 *
 * Any failed read (a `getLogs` the RPC still refuses at one block, or a
 * candidate's read) rejects the poll rather than returning a partial list:
 * React Query keeps showing the last offers and retries, progress saved so
 * far stays, and an accept re-checks its offer on chain before sending. So a
 * failing `getLogs` doesn't re-check stored candidates on its own; a closed
 * offer can stay listed until the RPC recovers, but can't be accepted.
 */
export async function readIncomingOffers(
  source: OfferSource
): Promise<ProfileOffers> {
  const { chainId, wallet, latest, signal } = source;
  const none: ProfileOffers = { offers: [], block: 0n, catchingUp: false };
  // A cursor or seen block past the head is an RPC node a block or two
  // behind: the scan state is kept (reads below then fail until it catches
  // up). Only a local chain, which restarts from block 0, starts over: its
  // seen blocks and saved scan are dropped and it is read again. A restarted
  // local chain that has already grown past the saved cursor isn't detected
  // (its contracts redeploy at the same addresses, so the key is the same);
  // clear site data after restarting Anvil in that case. Public chains don't
  // restart.
  const saved = source.load();
  const restarted =
    source.restarts &&
    (seenBlock(chainId) > latest ||
      (saved !== null && BigInt(saved.cursor) > latest));
  if (restarted) forgetSeenBlocks(chainId);
  const stored = restarted ? null : saved;
  const candidates = new Set(stored?.tokenIds ?? []);
  const closedAt = { ...stored?.closedAt };
  const floor = source.deployBlock - 1n;
  let progress: ScanProgress = stored
    ? {
        cursor: BigInt(stored.cursor),
        rescanned: BigInt(stored.rescanned),
        range: BigInt(stored.range),
      }
    : { cursor: floor, rescanned: floor, range: START_RANGE };

  // A run React Query has replaced (or dropped) saves nothing, so it can't
  // overwrite the newer run's progress with older state.
  const save = () => {
    if (signal.aborted) return;
    source.store({
      cursor: progress.cursor.toString(),
      rescanned: progress.rescanned.toString(),
      range: progress.range.toString(),
      tokenIds: [...candidates],
      closedAt,
    });
  };

  // Past the budget it goes on at the next poll.
  progress = await scanOffers({
    getLogs: source.getLogs,
    progress,
    latest,
    floor,
    overlapBudget: OVERLAP_BUDGET,
    totalBudget: REQUEST_BUDGET,
    isAborted: () => signal.aborted,
    onChunk: (next, tokenIds) => {
      progress = next;
      for (const id of tokenIds) {
        candidates.add(id);
        // An offer log starts this token's window over: a close marker from
        // an earlier offer must not make a later one drop out early.
        delete closedAt[id];
      }
      save();
    },
  });
  save();

  // React Query drops an aborted run's result, so skip its reads.
  if (signal.aborted || progress.cursor < 0n) return none;

  // Ids whose offer log is past the cursor are found by a later poll.
  const blockNumber = readBlock(latest, progress.cursor, seenBlock(chainId));
  const offers: ProfileOffer[] = [];
  await forEachLimited([...candidates], CANDIDATE_READS, async (id) => {
    // A replaced run reads no more candidates and changes nothing.
    if (signal.aborted) return;
    const tokenId = BigInt(id);
    // Accept, cancel and burn all clear the pending recipient, so an open
    // offer means the token still exists and ownerOf can't revert.
    const isOpen = sameAddress(
      await source.readPending(tokenId, blockNumber),
      wallet
    );
    if (signal.aborted) return;
    const next = settle(closedAt[id], isOpen, blockNumber);
    if (next.status === "keep") {
      closedAt[id] = next.since;
      return;
    }
    delete closedAt[id];
    if (next.status === "drop") {
      candidates.delete(id);
      return;
    }
    offers.push({
      tokenId,
      from: await source.readOwner(tokenId, blockNumber),
    });
  });
  if (signal.aborted) return none;
  offers.sort((a, b) => (a.tokenId < b.tokenId ? -1 : 1));

  // A closed offer is dropped once its close is past the reorg window;
  // offering it again emits a new log, which a later scan finds.
  save();
  // Later reads in this tab, including the accept/cancel check, stay at or
  // after the block these offers were read at.
  noteSeenBlock(chainId, blockNumber);
  return {
    offers,
    block: blockNumber,
    catchingUp: isCatchingUp(progress, latest),
  };
}

/** The offer the user confirmed: its recipient and, for accept, its holder. */
export interface ExpectedOffer {
  pending: Address;
  owner?: Address;
}

/**
 * Whether the offer the user confirmed is still the one on chain, read at the
 * highest block this tab has seen on `chainId` (so a node behind it fails
 * rather than reporting a change that is only its lag). Read errors reject.
 */
export async function offerStillMatches({
  chainId,
  tokenId,
  expected,
  latest,
  readPending,
  readOwner,
}: {
  chainId: number;
  tokenId: bigint;
  expected: ExpectedOffer;
  latest: bigint;
  readPending: OfferSource["readPending"];
  readOwner: OfferSource["readOwner"];
}): Promise<boolean> {
  const blockNumber = readBlock(latest, seenBlock(chainId));
  const pending = await readPending(tokenId, blockNumber);
  // A node answered at this block, so later reads in this tab (the next
  // check included) never go below it.
  noteSeenBlock(chainId, blockNumber);
  if (!sameAddress(pending, expected.pending)) return false;
  // An open offer means the token exists, so ownerOf can't revert here.
  if (!expected.owner) return true;
  return sameAddress(await readOwner(tokenId, blockNumber), expected.owner);
}

/**
 * The offers to list: one accepted here stays hidden until the offers are read
 * at or after the accept's block. Such a read can't show it open again, while
 * a later offer of the same profile still shows.
 */
export function visibleOffers(
  offers: readonly ProfileOffer[],
  readAt: bigint,
  acceptedAt: ReadonlyMap<bigint, bigint>
): ProfileOffer[] {
  return offers.filter((offer) => {
    const block = acceptedAt.get(offer.tokenId);
    return block === undefined || readAt >= block;
  });
}

/**
 * Tracks the latest of a series of async attempts. `start()` begins one and
 * returns a check that stays true only while no newer attempt has started and
 * `cancel()` hasn't been called since, so an attempt that was reset or
 * superseded stops before its side effects (a wallet prompt, state updates).
 */
export function latestAttempt() {
  let current = 0;
  return {
    start(): () => boolean {
      const mine = ++current;
      return () => current === mine;
    },
    cancel(): void {
      current++;
    },
  };
}
