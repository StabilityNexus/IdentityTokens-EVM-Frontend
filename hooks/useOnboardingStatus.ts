"use client";

import { useAccount } from "wagmi";
import { useRootId } from "./useIdentityReads";
import { useIsMounted } from "./useIsMounted";

/** Whether the connected wallet still has to go through /onboarding. */
// Lighter than `useIdentityGate`, which also reads profile/tokens and writes the store.
export function useOnboardingStatus() {
  const { address, isConnected } = useAccount();
  const mounted = useIsMounted();
  const gatedAddress = mounted ? address : undefined;
  const gatedIsConnected = mounted && isConnected;
  const {
    data: rootId,
    isSuccess,
    isLoading,
    error,
    refetch: refetchRootId,
  } = useRootId(gatedAddress);

  const hasRootIdentity = !!rootId && rootId > 0n;

  return {
    address: gatedAddress,
    isConnected: gatedIsConnected,
    hasRootIdentity,
    rootId: rootId ?? null,

    /** The read has answered, or failed and never will — safe to redirect. */
    isResolved: gatedIsConnected && (isSuccess || !!error),

    /** False on error: a flaky RPC must never prompt a second root identity. */
    needsOnboarding: gatedIsConnected && isSuccess && !hasRootIdentity,

    isLoading,
    error,
    refetchRootId,
  };
}
