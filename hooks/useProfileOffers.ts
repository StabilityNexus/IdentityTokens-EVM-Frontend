"use client";

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import { foundry } from "wagmi/chains";
import {
  DEPLOY_BLOCKS,
  IDENTITY_SYSTEM_ABI,
  SYSTEM_ADDRESSES,
} from "@/lib/contracts";
import {
  loadScan,
  readIncomingOffers,
  storeScan,
  type ProfileOffers,
} from "@/lib/profileOffers";

export type { ProfileOffer, ProfileOffers } from "@/lib/profileOffers";

const OFFERS_KEY = "profile-offers";
/** Same cadence as the bell, so an offer shows up about as fast as its notification. */
const POLL_MS = 30_000;

function storageKey(chainId: number, wallet: string) {
  // Different local deployments on chain 31337 must not share a saved scan.
  const identity = SYSTEM_ADDRESSES[chainId]?.identity.toLowerCase() ?? "";
  return `dit:profile-offers:v1:${chainId}:${identity}:${wallet.toLowerCase()}`;
}

/**
 * Profile offers waiting for `address` to accept, polled (see
 * `readIncomingOffers` for how they are found and kept per device).
 */
export function useIncomingProfileOffers(address: `0x${string}` | undefined) {
  const client = usePublicClient();
  const chainId = client?.chain.id;
  const deployBlock =
    chainId === undefined ? undefined : DEPLOY_BLOCKS[chainId];
  const identity =
    chainId === undefined ? undefined : SYSTEM_ADDRESSES[chainId]?.identity;

  return useQuery({
    queryKey: [OFFERS_KEY, chainId, identity, address],
    enabled: !!client && !!identity && !!address && deployBlock !== undefined,
    refetchInterval: POLL_MS,
    queryFn: async ({ signal }): Promise<ProfileOffers> => {
      if (
        !client ||
        !identity ||
        !address ||
        chainId === undefined ||
        deployBlock === undefined
      ) {
        return { offers: [], block: 0n, catchingUp: false };
      }
      const key = storageKey(chainId, address);
      // Few ids, so plain reads: they also work on chains without Multicall3.
      const read =
        (functionName: "pendingProfileTransfer" | "ownerOf") =>
        (tokenId: bigint, blockNumber: bigint) =>
          client.readContract({
            address: identity,
            abi: IDENTITY_SYSTEM_ABI,
            functionName,
            args: [tokenId],
            blockNumber,
          });
      return readIncomingOffers({
        chainId,
        wallet: address,
        deployBlock,
        restarts: chainId === foundry.id,
        // Uncached: viem keeps the head for a few seconds, and one older than
        // a receipt this tab just saw would read as a restarted local chain.
        latest: await client.getBlockNumber({ cacheTime: 0 }),
        load: () => loadScan(key),
        store: (scan) => storeScan(key, scan),
        // Not `scanLogs`: that reads newest first only and saves nothing
        // until the end.
        getLogs: async (fromBlock, toBlock) =>
          (
            await client.getContractEvents({
              address: identity,
              abi: IDENTITY_SYSTEM_ABI,
              eventName: "ProfileTransferOffered",
              args: { to: address },
              fromBlock,
              toBlock,
            })
          ).flatMap((log) =>
            log.args.tokenId === undefined ? [] : [log.args.tokenId.toString()]
          ),
        readPending: read("pendingProfileTransfer"),
        readOwner: read("ownerOf"),
        signal,
      });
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
