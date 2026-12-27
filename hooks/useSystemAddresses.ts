"use client";

import { useAccount, useChainId, useConfig } from "wagmi";
import { SYSTEM_ADDRESSES, type SystemAddresses } from "@/lib/contracts";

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

  // Implicit reads use wagmi's configured client, which falls back to the last
  // configured chain for an unsupported wallet chain. Don't hand out addresses
  // for a chain we cannot actually call.
  if (!chains.some((chain) => chain.id === resolvedChainId)) return undefined;
  return SYSTEM_ADDRESSES[resolvedChainId];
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
