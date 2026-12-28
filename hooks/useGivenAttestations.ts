"use client";

import { useCallback, useEffect, useState } from "react";
import { useReadContract } from "wagmi";
import { IDENTITY_SYSTEM_ABI } from "@/lib/contracts";
import { NO_EXPIRY_DURATION, listGivenAttestations } from "@/lib/helpers";
import {
  useMultipleAttesters,
  useMultipleTokenDetails,
  useMultipleTokenOwners,
} from "./useIdentityReads";
import { useIdentitySystemAddress } from "./useSystemAddresses";
import type { TokenTuple } from "./useWalletTokenList";

/** setTimeout's longest delay; anything above it fires at once. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/** One attestation: attesting the same token again gives a new key. */
const keyOf = (row: { tokenId: bigint; givenAt: bigint }) =>
  `${row.tokenId}:${row.givenAt}`;

/**
 * The active attestations an identity has given, soonest to expire first.
 * Reads nothing while `rootId` is undefined.
 */
export function useGivenAttestations(rootId: bigint | undefined) {
  const identity = useIdentitySystemAddress();
  // Live attestations only: the contract leaves out revoked, expired and burned.
  const tokenIds = useReadContract({
    address: identity,
    abi: IDENTITY_SYSTEM_ABI,
    functionName: "getAttestationsByAttester",
    args: rootId ? [rootId] : undefined,
    query: { enabled: !!rootId && !!identity },
  });

  const ids = tokenIds.data?.length ? tokenIds.data : undefined;
  const details = useMultipleTokenDetails(ids);
  const owners = useMultipleTokenOwners(ids);
  const attesters = useMultipleAttesters(ids);

  // Revoked here, so gone at once even if the refresh fails or is out of date.
  const [revokedKeys, setRevokedKeys] = useState<string[]>([]);
  const markRevoked = useCallback(
    (row: { tokenId: bigint; givenAt: bigint }) =>
      setRevokedKeys((keys) => [...keys, keyOf(row)]),
    []
  );

  // Not memoized: which attestations are active depends on the current time.
  const listGiven = () => {
    if (!rootId || !ids || !attesters.data) return [];

    const tokens = ids.map((tokenId, i) => {
      const detail = details.data?.[i];
      const owner = owners.data?.[i];
      return {
        tokenId,
        // Empty when the read failed; the row then shows the token id.
        name:
          detail?.status === "success"
            ? (detail.result as TokenTuple)[2].trim()
            : "",
        holder: owner?.status === "success" ? owner.result : undefined,
        attesters: attesters.data[i],
      };
    });
    return listGivenAttestations(tokens, rootId).filter(
      (row) => !revokedKeys.includes(keyOf(row))
    );
  };
  const given = listGiven();

  // Render again when the next attestation expires, so its row goes.
  const [tick, setTick] = useState(0);
  const nextExpiry = given[0]?.expiresAt;
  useEffect(() => {
    if (nextExpiry === undefined || nextExpiry >= NO_EXPIRY_DURATION) return;
    const delay = Number(nextExpiry) * 1000 - Date.now();
    const timer = setTimeout(
      () => setTick((n) => n + 1),
      Math.min(Math.max(delay, 0), MAX_TIMEOUT_MS)
    );
    return () => clearTimeout(timer);
  }, [nextExpiry, tick]);

  // A missing name or holder has a fallback; without these two there is no list.
  const failed = [tokenIds, attesters].find((read) => read.isError);

  return {
    given,
    isLoading:
      [tokenIds, details, owners, attesters].some((read) => read.isLoading) ||
      !!failed?.isFetching,
    isError: !!failed,
    markRevoked,
    refetch: tokenIds.refetch,
    retry: () => failed?.refetch(),
  };
}

export type GivenAttestations = ReturnType<typeof useGivenAttestations>;
