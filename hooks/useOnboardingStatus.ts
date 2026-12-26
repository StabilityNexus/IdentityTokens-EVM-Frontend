"use client";

import { useAccount } from "wagmi";
import { useRootId } from "./useIdentityReads";
import { useIsMounted } from "./useIsMounted";
import { useSystemAddresses } from "./useSystemAddresses";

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

  // A chain in the wagmi config with no deployment (polygon today) disables
  // the read, so without an explicit error `isResolved` never turns true and
  // the app stays on "Checking your identity…" forever.
  const systemAddresses = useSystemAddresses();
  const deploymentError =
    gatedIsConnected && !systemAddresses
      ? new Error("Contracts are not deployed on this chain")
      : null;
  const resolvedError = error ?? deploymentError;

  const hasRootIdentity = !!rootId && rootId > 0n;

  return {
    address: gatedAddress,
    isConnected: gatedIsConnected,
    hasRootIdentity,
    rootId: rootId ?? null,

    /** The read has answered, or failed and never will — safe to redirect. */
    isResolved: gatedIsConnected && (isSuccess || !!resolvedError),

    /** False on error: a flaky RPC must never prompt a second root identity. */
    needsOnboarding: gatedIsConnected && isSuccess && !hasRootIdentity,

    isLoading,
    error: resolvedError,
    refetchRootId,
  };
}
