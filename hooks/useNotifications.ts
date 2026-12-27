"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useAccount,
  useConfig,
  usePublicClient,
  useReadContracts,
} from "wagmi";
import {
  DEPLOY_BLOCKS,
  IDENTITY_SYSTEM_ABI,
  PROFILE_SYSTEM_ABI,
} from "@/lib/contracts";
import {
  bellItems,
  classify,
  fromAttestations,
  gapItem,
  isOfferRow,
  keepNewest,
  leavesGap,
  loadState,
  saveState,
  scanLogs,
  rowSenderName,
  sendersByToken,
  staleReads,
  storageKey,
  unreadCount,
  type AppNotification,
  type ContractLog,
  type NotificationState,
  type WalletContext,
} from "@/lib/notifications";
import { useMultipleTokenDetails } from "./useIdentityReads";
import { useRefreshProfileState } from "./useProfileOffers";
import { useNotificationContext } from "./useNotificationContext";
import { useTokenAttesters } from "./useTokenAttesters";
import {
  useIdentitySystemAddress,
  useProfileSystemAddress,
} from "./useSystemAddresses";
import type { TokenTuple } from "./useWalletTokenList";

type Client = NonNullable<ReturnType<typeof usePublicClient>>;

/** Two or three blocks; notifications can wait that long. Pauses while the tab is hidden. */
const POLL_MS = 30_000;
/** The first `getLogs` range of every scan; it halves while the RPC rejects it. */
const START_RANGE = 10_000n;
/** `getLogs` requests per scan; past it, the oldest blocks are skipped. */
const REQUEST_BUDGET = 50;
/** Blocks fetched at once for timestamps, to stay under RPC rate limits. */
const BLOCK_BATCH = 10;

/** Every IdentitySystem log in a block range. */
function getLogs(
  client: Client,
  address: `0x${string}`,
  fromBlock: bigint,
  toBlock: bigint
): Promise<ContractLog[]> {
  return client.getContractEvents({
    address,
    abi: IDENTITY_SYSTEM_ABI,
    fromBlock,
    toBlock,
  });
}

/** Unix seconds of each log's block, read from the log when the RPC includes it. */
async function blockTimes(
  client: Client,
  logs: readonly ContractLog[]
): Promise<Map<bigint, number>> {
  const times = new Map<bigint, number>();
  for (const log of logs) {
    if (log.blockTimestamp !== undefined) {
      times.set(log.blockNumber, Number(log.blockTimestamp));
    }
  }
  const missing = [...new Set(logs.map((log) => log.blockNumber))].filter(
    (n) => !times.has(n)
  );
  for (let i = 0; i < missing.length; i += BLOCK_BATCH) {
    await Promise.all(
      missing.slice(i, i + BLOCK_BATCH).map(async (blockNumber) => {
        const block = await client.getBlock({ blockNumber });
        times.set(blockNumber, Number(block.timestamp));
      })
    );
  }
  return times;
}

/**
 * Scans the blocks since the stored cursor, saves the notifications found and
 * returns the new state. Calls `onWalletChange` when a log shows the wallet's
 * reads are stale, and `onProfileChange` when such a log also changes a
 * profile (`movesProfile`); see `staleReads`.
 */
async function scanNotifications(
  client: Client,
  address: `0x${string}`,
  key: string,
  deployBlock: bigint,
  context: WalletContext,
  onWalletChange: () => void,
  onProfileChange: () => void
): Promise<NotificationState> {
  const state = loadState(key);
  const latest = await client.getBlockNumber();
  const from = state.cursor ? BigInt(state.cursor) + 1n : deployBlock;
  if (from > latest) return state;

  const { logs, skippedTo } = await scanLogs(
    (start, end) => getLogs(client, address, start, end),
    from,
    latest,
    { range: START_RANGE, budget: REQUEST_BUDGET }
  );
  const stale = staleReads(logs, context);
  if (stale.wallet) onWalletChange();
  if (stale.profile) onProfileChange();

  // Only what is kept needs a timestamp.
  const found = keepNewest(
    logs.flatMap((log) => {
      const item = classify(log, context);
      return item ? [{ log, item }] : [];
    })
  );
  const times = await blockTimes(
    client,
    found.map((entry) => entry.log)
  );
  const items: AppNotification[] = found.map(({ log, item }) => ({
    ...item,
    at: times.get(log.blockNumber) ?? 0,
    block: log.blockNumber.toString(),
  }));

  // A catch-up that ran out of budget leaves a row where the skipped blocks
  // end (see `leavesGap`).
  if (leavesGap(state, skippedTo)) {
    const block = await client.getBlock({ blockNumber: skippedTo });
    items.push(gapItem(skippedTo, Number(block.timestamp)));
  }

  return saveState(key, { cursor: latest.toString(), items });
}

/**
 * The bell's notifications for the connected wallet on the current chain:
 * attestations from contract state, everything else from IdentitySystem logs,
 * polled while the app is open. Global notices show without a wallet too.
 */
export function useNotifications() {
  const { address, chainId: accountChainId } = useAccount();
  const { chains } = useConfig();
  const client = usePublicClient();
  const queryClient = useQueryClient();
  const wallet = useNotificationContext(address);
  const refreshProfileState = useRefreshProfileState();
  const attesters = useTokenAttesters(wallet.walletTokenIds, {
    includeProfile: true,
  });

  // An unsupported wallet chain leaves the wallet reads disabled while the
  // public client stays on the last configured chain. Stop here instead of
  // scanning that other chain or showing "Loading" forever.
  const unsupportedWalletChain =
    accountChainId !== undefined &&
    !chains.some((chain) => chain.id === accountChainId);
  const chainId = unsupportedWalletChain ? undefined : client?.chain.id;
  const identity = useIdentitySystemAddress(chainId);
  // Undefined on chains without the contract, which have nothing to scan.
  const deployBlock =
    chainId === undefined ? undefined : DEPLOY_BLOCKS[chainId];
  const key =
    chainId === undefined || !identity
      ? undefined
      : storageKey(chainId, identity, address);
  const queryKey = useMemo(() => ["notifications", key], [key]);

  const scan = useQuery({
    queryKey,
    enabled:
      !!client &&
      !!key &&
      !!identity &&
      deployBlock !== undefined &&
      wallet.isReady,
    refetchInterval: POLL_MS,
    queryFn: () => {
      if (!client || !key || !identity || deployBlock === undefined) {
        throw new Error("No client");
      }
      return scanNotifications(
        client,
        identity,
        key,
        deployBlock,
        wallet.context,
        wallet.refresh,
        // An offer, cancel, burn or accept, by this wallet in another tab or by
        // another wallet, changes pendingProfileTransfer and the offers list,
        // and an accept hasProfile.
        refreshProfileState
      );
    },
  });

  // Log items carry token ids only; fill in names with one multicall.
  const tokenIds = useMemo(
    () => [
      ...new Set(
        (scan.data?.items ?? []).flatMap((item) =>
          item.tokenId ? [BigInt(item.tokenId)] : []
        )
      ),
    ],
    [scan.data?.items]
  );
  const details = useMultipleTokenDetails(
    tokenIds.length > 0 ? tokenIds : undefined
  );

  // Offer and withdrawal rows name the sender from the profile offered, in
  // one multicall with its current owner: the name is used only while the
  // profile is still the sender's (see `rowSenderName`). A burned profile
  // reads back empty, and a failed read isn't retried; both leave the row on
  // the sender's address. Accepted rows keep the recipient's address: the
  // profile they took still carries the sender's name.
  const profileSystem = useProfileSystemAddress(chainId);
  const senderIds = useMemo(
    () => [
      ...new Set(
        (scan.data?.items ?? []).flatMap((item) =>
          item.tokenId && isOfferRow(item.kind) ? [item.tokenId] : []
        )
      ),
    ],
    [scan.data?.items]
  );
  const senders = useReadContracts({
    allowFailure: true,
    contracts:
      profileSystem && identity
        ? senderIds.flatMap((id) => [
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
          ])
        : [],
    query: {
      enabled: !!profileSystem && !!identity && senderIds.length > 0,
      retry: false,
    },
  });

  const items = useMemo<AppNotification[]>(() => {
    const names = new Map(
      tokenIds.map((id, i) => {
        const detail = details.data?.[i];
        const name =
          detail?.status === "success" ? (detail.result as TokenTuple)[2] : "";
        return [id.toString(), name];
      })
    );
    const sendersById = sendersByToken(senderIds, senders.data);
    const logItems = (scan.data?.items ?? []).map((item) => {
      if (!item.tokenId) return item;
      const sender = sendersById.get(item.tokenId);
      return {
        ...item,
        tokenName: names.get(item.tokenId) || undefined,
        ...(isOfferRow(item.kind) && {
          actorName: rowSenderName(sender?.profile, sender?.owner, item.actor),
        }),
      };
    });
    return bellItems(logItems, fromAttestations(attesters.attesters, logItems));
  }, [
    scan.data?.items,
    tokenIds,
    details.data,
    senderIds,
    senders.data,
    attesters.attesters,
  ]);
  const newestAt = items[0]?.at ?? 0;

  const setLastReadAt = useCallback(
    (at: number) => {
      if (!key) return;
      queryClient.setQueryData(queryKey, saveState(key, { lastReadAt: at }));
    },
    [key, queryClient, queryKey]
  );

  // First load on this device: everything already there counts as read.
  const isBaselineReady =
    scan.isSuccess && wallet.isReady && (!address || !attesters.isLoading);
  const needsBaseline = scan.data?.lastReadAt === null;
  useEffect(() => {
    if (isBaselineReady && needsBaseline) setLastReadAt(newestAt);
  }, [isBaselineReady, needsBaseline, newestAt, setLastReadAt]);

  const isError = (scan.isError && !scan.data) || wallet.isError;

  return {
    items,
    unread: unreadCount(items, scan.data?.lastReadAt ?? null),
    isLoading: deployBlock !== undefined && !scan.data && !isError,
    isError,
    isConnected: !!address,
    markRead: () => setLastReadAt(newestAt),
    retry: () => {
      wallet.refresh();
      scan.refetch();
    },
  };
}
