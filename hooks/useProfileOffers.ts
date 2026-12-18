"use client";

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import { foundry } from "wagmi/chains";
import { isAddressEqual } from "viem";
import {
  DEPLOY_BLOCKS,
  IDENTITY_SYSTEM_ABI,
  IDENTITY_SYSTEM_ADDRESS,
} from "@/lib/contracts";
import {
  forgetSeenBlocks,
  noteSeenBlock,
  parseStoredScan,
  readBlock,
  scanStart,
  seenBlock,
  settle,
  type StoredScan,
} from "@/lib/profileOffers";
import { readKey, writeKey } from "@/lib/storage";

const OFFERS_KEY = "profile-offers";
/** Same cadence as the bell, so an offer shows up about as fast as its notification. */
const POLL_MS = 30_000;
/** The first `getLogs` range; it halves while the RPC rejects it. */
const START_RANGE = 10_000n;
/** `getLogs` requests per poll; a longer history is read over several polls. */
const REQUEST_BUDGET = 50;
/** Of those, at most this many re-read the overlap, so new blocks always advance. */
const OVERLAP_BUDGET = 25;
/** A profile token offered to the connected wallet and still open. */
export interface ProfileOffer {
  tokenId: bigint;
  /** The wallet holding the profile, which made the offer */
  from: `0x${string}`;
}

/** The open offers and the block they were read at. */
export interface ProfileOffers {
  offers: ProfileOffer[];
  /** The block the offers were read at */
  block: bigint;
}

function storageKey(chainId: number, wallet: string) {
  return `dit:profile-offers:v1:${chainId}:${IDENTITY_SYSTEM_ADDRESS.toLowerCase()}:${wallet.toLowerCase()}`;
}

function loadScan(key: string): StoredScan | null {
  return parseStoredScan(readKey(key));
}

/**
 * Profile offers waiting for `address` to accept. Every `ProfileTransferOffered`
 * log to the wallet is read from the deploy block on (the contract keeps no
 * per-recipient list), then each token's `pendingProfileTransfer` is checked,
 * since an offer can have been accepted, cancelled, replaced or burned since.
 * The scanned range, the open offers and recently closed ones are kept per
 * device, so later polls read only new blocks plus a short overlap; a long
 * history is read over several polls.
 */
export function useIncomingProfileOffers(address: `0x${string}` | undefined) {
  const client = usePublicClient();
  const chainId = client?.chain.id;
  const deployBlock =
    chainId === undefined ? undefined : DEPLOY_BLOCKS[chainId];

  return useQuery({
    queryKey: [OFFERS_KEY, chainId, address],
    enabled: !!client && !!address && deployBlock !== undefined,
    refetchInterval: POLL_MS,
    queryFn: async ({ signal }): Promise<ProfileOffers> => {
      const none = { offers: [], block: 0n };
      if (!client || !address || chainId === undefined) return none;
      if (deployBlock === undefined) return none;

      const key = storageKey(chainId, address);
      const latest = await client.getBlockNumber();
      // A cursor past the head is an RPC node a block or two behind: the scan
      // state is kept (reads below then fail until it catches up). Only a
      // local Anvil chain, which restarts from block 0, is read again.
      const saved = loadScan(key);
      const stored =
        saved && (BigInt(saved.cursor) <= latest || chainId !== foundry.id)
          ? saved
          : null;
      // A restarted local chain also starts its seen blocks over.
      if (saved && !stored) forgetSeenBlocks(chainId);
      const candidates = new Set(stored?.tokenIds ?? []);
      const closedAt = { ...stored?.closedAt };
      // The highest block already scanned, on this or an earlier poll
      const seen = stored ? BigInt(stored.cursor) : deployBlock - 1n;
      const floor = deployBlock - 1n;
      let cursor = seen;

      const save = () =>
        writeKey(
          key,
          JSON.stringify({
            cursor: cursor.toString(),
            tokenIds: [...candidates],
            closedAt,
          } satisfies StoredScan)
        );

      // Past the budget it goes on at the next poll. A rejected range halves
      // and is retried. Not `scanLogs`: that reads newest first only and saves
      // nothing until the end.
      let requests = 0;
      let size = START_RANGE;
      /**
       * Reads offer logs in `(from, to]` with at most `budget` requests,
       * oldest or newest first; `onChunk` gets each block range read.
       */
      const scan = async (
        from: bigint,
        to: bigint,
        budget: number,
        newestFirst: boolean,
        onChunk: (start: bigint, end: bigint) => void = () => {}
      ) => {
        let low = from; // everything up to here is read
        let high = to; // everything above here is read
        for (
          let used = 0;
          low < high &&
          used < budget &&
          requests < REQUEST_BUDGET &&
          !signal.aborted;
          used++
        ) {
          requests++;
          const fromBlock = newestFirst
            ? high - size + 1n > low + 1n
              ? high - size + 1n
              : low + 1n
            : low + 1n;
          const toBlock = newestFirst
            ? high
            : low + size < high
              ? low + size
              : high;
          let logs;
          try {
            logs = await client.getContractEvents({
              address: IDENTITY_SYSTEM_ADDRESS,
              abi: IDENTITY_SYSTEM_ABI,
              eventName: "ProfileTransferOffered",
              args: { to: address },
              fromBlock,
              toBlock,
            });
          } catch (error) {
            if (fromBlock === toBlock) throw error;
            size = (toBlock - fromBlock + 1n) / 2n;
            continue;
          }
          for (const log of logs) {
            if (log.args.tokenId !== undefined) {
              candidates.add(log.args.tokenId.toString());
            }
          }
          if (newestFirst) high = fromBlock - 1n;
          else low = toBlock;
          onChunk(fromBlock, toBlock);
        }
      };

      // First the last RESCAN_BLOCKS again, newest first: a lagging node's
      // `getLogs` or a shallow reorg can have missed a log there, and the
      // newest blocks are the likeliest. Capped, so new blocks always advance
      // too, and done first, so a long catch-up can't skip it.
      await scan(
        scanStart(seen, floor),
        seen < latest ? seen : latest,
        OVERLAP_BUDGET,
        true
      );
      // Then new blocks, oldest first, saving the cursor after every request
      // so a long first scan keeps its progress across failures and restarts.
      await scan(cursor, latest, REQUEST_BUDGET, false, (_, end) => {
        cursor = end;
        save();
      });
      save();

      // React Query drops an aborted run's result, so skip its reads.
      if (signal.aborted || cursor < 0n) return none;

      // Ids whose offer log is past the cursor are found by a later poll.
      // Few ids, so plain reads: they also work on chains without Multicall3.
      const blockNumber = readBlock(seen, latest, cursor, seenBlock(chainId));
      const offers: ProfileOffer[] = [];
      await Promise.all(
        [...candidates].map(async (id) => {
          const tokenId = BigInt(id);
          const read = (functionName: "pendingProfileTransfer" | "ownerOf") =>
            client.readContract({
              address: IDENTITY_SYSTEM_ADDRESS,
              abi: IDENTITY_SYSTEM_ABI,
              functionName,
              args: [tokenId],
              blockNumber,
            });
          // Accept, cancel and burn all clear the pending recipient, so an
          // open offer means the token still exists and ownerOf can't revert.
          const isOpen = isAddressEqual(
            await read("pendingProfileTransfer"),
            address
          );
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
          offers.push({ tokenId, from: await read("ownerOf") });
        })
      );
      offers.sort((a, b) => (a.tokenId < b.tokenId ? -1 : 1));

      // A closed offer is dropped once its close is past the reorg window;
      // offering it again emits a new log, which a later scan finds.
      save();
      // Later reads in this tab, including the accept/cancel check, stay at
      // or after the block these offers were read at.
      noteSeenBlock(chainId, blockNumber);
      return { offers, block: blockNumber };
    },
  });
}

/**
 * Re-reads every contract read and the incoming offers after a profile moves,
 * is offered, or an offer closes: holder, profile id, `hasProfile` and
 * `pendingProfileTransfer` can all change at once.
 */
export function useRefreshProfileState() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["readContract"] });
    queryClient.invalidateQueries({ queryKey: ["readContracts"] });
    queryClient.invalidateQueries({ queryKey: [OFFERS_KEY] });
  }, [queryClient]);
}
