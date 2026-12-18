// The offers scan's bookkeeping, as pure functions so check:offers can test them

/**
 * Blocks before the cursor that each poll re-reads, newest first, with part of
 * its budget. A load-balanced RPC can answer `getLogs` from a node behind the
 * head without an error, and a shallow reorg can move a log or undo a close;
 * re-reading the newest blocks covers both.
 */
export const RESCAN_BLOCKS = 64n;

/** What the offers scan keeps per device. Blocks and ids are decimal strings. */
export interface StoredScan {
  /** Highest block scanned */
  cursor: string;
  /** Token ids to check: open offers, plus closed ones still in `closedAt` */
  tokenIds: string[];
  /**
   * Block each closed offer was first read as closed at. It is kept and
   * re-checked until that block is RESCAN_BLOCKS deep, since a reorg can undo
   * the close without a new offer log for the scan to find.
   */
  closedAt: Record<string, string>;
}

const digits = (value: unknown): value is string =>
  typeof value === "string" && /^\d+$/.test(value);

/** The stored scan, or null when missing or not in the expected shape. */
export function parseStoredScan(raw: string | null): StoredScan | null {
  if (!raw) return null;
  try {
    const scan = JSON.parse(raw) as StoredScan;
    if (
      !scan ||
      !digits(scan.cursor) ||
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

/** Where a poll's overlap starts: RESCAN_BLOCKS back from the highest scanned. */
export function scanStart(seen: bigint, floor: bigint): bigint {
  return max(seen - RESCAN_BLOCKS, floor);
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
