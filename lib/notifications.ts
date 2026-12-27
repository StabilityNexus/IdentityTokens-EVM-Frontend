import { truncateAddress } from "./helpers";
import { formatTokenId, tokenTypeOf } from "./tokenId";
import { readKey, writeKey } from "./storage";
import { IDENTITY_SYSTEM_ABI, PROFILE_SYSTEM_ABI } from "./contracts";
import { TOKEN_TYPE, type TokenAttester } from "./types";

const KINDS = [
  "attested",
  "revoked",
  "received",
  "accepted",
  "profileOffered",
  "profileOfferWithdrawn",
  "offerAccepted",
  "flagged",
  "autoFlagged",
  "attestedMoved",
  "devFee",
  "devFeeReceiver",
  "gap",
] as const;

export type NotificationKind = (typeof KINDS)[number];

const KNOWN_KINDS: ReadonlySet<string> = new Set(KINDS);

/** One row in the bell's panel. Bigints are strings so it round-trips through JSON. */
export interface AppNotification {
  id: string;
  kind: NotificationKind;
  /** Unix seconds, chain time */
  at: number;
  tokenId?: string;
  tokenName?: string;
  /** The wallet that acted, or the new receiver for `devFeeReceiver` */
  actor?: string;
  /** The actor's display name, when the chain gives one */
  actorName?: string;
  /** Flag count, or the new devFee */
  value?: string;
  /** Block of the log behind it, as a decimal string; log items only */
  block?: string;
}

/** The fields of a decoded IdentitySystem log that are read here. */
export interface ContractLog {
  eventName: string;
  args: Record<string, unknown>;
  blockNumber: bigint;
  /** Only some RPCs include it; otherwise the block is fetched */
  blockTimestamp?: bigint;
  transactionHash: `0x${string}`;
  logIndex: number;
}

/** What the connected wallet holds and attests, to tell which logs concern it. */
export interface WalletContext {
  /** Lowercased connected wallet, if any */
  wallet?: string;
  rootId?: bigint;
  /** Token ids the wallet holds */
  myTokens: ReadonlySet<string>;
  /** Token ids the wallet's identity currently attests */
  attestedTokens: ReadonlySet<string>;
}

type PendingNotification = Omit<AppNotification, "at">;

const lower = (value: unknown) => String(value).toLowerCase();

/**
 * The notification a log makes for this wallet, without its time, or null.
 * The wallet's own actions never notify, except the global dev-fee notices,
 * which every viewer gets. Its own profile accept returns an `accepted` item,
 * which is never listed (see `isShown`). Attestations come from contract
 * state instead (see `fromAttestations`), so their logs return null.
 */
export function classify(
  log: ContractLog,
  { wallet, myTokens, attestedTokens }: WalletContext
): PendingNotification | null {
  const id = `${log.transactionHash}:${log.logIndex}`;
  const { args } = log;

  switch (log.eventName) {
    case "DevFeeSet":
      return { id, kind: "devFee", value: String(args.devFee) };
    case "DevFeeReceiverSet":
      return { id, kind: "devFeeReceiver", actor: lower(args.receiver) };
  }

  if (!wallet || args.tokenId === undefined) return null;
  const tokenId = String(args.tokenId);

  switch (log.eventName) {
    case "TokenTransferred": {
      const from = lower(args.from);
      const to = lower(args.to);
      // A profile moves when its recipient accepts the offer: the recipient
      // acted, so the old holder is the one told.
      if (tokenTypeOf(BigInt(tokenId)) === TOKEN_TYPE.PROFILE) {
        if (from === wallet) {
          return { id, kind: "offerAccepted", tokenId, actor: to };
        }
        // The wallet's own accept. Not shown (see `isShown`), but like
        // `received` it marks where the wallet's hold of the token starts.
        if (to === wallet)
          return { id, kind: "accepted", tokenId, actor: from };
      }
      if (from === wallet) return null;
      if (to === wallet) return { id, kind: "received", tokenId, actor: from };
      if (attestedTokens.has(tokenId)) {
        return { id, kind: "attestedMoved", tokenId, actor: to };
      }
      return null;
    }
    case "ProfileTransferOffered":
    case "ProfileTransferCancelled": {
      const from = lower(args.from);
      if (lower(args.to) !== wallet || from === wallet) return null;
      return {
        id,
        kind:
          log.eventName === "ProfileTransferOffered"
            ? "profileOffered"
            : "profileOfferWithdrawn",
        tokenId,
        actor: from,
      };
    }
    case "TokenFlagged": {
      const flagger = lower(args.flagger);
      if (!myTokens.has(tokenId) || flagger === wallet) return null;
      return {
        id,
        kind: "flagged",
        tokenId,
        actor: flagger,
        value: String(args.flagCount),
      };
    }
    case "TokenAutoFlagged":
      return myTokens.has(tokenId)
        ? { id, kind: "autoFlagged", tokenId }
        : null;
  }
  return null;
}

/**
 * Whether a log offers or withdraws a profile, or mints, moves or burns one,
 * so profile reads and offers are stale.
 */
export function movesProfile(log: ContractLog): boolean {
  switch (log.eventName) {
    case "ProfileTransferOffered":
    case "ProfileTransferCancelled":
      return true;
    // A profile minted, moved or burned changes hasProfile and the profile id
    case "TokenCreated":
    case "TokenTransferred":
    case "TokenBurned":
      return (
        log.args.tokenId !== undefined &&
        tokenTypeOf(BigInt(String(log.args.tokenId))) === TOKEN_TYPE.PROFILE
      );
    // A burn's ERC-721 Transfer to the zero address, which is all a wallet
    // that received the profile sees of its own burn once holdings reload
    case "Transfer":
      return (
        log.args.tokenId !== undefined &&
        lower(log.args.to) === "0x0000000000000000000000000000000000000000" &&
        tokenTypeOf(BigInt(String(log.args.tokenId))) === TOKEN_TYPE.PROFILE
      );
  }
  return false;
}

/**
 * Whether a log changes what the wallet holds, attests or has been attested
 * on, offers it a profile or withdraws one (`to` is the wallet), or mints a
 * token under its identity (`rootId`, e.g. from another tab), so the reads
 * behind `WalletContext` and the attestation list are stale.
 */
export function touchesWallet(
  log: ContractLog,
  { wallet, rootId, myTokens, attestedTokens }: WalletContext
): boolean {
  if (!wallet) return false;
  const { args } = log;
  const tokenId = String(args.tokenId);
  return (
    myTokens.has(tokenId) ||
    attestedTokens.has(tokenId) ||
    lower(args.to) === wallet ||
    // Its own outgoing moves too, even once current holdings no longer list
    // the token (they can load after the move).
    lower(args.from) === wallet ||
    (rootId !== undefined &&
      (args.attesterRootId === rootId ||
        // A token minted under its identity, or (for a burn) one it minted;
        // its holdings can reload before the bell sees the event.
        ((log.eventName === "TokenCreated" ||
          log.eventName === "TokenBurned") &&
          args.rootId === rootId)))
  );
}

/**
 * Attestations given and revoked on the wallet's tokens, from contract state.
 * A token's attestations from before a stored `received` or `accepted` item
 * are left out: they happened while someone else held it.
 */
export function fromAttestations(
  attesters: readonly TokenAttester[],
  logItems: readonly AppNotification[]
): AppNotification[] {
  const receivedAt = new Map<string, number>();
  for (const { kind, tokenId, at } of logItems) {
    if (isHoldRow(kind) && tokenId) {
      receivedAt.set(tokenId, Math.max(at, receivedAt.get(tokenId) ?? 0));
    }
  }

  return attesters.flatMap(
    ({ attestation, displayName, tokenId, tokenName }) => {
      const base = {
        tokenId: tokenId.toString(),
        tokenName,
        actor: attestation.attesterAddress.toLowerCase(),
        actorName: displayName,
      };
      const key = `${tokenId}:${attestation.attesterTokenId}:${attestation.timestamp}`;
      const items: AppNotification[] = [
        {
          ...base,
          id: `att:${key}`,
          kind: "attested",
          at: Number(attestation.timestamp),
        },
      ];
      if (attestation.revokedAt > 0n) {
        items.push({
          ...base,
          id: `rev:${key}`,
          kind: "revoked",
          at: Number(attestation.revokedAt),
        });
      }
      const since = receivedAt.get(base.tokenId) ?? 0;
      return items.filter((item) => item.at >= since);
    }
  );
}

interface ScanResult<T> {
  /** Oldest first */
  logs: T[];
  /** The newest block left unread when the request budget ran out, else null */
  skippedTo: bigint | null;
}

/**
 * Reads `[from, to]` newest first, so a short budget keeps the latest
 * activity. A failed request halves its range and retries: RPCs cap
 * `eth_getLogs` anywhere from 10 to 10,000+ blocks, and say so in different
 * words. A single block still failing is a real error and is thrown.
 */
export async function scanLogs<T>(
  getLogs: (from: bigint, to: bigint) => Promise<T[]>,
  from: bigint,
  to: bigint,
  { range, budget }: { range: bigint; budget: number }
): Promise<ScanResult<T>> {
  const chunks: T[][] = [];
  let size = range;
  let end = to;

  for (let requests = 0; end >= from; requests++) {
    if (requests === budget) {
      return { logs: chunks.reverse().flat(), skippedTo: end };
    }
    const start = end - size + 1n > from ? end - size + 1n : from;
    try {
      chunks.push(await getLogs(start, end));
      end = start - 1n;
    } catch (error) {
      if (start === end) throw error;
      size = (end - start + 1n) / 2n;
    }
  }
  return { logs: chunks.reverse().flat(), skippedTo: null };
}

/** An offer or withdrawal row, which the offer-row rules govern. */
export const isOfferRow = (kind: string) =>
  kind === "profileOffered" || kind === "profileOfferWithdrawn";

/** A row that dates the wallet's hold of a token. */
const isHoldRow = (kind: string) => kind === "received" || kind === "accepted";

/**
 * A profile's display name: its name, else @username. Undefined leaves the
 * row on the sender's short address.
 */
export function senderName(
  profile: { name?: string; username?: string } | null | undefined
): string | undefined {
  const name = profile?.name?.trim();
  if (name) return name;
  return profile?.username ? `@${profile.username}` : undefined;
}

/**
 * The sender's name for a row, while the profile offered is still the
 * sender's: its current `owner` is the row's `actor`. Once it has moved on,
 * its name may be another wallet's, so the row keeps the address.
 */
export function rowSenderName(
  profile: ProfileName | null | undefined,
  owner: string | undefined,
  actor: string | undefined
): string | undefined {
  if (!owner || !actor || owner.toLowerCase() !== actor.toLowerCase()) {
    return undefined;
  }
  return senderName(profile);
}

type ProfileName = { name?: string; username?: string };
type Read = { status: "success" | "failure"; result?: unknown };

/**
 * The senders multicall: getProfile and then ownerOf for each token in `ids`,
 * in the order `sendersByToken` reads them back.
 */
export function senderContracts(
  ids: readonly string[],
  profileSystem: `0x${string}`,
  identity: `0x${string}`,
  chainId: number | undefined
) {
  return ids.flatMap((id) => [
    {
      address: profileSystem,
      abi: PROFILE_SYSTEM_ABI,
      functionName: "getProfile" as const,
      args: [BigInt(id)] as const,
      chainId,
    },
    {
      address: identity,
      abi: IDENTITY_SYSTEM_ABI,
      functionName: "ownerOf" as const,
      args: [BigInt(id)] as const,
      chainId,
    },
  ]);
}

/**
 * Each token's profile and current owner, from the senders multicall
 * (`senderContracts`: token i's are at 2i and 2i + 1). A failed read leaves
 * its field undefined.
 */
export function sendersByToken(
  ids: readonly string[],
  reads: readonly Read[] | undefined
): Map<string, { profile?: ProfileName; owner?: string }> {
  return new Map(
    ids.map((id, i) => {
      const profile = reads?.[2 * i];
      const owner = reads?.[2 * i + 1];
      return [
        id,
        {
          profile:
            profile?.status === "success"
              ? (profile.result as ProfileName)
              : undefined,
          owner: owner?.status === "success" ? String(owner.result) : undefined,
        },
      ];
    })
  );
}

/** The row left where a catch-up scan's skipped blocks end. */
export function gapItem(skippedTo: bigint, at: number): AppNotification {
  return { id: `gap:${skippedTo}`, kind: "gap", at };
}

/**
 * Whether a scan that ran out of budget at `skippedTo` leaves a gap row. A
 * first visit leaves none, even if the panel was closed (setting a read time)
 * before its first scan finished. A read time carried over from v1 isn't a
 * first visit, though its cursor is still null.
 */
export function leavesGap(
  state: Pick<NotificationState, "cursor" | "fromV1" | "v1Cursor">,
  skippedTo: bigint | null
): skippedTo is bigint {
  if (skippedTo === null) return false;
  if (state.cursor !== null) return true;
  if (!state.fromV1) return false;
  // After a v1 carry-over, blocks up to v1's cursor were scanned by v1, whose
  // rows carry over; only blocks past it are flagged. (v1 never read the
  // transfer kinds, so a skipped one below v1's cursor isn't flagged; Home
  // still lists open transfers.)
  return state.v1Cursor == null || skippedTo > BigInt(state.v1Cursor);
}

/**
 * Whether an item is listed; `accepted` only dates the wallet's hold of a
 * token.
 */
export function isShown(item: AppNotification): boolean {
  // A kind this build doesn't know (written by a newer build to an older
  // storage key) is skipped rather than rendered without an icon.
  return item.kind !== "accepted" && KNOWN_KINDS.has(item.kind);
}

/**
 * Which reads a scan's logs make stale: the wallet's when a log touches it,
 * and profile reads (hasProfile, pendingProfileTransfer, the offers) when
 * such a log also moves a profile. On the first scan too: the wallet's reads
 * load just before it, but a transfer mined between those reads and the
 * scan's head would otherwise leave them stale until something else refreshes
 * them. The first scan runs once per device and wallet (or per tab when
 * storage is blocked), so this is one extra refresh, not one read: the
 * wallet's tokens, root identity and attestations and the attester lists,
 * and, when a profile moved, every contract read and the incoming offers
 * (`useRefreshProfileState`).
 */
export function staleReads(
  logs: readonly ContractLog[],
  context: WalletContext
): { wallet: boolean; profile: boolean } {
  const touching = logs.filter((log) => touchesWallet(log, context));
  return {
    wallet: touching.length > 0,
    profile: touching.some(movesProfile),
  };
}

/**
 * The bell's rows: log and attestation rows merged newest first, without the
 * kinds that aren't listed (see `isShown`). An offer row from before a gap is
 * left out too: its cancel may be in the skipped blocks (Home still lists the
 * offers that are open).
 */
export function bellItems(
  ...lists: (readonly AppNotification[])[]
): AppNotification[] {
  const items = mergeItems(...lists);
  const gaps = items.flatMap((item) => {
    const match = item.kind === "gap" ? /^gap:(\d+)$/.exec(item.id) : null;
    return match ? [BigInt(match[1])] : [];
  });
  const lastGap =
    gaps.length > 0 ? gaps.reduce((a, b) => (a > b ? a : b)) : null;
  return items.filter(
    (item) =>
      isShown(item) &&
      !(
        item.kind === "profileOffered" &&
        lastGap !== null &&
        item.block !== undefined &&
        BigInt(item.block) <= lastGap
      )
  );
}

/** Items newer than the last time the panel was closed. */
export function unreadCount(
  items: readonly AppNotification[],
  lastReadAt: number | null
): number {
  if (lastReadAt === null) return 0;
  return items.filter((item) => item.at > lastReadAt).length;
}

/** Newest first, one per id; later lists win. */
export function mergeItems(
  ...lists: (readonly AppNotification[])[]
): AppNotification[] {
  const byId = new Map<string, AppNotification>();
  for (const item of lists.flat()) byId.set(item.id, item);
  return [...byId.values()].sort(newestFirst);
}

/** Log index from a log item's `<tx hash>:<log index>` id. */
const logIndexOf = (item: AppNotification) =>
  Number(item.id.slice(item.id.lastIndexOf(":") + 1));

/**
 * By time, then (for log items in the same second) by block and log index, so
 * of two events in one block the later one is on top, such as a cancel and a
 * new offer sent one after the other. Items without a block (gap markers,
 * attestations) go after log items of the same second, and the id settles any
 * remaining tie, so the order is total.
 */
function newestFirst(a: AppNotification, b: AppNotification): number {
  if (a.at !== b.at) return b.at - a.at;
  if ((a.block === undefined) !== (b.block === undefined))
    return a.block === undefined ? 1 : -1;
  if (a.block !== undefined && b.block !== undefined) {
    const ba = BigInt(a.block);
    const bb = BigInt(b.block);
    if (ba !== bb) return bb > ba ? 1 : -1;
    const byLog = logIndexOf(b) - logIndexOf(a);
    if (byLog !== 0) return byLog;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** One row's text, without the time. */
export function describe(item: AppNotification): string {
  const id = item.tokenId ? formatTokenId(BigInt(item.tokenId)) : "";
  const token = item.tokenName ? `${item.tokenName} (${id})` : id;
  const who =
    item.actorName || (item.actor ? truncateAddress(item.actor) : "someone");

  switch (item.kind) {
    case "attested":
      return `${who} attested ${token}`;
    case "revoked":
      return `${who} revoked their attestation on ${token}`;
    case "received":
      return `You received ${token} from ${who}`;
    // Never listed (`isShown`); here only so the switch covers every kind.
    case "accepted":
      return `You accepted ${token} from ${who}`;
    case "profileOffered":
      return `Profile Transfer by ${who}: ${token}. Accept it on Home`;
    case "profileOfferWithdrawn":
      return `The Profile Transfer of ${token} from ${who} was cancelled`;
    case "offerAccepted":
      return `${who} accepted your Profile Transfer of ${token}`;
    case "flagged":
      return `${who} flagged ${token}, ${item.value} ${item.value === "1" ? "flag" : "flags"} in total`;
    case "autoFlagged":
      return `${token} was auto-flagged: too many revoked attestations`;
    case "attestedMoved":
      return `${token}, which you attest, moved to ${who}`;
    case "devFee":
      return item.value === "0"
        ? "Donations to AOSSIE are now off"
        : `The donation to AOSSIE is now ${item.value}% of each transaction's network fee`;
    case "devFeeReceiver":
      return `Donations to AOSSIE now go to ${who}`;
    case "gap":
      return "Some activity from while you were away couldn't be loaded";
  }
}

// Stored state

/** Log-derived items kept per device; attestation items are rebuilt from state. */
export const MAX_STORED = 100;

/**
 * The newest MAX_STORED of `entries` (newest first), plus each token's newest
 * `received`/`accepted` item beyond them, for up to MAX_STORED more tokens.
 * `fromAttestations` needs that item to date the wallet's hold of the token,
 * so a run of newer rows, such as offers and withdrawals another wallet
 * sends, must not push it out. The second bound keeps storage, rows and
 * timestamp reads finite however many tokens are pushed to the wallet. A
 * wallet with more received tokens than that loses the oldest ones' dating
 * rows, so their attestations from before it held them can show in the bell.
 */
export function capStored<T>(
  entries: readonly T[],
  itemOf: (entry: T) => Pick<AppNotification, "kind" | "tokenId">
): T[] {
  const kept = entries.slice(0, MAX_STORED);
  const dated = new Set<string>();
  for (const entry of kept) {
    const { kind, tokenId } = itemOf(entry);
    if (isHoldRow(kind) && tokenId) {
      dated.add(tokenId);
    }
  }
  let extra = 0;
  for (const entry of entries.slice(MAX_STORED)) {
    if (extra >= MAX_STORED) break;
    const { kind, tokenId } = itemOf(entry);
    if (isHoldRow(kind) && tokenId) {
      if (!dated.has(tokenId)) {
        dated.add(tokenId);
        kept.push(entry);
        extra++;
      }
    }
  }
  return kept;
}

/** Offer and withdrawal rows kept at most, so they take at most 20 of the 100 rows. */
export const OFFER_ROWS = 20;

/**
 * `entries` (newest first) with only the newest offer or withdrawal row per
 * token, and at most OFFER_ROWS of them. A newer received or accepted row
 * settles its token: the offer is done, so its older offer and withdrawal
 * rows go too (an offer made after it still shows). Other wallets can offer profiles to
 * this one at will, so without this they could push its flag and other rows
 * out of the capped history. Offering a profile again to the same wallet emits
 * ProfileTransferCancelled and then ProfileTransferOffered in one transaction:
 * the offer is the newer row, so the open offer doesn't read as withdrawn.
 */
export function limitOfferRows<T>(
  entries: readonly T[],
  itemOf: (entry: T) => Pick<AppNotification, "kind" | "tokenId">
): T[] {
  const seen = new Set<string | undefined>();
  const settled = new Set<string | undefined>();
  return entries.filter((entry) => {
    const { kind, tokenId } = itemOf(entry);
    if (!isOfferRow(kind)) {
      if (isHoldRow(kind)) settled.add(tokenId);
      return true;
    }
    if (settled.has(tokenId) || seen.has(tokenId) || seen.size >= OFFER_ROWS) {
      return false;
    }
    seen.add(tokenId);
    return true;
  });
}

/**
 * What a scan stores of its classified logs (oldest first, as read): the
 * newest MAX_STORED after `limitOfferRows`, plus the dating rows `capStored`
 * keeps, still oldest first.
 */
export function keepNewest<
  T extends { item: Pick<AppNotification, "kind" | "tokenId"> },
>(classified: readonly T[]): T[] {
  return capStored(
    limitOfferRows([...classified].reverse(), (entry) => entry.item),
    (entry) => entry.item
  ).reverse();
}

export interface NotificationState {
  /** Last block scanned, as a decimal string */
  cursor: string | null;
  /** Unix seconds of the newest item read; null until the first load sets a baseline */
  lastReadAt: number | null;
  items: AppNotification[];
  /**
   * Set by loadState, never stored: no scan has saved a cursor here yet and
   * the v1 key has a read time, so its first scan isn't a first visit.
   */
  fromV1?: boolean;
  /** With fromV1, the block v1 had scanned to (never stored either) */
  v1Cursor?: string | null;
}

const EMPTY_STATE: NotificationState = {
  cursor: null,
  lastReadAt: null,
  items: [],
};

export function storageKey(
  chainId: number,
  contract: string,
  wallet: string | undefined
): string {
  // v2: the profile offer kinds. A separate key keeps builds without them
  // from reading those rows or advancing a cursor past events they can't
  // classify.
  return `dit:notifications:v2:${chainId}:${contract.toLowerCase()}:${wallet?.toLowerCase() ?? "none"}`;
}

/**
 * The states in memory too, for a browser that blocks storage (or a write
 * that fails): without them every poll would be a first scan, re-reading all
 * history and refreshing profile reads each time. Never cleared: one entry
 * per chain, contract and wallet key in a tab.
 */
const memoryStates = new Map<string, string>();

function parseState(raw: string | null | undefined): NotificationState | null {
  if (!raw) return null;
  try {
    const state = { ...EMPTY_STATE, ...(JSON.parse(raw) as NotificationState) };
    // Rows whose block isn't a decimal string are skipped: sorting them throws.
    const numeric = (b?: string) => b === undefined || /^\d+$/.test(b);
    return { ...state, items: state.items.filter((i) => numeric(i.block)) };
  } catch {
    return null;
  }
}

/**
 * `stored` and `next` merged: the later cursor and read time, all items. When
 * `stored` has scanned at least as far as `next` (another tab moved on),
 * its offer rows decide: the offer limit may have dropped one that `next`,
 * from an older scan or a tab's memory, still has.
 */
function mergeState(
  stored: NotificationState,
  next: Partial<NotificationState>
): NotificationState {
  if (
    next.cursor != null &&
    next.items &&
    maxBlock(stored.cursor, next.cursor) === stored.cursor
  ) {
    const kept = new Set(stored.items.map((item) => item.id));
    next = {
      ...next,
      items: next.items.filter(
        (item) => !isOfferRow(item.kind) || kept.has(item.id)
      ),
    };
  }
  return {
    cursor: maxBlock(stored.cursor, next.cursor ?? null),
    lastReadAt:
      stored.lastReadAt === null || next.lastReadAt == null
        ? (next.lastReadAt ?? stored.lastReadAt)
        : Math.max(stored.lastReadAt, next.lastReadAt),
    items: capStored(
      limitOfferRows(
        mergeItems(stored.items, next.items ?? []),
        (item) => item
      ),
      (item) => item
    ),
  };
}

/** The v1 key a v2 key replaced, if `key` is one. */
const v1Key = (key: string) =>
  key.includes(":v2:") ? key.replace(":v2:", ":v1:") : undefined;

/**
 * What storage and this tab's memory hold for `key`, merged. Until a v2 scan
 * saves a cursor, the v1 key's read time and rows carry over, so moving to v2
 * keeps unread rows unread (the first v2 scan re-reads the history). The v1
 * key stays, for a tab or build still on it.
 */
export function loadState(key: string): NotificationState {
  const stored = parseState(readKey(key));
  const remembered = parseState(memoryStates.get(key));
  const state =
    stored && remembered
      ? // Into whichever scanned further, so its offer rows decide (memory is
        // ahead when writes fail).
        maxBlock(stored.cursor, remembered.cursor) === stored.cursor
        ? mergeState(stored, remembered)
        : mergeState(remembered, stored)
      : (stored ?? remembered);
  if (state?.cursor) return state;
  // No scan has saved a cursor yet. The v1 key is never removed, so it marks
  // a carry-over even after a read-only save (the panel closed before the
  // first scan); a fresh visitor has none. Its rows carry over (re-read logs
  // replace them by id), and its cursor bounds the gap row (`leavesGap`).
  const old = v1Key(key);
  const v1 = old ? parseState(readKey(old)) : null;
  if (!v1 || v1.lastReadAt === null) return state ?? EMPTY_STATE;
  return {
    ...mergeState(state ?? { ...EMPTY_STATE, lastReadAt: v1.lastReadAt }, {
      // Not v1's gap rows: the first v2 scan reads that range again, and an
      // old gap would hide the transfer rows it finds there.
      items: v1.items.filter((item) => item.kind !== "gap"),
    }),
    fromV1: true,
    v1Cursor: v1.cursor,
  };
}

/** Merges `next` into what's stored, so two open tabs don't undo each other. */
export function saveState(
  key: string,
  next: Partial<NotificationState>
): NotificationState {
  const loaded = loadState(key);
  // A read time saved before a first visit's first scan (the panel closed
  // while it ran) isn't kept: that scan's baseline then counts the history
  // as read, instead of all of it reading as unread.
  const firstVisit = loaded.cursor === null && loaded.lastReadAt === null;
  const merged = mergeState(
    loaded,
    firstVisit && next.cursor == null ? { ...next, lastReadAt: null } : next
  );
  const raw = JSON.stringify(merged);
  memoryStates.set(key, raw);
  writeKey(key, raw);
  return merged;
}

function maxBlock(a: string | null, b: string | null): string | null {
  if (a === null || b === null) return a ?? b;
  return BigInt(a) > BigInt(b) ? a : b;
}
