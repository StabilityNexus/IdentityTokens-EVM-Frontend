"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  useAccount,
  useBalance,
  usePublicClient,
  useReadContract,
  useReadContracts,
} from "wagmi";
import { isAddressEqual, zeroAddress } from "viem";
import { IDENTITY_SYSTEM_ABI, PROFILE_SYSTEM_ABI } from "@/lib/contracts";
import { TOKEN_TYPE } from "@/lib/types";
import type { AttesterView, ProfileLink } from "@/lib/types.responses";
import { tokenIdFor } from "@/lib/tokenId";
import { validateUsername } from "@/lib/validation";
import {
  useIdentitySystemAddress,
  useProfileSystemAddress,
  useSystemAddresses,
} from "./useSystemAddresses";

// IdentitySystem Reads

/** Get the root identity ID for a wallet address */
export function useRootId(
  address: `0x${string}` | undefined,
  chainId?: number
) {
  const identity = useIdentitySystemAddress(chainId);
  return useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "ownerToRootId",
    args: address ? [address] : undefined,
    chainId,
    query: { enabled: !!address && !!identity },
  });
}

/** Get the full root identity view for a root ID */
export function useRootIdentityView(
  rootId: bigint | undefined,
  chainId?: number
) {
  const identity = useIdentitySystemAddress(chainId);
  return useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "getRootIdentityView",
    args: rootId ? [rootId] : undefined,
    chainId,
    query: { enabled: !!rootId && rootId > 0n && !!identity },
  });
}

/** Get all token IDs owned by a wallet */
export function useWalletTokens(address: `0x${string}` | undefined) {
  const identity = useIdentitySystemAddress();
  return useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "getWalletTokens",
    args: address ? [address] : undefined,
    query: { enabled: !!address && !!identity },
  });
}

/** Get full token data for a specific token ID */
export function useTokenDetail(tokenId: bigint | undefined) {
  const identity = useIdentitySystemAddress();
  return useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "tokens",
    args: tokenId !== undefined ? [tokenId] : undefined,
    query: { enabled: tokenId !== undefined && !!identity },
  });
}

/** Get all token IDs under a root identity */
export function useTokensForRoot(rootId: bigint | undefined) {
  const identity = useIdentitySystemAddress();
  return useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "getTokensForRoot",
    args: rootId ? [rootId] : undefined,
    query: { enabled: !!rootId && rootId > 0n && !!identity },
  });
}

/** Get active attestation count for a token */
export function useActiveAttestationCount(tokenId: bigint | undefined) {
  const identity = useIdentitySystemAddress();
  return useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "getActiveAttestationCount",
    args: tokenId !== undefined ? [tokenId] : undefined,
    query: { enabled: tokenId !== undefined && !!identity },
  });
}

/**
 * Who attested a token, each attester already resolved to a display name and
 * profile token id.
 *
 * `activeOnly` filters out revoked and expired attestations; paging applies to
 * the filtered set, so `total` is the filtered count.
 */
export function useAttestersDetailed(
  tokenId: bigint | undefined,
  activeOnly: boolean,
  offset = 0n,
  limit = 50n
) {
  const identity = useIdentitySystemAddress();
  return useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "getAttestersDetailed",
    args:
      tokenId !== undefined ? [tokenId, activeOnly, offset, limit] : undefined,
    query: { enabled: tokenId !== undefined && !!identity },
  });
}

/** Get the PROFILE token id held by a wallet, or 0n if it holds none */
export function useProfileTokenId(address: `0x${string}` | undefined) {
  const identity = useIdentitySystemAddress();
  return useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "getProfileTokenId",
    args: address ? [address] : undefined,
    query: { enabled: !!address && !!identity },
  });
}

/**
 * The wallet a profile token is offered to, or the zero address when there is
 * no offer. `refetchInterval` keeps re-reading, e.g. until a cancel shows.
 */
export function usePendingProfileTransfer(
  tokenId: bigint | undefined,
  refetchInterval: number | false = false
) {
  const identity = useIdentitySystemAddress();
  return useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "pendingProfileTransfer",
    args: tokenId !== undefined ? [tokenId] : undefined,
    query: { enabled: tokenId !== undefined && !!identity, refetchInterval },
  });
}

/** Get transfer history for a token */
export function useTransferHistory(tokenId: bigint | undefined) {
  const identity = useIdentitySystemAddress();
  return useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "getTransferHistory",
    args: tokenId !== undefined ? [tokenId] : undefined,
    query: { enabled: tokenId !== undefined && !!identity },
  });
}

/** Check if an attester has actively attested a token */
export function useHasAttested(
  attesterRootId: bigint | undefined,
  tokenId: bigint | undefined
) {
  const identity = useIdentitySystemAddress();
  return useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "hasAttested",
    args:
      attesterRootId !== undefined && tokenId !== undefined
        ? [attesterRootId, tokenId]
        : undefined,
    query: {
      enabled:
        attesterRootId !== undefined && tokenId !== undefined && !!identity,
    },
  });
}

/** Check if a wallet has a profile token (on IdentitySystem) */
export function useHasProfile(address: `0x${string}` | undefined) {
  const identity = useIdentitySystemAddress();
  return useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "hasProfile",
    args: address ? [address] : undefined,
    query: { enabled: !!address && !!identity },
  });
}

/** Get the owner of a specific token */
export function useTokenOwner(tokenId: bigint | undefined) {
  const identity = useIdentitySystemAddress();
  return useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "ownerOf",
    args: tokenId !== undefined ? [tokenId] : undefined,
    query: { enabled: tokenId !== undefined && !!identity },
  });
}

/** The donation as a percentage of a transaction's gas fee (100 = equal to it) */
export function useDevFee(chainId?: number) {
  const identity = useIdentitySystemAddress(chainId);
  return useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "devFee",
    chainId,
    query: { enabled: !!identity },
  });
}

/** Dev-fee settings, and whether the connected wallet is the dev or the proposed one */
export function useDevFeeConfig() {
  const { address } = useAccount();
  const identity = useIdentitySystemAddress();
  const contract = identity
    ? ({ address: identity, abi: IDENTITY_SYSTEM_ABI } as const)
    : undefined;

  const { data, isLoading, refetch } = useReadContracts({
    contracts: contract
      ? [
          { ...contract, functionName: "dev" },
          { ...contract, functionName: "pendingDev" },
          { ...contract, functionName: "devFeeReceiver" },
          { ...contract, functionName: "devFee" },
          { ...contract, functionName: "MAX_DEV_FEE" },
        ]
      : [],
    query: { enabled: !!contract },
  });

  const [dev, pending, devFeeReceiver, devFee, maxDevFee] = (data ?? []).map(
    (read) => read.result
  );
  // The contract reports "no proposal" as the zero address
  const pendingDev =
    pending && pending !== zeroAddress ? (pending as `0x${string}`) : undefined;
  const isWallet = (role: unknown) =>
    !!address && !!role && isAddressEqual(address, role as `0x${string}`);

  return {
    dev: dev as `0x${string}` | undefined,
    pendingDev,
    devFeeReceiver: devFeeReceiver as `0x${string}` | undefined,
    devFee: devFee as bigint | undefined,
    maxDevFee: maxDevFee as bigint | undefined,
    isDev: isWallet(dev),
    isPendingDev: isWallet(pendingDev),
    isLoading,
    refetch,
  };
}

/** Donations waiting in both contracts, which one withdrawal sends on */
export function useDevFeesWaiting() {
  const addresses = useSystemAddresses();
  const identity = useBalance({
    address: addresses?.identity,
    query: { enabled: !!addresses?.identity },
  });
  const profile = useBalance({
    address: addresses?.profile,
    query: { enabled: !!addresses?.profile },
  });

  return {
    value:
      identity.data && profile.data
        ? identity.data.value + profile.data.value
        : undefined,
    symbol: identity.data?.symbol,
    refetch: () => {
      identity.refetch();
      profile.refetch();
    },
  };
}

// ProfileSystem Reads

/** Check if a wallet has minted a profile (on ProfileSystem) */
export function useHasMintedProfile(address: `0x${string}` | undefined) {
  const profile = useProfileSystemAddress();
  return useReadContract({
    address: profile,
    abi: PROFILE_SYSTEM_ABI,
    functionName: "hasMintedProfile",
    args: address ? [address] : undefined,
    query: { enabled: !!address && !!profile },
  });
}

/** Get profile metadata for a profile token ID */
export function useProfile(tokenId: bigint | undefined) {
  const profile = useProfileSystemAddress();
  return useReadContract({
    address: profile,
    abi: PROFILE_SYSTEM_ABI,
    functionName: "getProfile",
    args: tokenId !== undefined ? [tokenId] : undefined,
    query: { enabled: tokenId !== undefined && !!profile },
  });
}

/** Links read per `getLinks` call. */
const LINKS_PAGE = 50n;

/**
 * Every custom link of a profile, gaps included (an empty url), so entry i is
 * on-chain index i. Resolves only once all pages are in: the edit diff would
 * read a shorter list as removed links.
 */
export function useProfileLinks(tokenId: bigint | undefined) {
  const client = usePublicClient();
  const profile = useProfileSystemAddress();

  return useQuery({
    queryKey: ["profile-links", client?.chain.id, profile, tokenId?.toString()],
    enabled: !!client && tokenId !== undefined && !!profile,
    queryFn: async () => {
      if (!client || tokenId === undefined || !profile) {
        throw new Error("No ProfileSystem contract on this chain");
      }
      // Every page reads the same block, so an edit landing between calls
      // can't mix two versions. Uncached, so a refetch after an edit sees it.
      const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
      const links: ProfileLink[] = [];
      for (;;) {
        const [page, total] = await client.readContract({
          address: profile,
          abi: PROFILE_SYSTEM_ABI,
          functionName: "getLinks",
          args: [tokenId, BigInt(links.length), LINKS_PAGE],
          blockNumber,
        });
        links.push(...page);
        if (BigInt(links.length) >= total) return links;
      }
    },
  });
}

/** Check if a username is already taken */
export function useUsernameTaken(
  username: string | undefined,
  chainId?: number
) {
  const profile = useProfileSystemAddress(chainId);
  return useReadContract({
    address: profile,
    abi: PROFILE_SYSTEM_ABI,
    functionName: "usernameTaken",
    args: username ? [username] : undefined,
    chainId,
    query: {
      enabled: !!username && username.length >= 3 && !!profile,
    },
  });
}

/** Resolve a username to a profile token ID via on-chain mapping */
export function useResolveUsername(username: string | undefined) {
  // Usernames can't contain "-", so token ids like "pf-…" never reach this
  const isValidUsername =
    !!username && validateUsername(username).status === "valid";
  const profile = useProfileSystemAddress();

  return useReadContract({
    address: profile,
    abi: PROFILE_SYSTEM_ABI,
    functionName: "usernameToProfileTokenId",
    args: isValidUsername ? [username] : undefined,
    query: { enabled: isValidUsername && !!profile },
  });
}

// Batch Reads (Multicall)

/** Batch-fetch token details for multiple token IDs in a single multicall */
export function useMultipleTokenDetails(
  tokenIds: readonly bigint[] | undefined
) {
  const identity = useIdentitySystemAddress();
  const contracts = identity
    ? (tokenIds ?? []).map((id) => ({
        address: identity,
        abi: IDENTITY_SYSTEM_ABI,
        functionName: "tokens" as const,
        args: [id] as const,
      }))
    : [];

  return useReadContracts({
    contracts,
    query: {
      enabled: !!identity && !!tokenIds && tokenIds.length > 0,
    },
  });
}

/** Batch-fetch attestation counts for multiple token IDs */
export function useMultipleAttestationCounts(
  tokenIds: readonly bigint[] | undefined
) {
  const identity = useIdentitySystemAddress();
  const contracts = identity
    ? (tokenIds ?? []).map((id) => ({
        address: identity,
        abi: IDENTITY_SYSTEM_ABI,
        functionName: "getActiveAttestationCount" as const,
        args: [id] as const,
      }))
    : [];

  return useReadContracts({
    contracts,
    query: {
      enabled: !!identity && !!tokenIds && tokenIds.length > 0,
    },
  });
}

/** Attestations read per `getAttestersDetailed` call. */
const ATTESTERS_PAGE = 50n;

/**
 * Every attestation on each token, revoked and expired included, in
 * `tokenIds` order. Read in bounded pages so no call can pass the RPC's
 * eth_call gas cap: each round is one multicall for every unfinished token.
 *
 * `activeOnly` leaves out revoked and expired ones. `until` is an attester's
 * token id: a token's paging stops at the page that holds its attestation, so
 * later ones are missing from the result.
 */
export function useMultipleAttesters(
  tokenIds: readonly bigint[] | undefined,
  { activeOnly = false, until }: { activeOnly?: boolean; until?: bigint } = {}
) {
  const client = usePublicClient();
  const identity = useIdentitySystemAddress();

  return useQuery({
    queryKey: [
      "attesters-detailed",
      client?.chain.id,
      identity,
      tokenIds?.map(String),
      activeOnly,
      until?.toString(),
    ],
    enabled: !!client && !!identity && !!tokenIds && tokenIds.length > 0,
    queryFn: async () => {
      if (!client || !identity || !tokenIds) {
        throw new Error("No IdentitySystem contract on this chain");
      }
      const views = tokenIds.map((): AttesterView[] => []);
      let open = tokenIds.map((_, i) => i);

      while (open.length > 0) {
        const pages = await client.multicall({
          allowFailure: false,
          contracts: open.map((i) => ({
            address: identity,
            abi: IDENTITY_SYSTEM_ABI,
            functionName: "getAttestersDetailed" as const,
            args: [
              tokenIds[i],
              activeOnly,
              BigInt(views[i].length),
              ATTESTERS_PAGE,
            ] as const,
          })),
        });
        open = open.filter((i, k) => {
          const [page, total] = pages[k];
          views[i].push(...page);
          if (
            until !== undefined &&
            page.some((view) => view.attestation.attesterTokenId === until)
          ) {
            return false;
          }
          return page.length > 0 && BigInt(views[i].length) < total;
        });
      }
      return views;
    },
  });
}

/** Batch-fetch token owners for multiple token IDs */
export function useMultipleTokenOwners(
  tokenIds: readonly bigint[] | undefined
) {
  const identity = useIdentitySystemAddress();
  const contracts = identity
    ? (tokenIds ?? []).map((id) => ({
        address: identity,
        abi: IDENTITY_SYSTEM_ABI,
        functionName: "ownerOf" as const,
        args: [id] as const,
      }))
    : [];

  return useReadContracts({
    contracts,
    query: {
      enabled: !!identity && !!tokenIds && tokenIds.length > 0,
    },
  });
}

const RECENT_TYPES = [TOKEN_TYPE.SUB, TOKEN_TYPE.PROFILE] as const;
export const RECENT_PAGE_SIZE = 20n;

// Newest ids per type from the minted counters; burned ids included, callers drop them
export function useRecentTokens(limit: bigint = RECENT_PAGE_SIZE) {
  const identity = useIdentitySystemAddress();
  const {
    data: counts,
    isLoading,
    isFetching,
  } = useReadContracts({
    contracts: identity
      ? RECENT_TYPES.map((type) => ({
          address: identity,
          abi: IDENTITY_SYSTEM_ABI,
          functionName: "minted" as const,
          args: [BigInt(type)] as const,
        }))
      : [],
    query: { enabled: !!identity },
  });

  const { tokenIds, hasMore } = useMemo(() => {
    const ids: bigint[] = [];
    let more = false;
    RECENT_TYPES.forEach((type, i) => {
      const result = counts?.[i];
      const minted = result?.status === "success" ? result.result : 0n;
      if (minted > limit) more = true;
      for (
        let serial = minted;
        serial > 0n && serial > minted - limit;
        serial--
      ) {
        ids.push(tokenIdFor(type, serial));
      }
    });
    return { tokenIds: ids, hasMore: more };
  }, [counts, limit]);

  return { data: tokenIds, isLoading, isFetching, hasMore };
}
