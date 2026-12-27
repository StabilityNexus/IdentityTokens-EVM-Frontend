"use client";

import { useAccount, useChainId, useConfig } from "wagmi";
import { resolveSystemAddresses, type SystemAddresses } from "@/lib/contracts";

export const MISSING_DEPLOYMENT_ERROR =
  "Contracts are not deployed on this chain";

export { resolveSystemAddresses };

/**
 * The contract addresses for the chain a hook is calling. Pass `chainId` when
 * reading another chain, as `/claim` does; otherwise the connected chain is
 * used. Undefined means the contracts are not deployed on that chain, or that
 * the chain is not configured in wagmi.
 */
export function useSystemAddresses(
  chainId?: number
): SystemAddresses | undefined {
  const { chains } = useConfig();
  const { chainId: accountChainId } = useAccount();
  const configuredChainId = useChainId();
  const resolvedChainId = chainId ?? accountChainId ?? configuredChainId;

  return resolveSystemAddresses(
    resolvedChainId,
    chains.map((chain) => chain.id)
  );
}

/** A missing-deployment error for the active chain, or null when usable. */
export function useMissingDeploymentError(
  chainId?: number,
  enabled = true
): Error | null {
  const addresses = useSystemAddresses(chainId);
  return enabled && !addresses ? new Error(MISSING_DEPLOYMENT_ERROR) : null;
}

/** IdentitySystem address for a chain, or undefined when it has no deployment. */
export function useIdentitySystemAddress(
  chainId?: number
): `0x${string}` | undefined {
  return useSystemAddresses(chainId)?.identity;
}

/** ProfileSystem address for a chain, or undefined when it has no deployment. */
export function useProfileSystemAddress(
  chainId?: number
): `0x${string}` | undefined {
  return useSystemAddresses(chainId)?.profile;
}
