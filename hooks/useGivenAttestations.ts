"use client";

import { useMemo } from "react";
import { useReadContract } from "wagmi";
import { IDENTITY_SYSTEM_ABI } from "@/lib/contracts";
import { listGivenAttestations } from "@/lib/helpers";
import {
  useMultipleAttesters,
  useMultipleTokenDetails,
  useMultipleTokenOwners,
} from "./useIdentityReads";
import { useIdentitySystemAddress } from "./useSystemAddresses";
import type { TokenTuple } from "./useWalletTokenList";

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

  const given = useMemo(() => {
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
    return listGivenAttestations(tokens, rootId);
  }, [rootId, ids, details.data, owners.data, attesters.data]);

  // A missing name or holder has a fallback; without these two there is no list.
  const failed = [tokenIds, attesters].find((read) => read.isError);

  return {
    given,
    isLoading:
      [tokenIds, details, owners, attesters].some((read) => read.isLoading) ||
      !!failed?.isFetching,
    isError: !!failed,
    refetch: tokenIds.refetch,
    retry: () => failed?.refetch(),
  };
}

export type GivenAttestations = ReturnType<typeof useGivenAttestations>;
