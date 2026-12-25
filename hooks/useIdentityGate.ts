"use client";

import { useEffect, useRef } from "react";
import { useAccount } from "wagmi";
import { useAppStore } from "@/store/useAppStore";
import {
  useRootId,
  useRootIdentityView,
  useHasProfile,
  useWalletTokens,
  useProfileTokenId,
  useProfile,
} from "./useIdentityReads";
import { useIsMounted } from "./useIsMounted";
import { useSystemAddresses } from "./useSystemAddresses";

export function useIdentityGate() {
  const { address, isConnected } = useAccount();
  const mounted = useIsMounted();
  const gatedAddress = mounted ? address : undefined;
  const gatedIsConnected = mounted && isConnected;
  const store = useAppStore();

  // Step 1: Get root ID
  const {
    data: rootId,
    isLoading: isRootIdLoading,
    error: rootIdError,
    refetch: refetchRootId,
  } = useRootId(gatedAddress);

  // Step 2: Get root identity view (only if rootId > 0)
  const {
    data: rootView,
    isLoading: isRootViewLoading,
    error: rootViewError,
  } = useRootIdentityView(rootId && rootId > 0n ? rootId : undefined);

  // Step 3: Check profile status
  const {
    data: hasProfile,
    isLoading: isProfileLoading,
    error: hasProfileError,
    refetch: refetchHasProfile,
  } = useHasProfile(gatedAddress);

  // Step 4: Get wallet tokens
  const {
    data: walletTokenIds,
    isLoading: isTokensLoading,
    error: walletTokensError,
    refetch: refetchWalletTokens,
  } = useWalletTokens(gatedAddress);

  // Step 5: Resolve the wallet's PROFILE token in a single read
  const {
    data: rawProfileTokenId,
    isLoading: isProfileTokenIdLoading,
    error: profileTokenIdError,
    refetch: refetchProfileTokenId,
  } = useProfileTokenId(gatedAddress);

  // The contract returns 0 when the wallet holds no profile.
  const profileTokenId =
    rawProfileTokenId && rawProfileTokenId > 0n ? rawProfileTokenId : undefined;

  // Step 6: Get profile data if we have a profile token
  const {
    data: profileData,
    isLoading: isProfileDataLoading,
    error: profileDataError,
  } = useProfile(profileTokenId);

  // Sync to zustand store
  const lastSyncedAddress = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!gatedIsConnected || !gatedAddress) {
      lastSyncedAddress.current = undefined;
      store.clearAll();
      return;
    }

    // Switching accounts must not leave the previous wallet's identity in the
    // store. The setters below only fire once the new account's reads resolve,
    // and there is no "clear root" path, so an account with no root identity
    // would otherwise keep showing the previous account's rootId/displayName.
    if (lastSyncedAddress.current !== gatedAddress) {
      lastSyncedAddress.current = gatedAddress;
      store.clearAll();
    }

    // Set root identity
    if (rootId && rootId > 0n && rootView) {
      store.setRootIdentity(rootId, rootView.displayName);
    }

    // Set profile status
    if (hasProfile !== undefined) {
      store.setHasProfile(!!hasProfile);
    }

    // Set profile data
    if (profileTokenId && profileData) {
      store.setProfile(profileTokenId, {
        name: profileData.name,
        username: profileData.username,
        nationality: profileData.nationality,
        github: profileData.github,
        email: profileData.email,
        discord: profileData.discord,
        xDotCom: profileData.xDotCom,
        websitePortfolioLink: profileData.websitePortfolioLink,
        ens: profileData.ens,
        avatarId: profileData.avatarId,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    gatedIsConnected,
    gatedAddress,
    rootId,
    rootView,
    hasProfile,
    profileTokenId,
    profileData,
  ]);

  // A chain in the wagmi config with no deployment (polygon today) disables
  // every read, so surface that as an error instead of spinning forever.
  // Other failed reads keep retrying and refetching on focus, so folding their
  // pending state into `isLoading` would also leave callers stuck on a spinner.
  const systemAddresses = useSystemAddresses();
  const deploymentError =
    gatedIsConnected && !systemAddresses
      ? new Error("Contracts are not deployed on this chain")
      : null;

  const error =
    deploymentError ??
    rootIdError ??
    rootViewError ??
    hasProfileError ??
    walletTokensError ??
    profileTokenIdError ??
    profileDataError ??
    null;

  const isLoading =
    !error &&
    (isRootIdLoading ||
      isRootViewLoading ||
      isProfileLoading ||
      isTokensLoading ||
      isProfileTokenIdLoading ||
      isProfileDataLoading);

  return {
    // Connection
    isConnected: gatedIsConnected,
    address: gatedAddress,

    // Root Identity
    hasRootIdentity: !!rootId && rootId > 0n,
    rootId: rootId ?? null,
    displayName: rootView?.displayName ?? null,
    rootCreatedAt: rootView?.createdAt ?? null,

    // Profile
    hasProfile: !!hasProfile,
    profileTokenId: profileTokenId ?? null,
    profileData: profileData ?? null,

    // Tokens
    walletTokenIds: walletTokenIds ?? [],

    // Loading
    isLoading,
    error,

    // Refetchers (for invalidation after writes)
    refetchRootId,
    refetchHasProfile,
    refetchWalletTokens,
    refetchProfileTokenId,
  };
}
