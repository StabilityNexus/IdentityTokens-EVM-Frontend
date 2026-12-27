"use client";

import { useCallback, useEffect, useState } from "react";
import {
  useAccount,
  usePublicClient,
  useWriteContract,
  useWaitForTransactionReceipt,
} from "wagmi";
import {
  toHex,
  type Address,
  type ContractFunctionParameters,
  type Hash,
} from "viem";
import {
  IDENTITY_SYSTEM_ABI,
  PROFILE_SYSTEM_ABI,
  type ProfileMetadata,
} from "@/lib/contracts";
import { donationAmount } from "@/lib/devFee";
import type { FieldUpdate, LinkUpdate } from "@/lib/profileData";
import { useDevFee } from "@/hooks/useIdentityReads";
import {
  useIdentitySystemAddress,
  useProfileSystemAddress,
} from "@/hooks/useSystemAddresses";
import {
  latestAttempt,
  offerStillMatches,
  type ExpectedOffer,
} from "@/lib/profileOffers";

/**
 * The optional donation to AOSSIE for one call: its estimated gas fee times the
 * devFee percentage. Nothing is donated when the box is unticked, when devFee
 * has not loaded, or when the estimate fails (the wallet then reports why).
 */
function useDonation(chainId?: number) {
  const publicClient = usePublicClient({ chainId });
  const { address } = useAccount();
  const { data: devFee } = useDevFee(chainId);
  const [isPreparing, setIsPreparing] = useState(false);

  const donationFor = async (
    call: ContractFunctionParameters,
    donate: boolean
  ): Promise<bigint | undefined> => {
    if (!donate || !devFee || !publicClient || !address) return undefined;

    setIsPreparing(true);
    try {
      const [gas, gasPrice] = await Promise.all([
        publicClient.estimateContractGas({ ...call, account: address }),
        // eth_gasPrice works with and without EIP-1559 (Ethereum Classic has none)
        publicClient.getGasPrice(),
      ]);
      return donationAmount(gas, gasPrice, devFee);
    } catch {
      return undefined;
    } finally {
      setIsPreparing(false);
    }
  };

  return { donationFor, isPreparing };
}

/**
 * A chain without a deployment cannot send a transaction. Throw-free by
 * design: `write` is async and callers don't await or catch it, so reporting
 * the missing deployment through `error` is what surfaces it in the modal.
 */
function useDeployedContract<T extends Address | undefined>(
  address: T,
  name: string
) {
  const {
    writeContract,
    data: txHash,
    isPending,
    error,
    reset,
    variables,
  } = useWriteContract();
  const [deploymentError, setDeploymentError] = useState<Error | null>(null);

  // A type guard so callers get both the error state and a narrowed address.
  const ensureDeployed = (addr: T): addr is NonNullable<T> => {
    if (addr) {
      setDeploymentError(null);
      return true;
    }
    setDeploymentError(new Error(`${name} is not deployed on this chain`));
    return false;
  };

  const resetWrite = useCallback(() => {
    setDeploymentError(null);
    reset();
  }, [reset]);

  return {
    writeContract,
    txHash,
    isPending,
    error: deploymentError ?? error,
    reset: resetWrite,
    ensureDeployed,
    variables,
    // Keep receipt tracking pinned to the chain the write was submitted on,
    // even if the wallet switches chains afterwards.
    submittedChainId: variables?.chainId as number | undefined,
  };
}

// IdentitySystem Writes

/** Create a root identity (auto-called before first action if needed) */
export function useCreateRootIdentity({ chainId }: { chainId?: number } = {}) {
  const { chainId: accountChainId } = useAccount();
  const writeChainId = chainId ?? accountChainId;
  const identity = useIdentitySystemAddress(writeChainId);
  const {
    writeContract,
    txHash,
    isPending,
    error,
    reset,
    ensureDeployed,
    submittedChainId,
  } = useDeployedContract(identity, "IdentitySystem");
  const { donationFor, isPreparing } = useDonation(writeChainId);

  // A reverted transaction fails here, not at send time, so this error has to
  // be surfaced too or the modal confirms forever.
  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: submittedChainId ?? writeChainId,
  });

  const write = async (displayName: string, donate: boolean) => {
    if (!ensureDeployed(identity)) return;
    const call = {
      address: identity,
      abi: IDENTITY_SYSTEM_ABI,
      functionName: "createRootIdentity",
      args: [displayName],
    } as const;
    writeContract({
      ...call,
      chainId: writeChainId,
      value: await donationFor(call, donate),
    });
  };

  return {
    write,
    txHash,
    isPending: isPreparing || isPending,
    isConfirming,
    isSuccess,
    isLoading: isPreparing || isPending || isConfirming,
    error: error ?? receiptError,
    reset,
  };
}

/** Create a new identity token */
export function useCreateToken() {
  const { chainId } = useAccount();
  const identity = useIdentitySystemAddress();
  const {
    writeContract,
    txHash,
    isPending,
    error,
    reset,
    ensureDeployed,
    submittedChainId,
  } = useDeployedContract(identity, "IdentitySystem");
  const { donationFor, isPreparing } = useDonation(chainId);

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: submittedChainId ?? chainId,
  });

  const write = async (
    params: {
      tokenName: string;
      tokenType: string;
      tokenValue: string;
      about: string;
      validUntil: bigint;
    },
    donate: boolean
  ) => {
    if (!ensureDeployed(identity)) return;
    const call = {
      address: identity,
      abi: IDENTITY_SYSTEM_ABI,
      functionName: "createToken",
      args: [
        params.tokenName,
        params.tokenType,
        toHex(params.tokenValue),
        params.about,
        params.validUntil,
      ],
    } as const;
    writeContract({ ...call, chainId, value: await donationFor(call, donate) });
  };

  return {
    write,
    txHash,
    isPending: isPreparing || isPending,
    isConfirming,
    isSuccess,
    isLoading: isPreparing || isPending || isConfirming,
    error: error ?? receiptError,
    reset,
  };
}

/** Attest a token with a user-selected duration (in seconds) */
export function useAttestToken() {
  const { chainId } = useAccount();
  const identity = useIdentitySystemAddress();
  const {
    writeContract,
    txHash,
    isPending,
    error,
    reset,
    ensureDeployed,
    submittedChainId,
  } = useDeployedContract(identity, "IdentitySystem");
  const { donationFor, isPreparing } = useDonation(chainId);

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: submittedChainId ?? chainId,
  });

  const write = async (
    tokenId: bigint,
    durationSeconds: bigint,
    donate: boolean
  ) => {
    if (!ensureDeployed(identity)) return;
    const call = {
      address: identity,
      abi: IDENTITY_SYSTEM_ABI,
      functionName: "attestToken",
      args: [tokenId, durationSeconds],
    } as const;
    writeContract({ ...call, chainId, value: await donationFor(call, donate) });
  };

  return {
    write,
    txHash,
    isPending: isPreparing || isPending,
    isConfirming,
    isSuccess,
    isLoading: isPreparing || isPending || isConfirming,
    error: error ?? receiptError,
    reset,
  };
}

/** Revoke your active attestation on a token */
export function useRevokeAttestation() {
  const { chainId } = useAccount();
  const identity = useIdentitySystemAddress();
  const {
    writeContract,
    txHash,
    isPending,
    error,
    reset,
    ensureDeployed,
    submittedChainId,
  } = useDeployedContract(identity, "IdentitySystem");
  const { donationFor, isPreparing } = useDonation(chainId);

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: submittedChainId ?? chainId,
  });

  const write = async (tokenId: bigint, donate: boolean) => {
    if (!ensureDeployed(identity)) return;
    const call = {
      address: identity,
      abi: IDENTITY_SYSTEM_ABI,
      functionName: "revokeAttestation",
      args: [tokenId],
    } as const;
    writeContract({ ...call, chainId, value: await donationFor(call, donate) });
  };

  return {
    write,
    txHash,
    isPending: isPreparing || isPending,
    isConfirming,
    isSuccess,
    isLoading: isPreparing || isPending || isConfirming,
    error: error ?? receiptError,
    reset,
  };
}

/** Flag a token */
export function useFlagToken() {
  const { chainId } = useAccount();
  const identity = useIdentitySystemAddress();
  const {
    writeContract,
    txHash,
    isPending,
    error,
    reset,
    ensureDeployed,
    submittedChainId,
  } = useDeployedContract(identity, "IdentitySystem");
  const { donationFor, isPreparing } = useDonation(chainId);

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: submittedChainId ?? chainId,
  });

  const write = async (tokenId: bigint, donate: boolean) => {
    if (!ensureDeployed(identity)) return;
    const call = {
      address: identity,
      abi: IDENTITY_SYSTEM_ABI,
      functionName: "flagToken",
      args: [tokenId],
    } as const;
    writeContract({ ...call, chainId, value: await donationFor(call, donate) });
  };

  return {
    write,
    txHash,
    isPending: isPreparing || isPending,
    isConfirming,
    isSuccess,
    isLoading: isPreparing || isPending || isConfirming,
    error: error ?? receiptError,
    reset,
  };
}

/** Burn (permanently destroy) a token */
export function useBurnToken() {
  const { chainId } = useAccount();
  const identity = useIdentitySystemAddress();
  const {
    writeContract,
    txHash,
    isPending,
    error,
    reset,
    ensureDeployed,
    submittedChainId,
  } = useDeployedContract(identity, "IdentitySystem");
  const { donationFor, isPreparing } = useDonation(chainId);

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: submittedChainId ?? chainId,
  });

  const write = async (tokenId: bigint, donate: boolean) => {
    if (!ensureDeployed(identity)) return;
    const call = {
      address: identity,
      abi: IDENTITY_SYSTEM_ABI,
      functionName: "burnToken",
      args: [tokenId],
    } as const;
    writeContract({ ...call, chainId, value: await donationFor(call, donate) });
  };

  return {
    write,
    txHash,
    isPending: isPreparing || isPending,
    isConfirming,
    isSuccess,
    isLoading: isPreparing || isPending || isConfirming,
    error: error ?? receiptError,
    reset,
  };
}

/** Transfer a token to another wallet; a profile token is only offered until the recipient accepts it */
export function useTransferToken() {
  const { chainId } = useAccount();
  const identity = useIdentitySystemAddress();
  const {
    writeContract,
    txHash,
    isPending,
    error,
    reset,
    ensureDeployed,
    submittedChainId,
  } = useDeployedContract(identity, "IdentitySystem");
  const { donationFor, isPreparing } = useDonation(chainId);

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: submittedChainId ?? chainId,
  });

  const write = async (
    tokenId: bigint,
    sendingTo: `0x${string}`,
    donate: boolean
  ) => {
    if (!ensureDeployed(identity)) return;
    const call = {
      address: identity,
      abi: IDENTITY_SYSTEM_ABI,
      functionName: "transferToken",
      args: [tokenId, sendingTo],
    } as const;
    writeContract({ ...call, chainId, value: await donationFor(call, donate) });
  };

  return {
    write,
    txHash,
    isPending: isPreparing || isPending,
    isConfirming,
    isSuccess,
    isLoading: isPreparing || isPending || isConfirming,
    error: error ?? receiptError,
    reset,
  };
}

/** Accept a profile token offered to the connected wallet */
export function useAcceptProfileTransfer() {
  return useProfileOfferWrite("acceptProfileTransfer");
}

/** Withdraw the pending offer of a profile token the connected wallet holds */
export function useCancelProfileTransfer() {
  return useProfileOfferWrite("cancelProfileTransfer");
}

/** The offer changed between the confirm and the send, or couldn't be checked. */
export class OfferChangedError extends Error {
  constructor(cause?: unknown) {
    super(
      cause === undefined
        ? "This transfer changed since you confirmed it. Check it again before you continue."
        : "Couldn't check the transfer before sending. Try again.",
      { cause }
    );
    this.name = "OfferChangedError";
  }
}

function useProfileOfferWrite(
  functionName: "acceptProfileTransfer" | "cancelProfileTransfer"
) {
  const { chainId: accountChainId } = useAccount();
  const identity = useIdentitySystemAddress();
  const { writeContract, isPending, error, reset, ensureDeployed } =
    useDeployedContract(identity, "IdentitySystem");
  const { donationFor, isPreparing } = useDonation(accountChainId);
  const publicClient = usePublicClient({ chainId: accountChainId });
  // The send is bound to the account that started it: a wallet switched to
  // another account meanwhile refuses it instead of prompting that account.
  const { address: account } = useAccount();
  const [changed, setChanged] = useState<OfferChangedError | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  // The last transaction sent and the chain it went to, set together once the
  // wallet returns its hash: its receipt is looked up there even if the
  // wallet switches networks before it lands, and a later attempt that is
  // rejected or fails can't pair this hash with another chain.
  const [sent, setSent] = useState<{ hash: Hash; chainId: number }>();
  // reset() and a newer attempt end the one in flight: it stops at its next
  // step instead of opening a wallet prompt or recording an old hash.
  const [attempts] = useState(latestAttempt);
  // Unmounting ends it too, so a check still running can't prompt after.
  useEffect(() => () => attempts.cancel(), [attempts]);

  const {
    data: receipt,
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({
    hash: sent?.hash,
    chainId: sent?.chainId,
  });

  /**
   * The contract takes only the token id, so the offer shown is re-read just
   * before sending: if it was replaced or accepted elsewhere since the
   * confirm, nothing is sent. A change in the seconds before the block lands
   * can still slip through; binding the offer itself would need the contract.
   */
  const write = async (
    tokenId: bigint,
    donate: boolean,
    expected: ExpectedOffer
  ) => {
    const isCurrent = attempts.start();
    const from = account;
    setChanged(null);
    setSent(undefined);
    if (!identity || !ensureDeployed(identity)) return;
    if (!publicClient) {
      setChanged(new OfferChangedError(new Error("No RPC client")));
      return;
    }
    // The send is bound to the chain checked here: if the wallet switches
    // networks meanwhile, wagmi refuses it instead of sending it there.
    const chainId = publicClient.chain.id;
    const call = {
      address: identity,
      abi: IDENTITY_SYSTEM_ABI,
      functionName,
      args: [tokenId],
    } as const;
    setIsChecking(true);
    try {
      // The donation is prepared first, so the offer check below is the last
      // thing awaited before the send.
      const value = await donationFor(call, donate);
      if (!isCurrent()) return;
      const read =
        (name: "pendingProfileTransfer" | "ownerOf") =>
        (id: bigint, blockNumber: bigint) =>
          publicClient.readContract({
            address: identity,
            abi: IDENTITY_SYSTEM_ABI,
            functionName: name,
            args: [id],
            blockNumber,
          });
      // Uncached, so the head isn't older than the offer the user saw
      const latest = await publicClient.getBlockNumber({ cacheTime: 0 });
      if (!isCurrent()) return;
      const matches = await offerStillMatches({
        chainId,
        tokenId,
        expected,
        latest,
        readPending: read("pendingProfileTransfer"),
        readOwner: read("ownerOf"),
      });
      if (!isCurrent()) return;
      if (!matches) {
        setChanged(new OfferChangedError());
        return;
      }
      writeContract(
        { ...call, chainId, value, account: from },
        {
          onSuccess: (hash) => {
            if (isCurrent()) setSent({ hash, chainId });
          },
        }
      );
    } catch (cause) {
      if (isCurrent()) setChanged(new OfferChangedError(cause));
    } finally {
      if (isCurrent()) setIsChecking(false);
    }
  };

  return {
    write,
    txHash: sent?.hash,
    /** Block of the confirmed transaction, once it has landed */
    receiptBlock: receipt?.blockNumber,
    /** The chain that block is on: the one the transaction was sent to */
    receiptChainId: sent?.chainId,
    isPending: isChecking || isPreparing || isPending,
    isConfirming,
    isSuccess,
    isLoading: isChecking || isPreparing || isPending || isConfirming,
    error: changed ?? error ?? receiptError,
    reset: () => {
      attempts.cancel();
      setChanged(null);
      setSent(undefined);
      setIsChecking(false);
      reset();
    },
  };
}

// ProfileSystem Writes

/** Create a profile (calls ProfileSystem which internally mints via IdentitySystem) */
export function useCreateProfile() {
  const { chainId } = useAccount();
  const profile = useProfileSystemAddress();
  const {
    writeContract,
    txHash,
    isPending,
    error,
    reset,
    ensureDeployed,
    submittedChainId,
  } = useDeployedContract(profile, "ProfileSystem");
  const { donationFor, isPreparing } = useDonation(chainId);

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: submittedChainId ?? chainId,
  });

  const write = async (
    data: ProfileMetadata,
    links: LinkUpdate[],
    donate: boolean
  ) => {
    if (!ensureDeployed(profile)) return;
    const call = {
      address: profile,
      abi: PROFILE_SYSTEM_ABI,
      functionName: "createProfile",
      args: [data, links],
    } as const;
    writeContract({ ...call, chainId, value: await donationFor(call, donate) });
  };

  return {
    write,
    txHash,
    isPending: isPreparing || isPending,
    isConfirming,
    isSuccess,
    isLoading: isPreparing || isPending || isConfirming,
    error: error ?? receiptError,
    reset,
  };
}

/** Edit a profile — only the given fields and links are written */
export function useUpdateProfile() {
  const { chainId } = useAccount();
  const profile = useProfileSystemAddress();
  const {
    writeContract,
    txHash,
    isPending,
    error,
    reset,
    ensureDeployed,
    submittedChainId,
  } = useDeployedContract(profile, "ProfileSystem");
  const { donationFor, isPreparing } = useDonation(chainId);

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: submittedChainId ?? chainId,
  });

  const write = async (
    tokenId: bigint,
    fields: FieldUpdate[],
    links: LinkUpdate[],
    donate: boolean
  ) => {
    if (!ensureDeployed(profile)) return;
    const call = {
      address: profile,
      abi: PROFILE_SYSTEM_ABI,
      functionName: "updateProfile",
      args: [tokenId, fields, links],
    } as const;
    writeContract({ ...call, chainId, value: await donationFor(call, donate) });
  };

  return {
    write,
    txHash,
    isPending: isPreparing || isPending,
    isConfirming,
    isSuccess,
    isLoading: isPreparing || isPending || isConfirming,
    error: error ?? receiptError,
    reset,
  };
}

// Dev fee Writes (only the dev wallet, or the proposed dev for acceptDev)

type DevFeeCall =
  | { functionName: "withdrawDevFees" }
  | { functionName: "setDevFee"; args: readonly [bigint] }
  | { functionName: "setDevFeeReceiver"; args: readonly [`0x${string}`] }
  | { functionName: "proposeDev"; args: readonly [`0x${string}`] }
  | { functionName: "acceptDev" };

/** One dev action at a time; `functionName` says which one the status is for */
export function useDevFeeWrite() {
  const { chainId } = useAccount();
  const identity = useIdentitySystemAddress();
  const {
    writeContract,
    txHash,
    isPending,
    error,
    reset,
    ensureDeployed,
    variables,
    submittedChainId,
  } = useDeployedContract(identity, "IdentitySystem");

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: submittedChainId ?? chainId,
  });

  const write = (call: DevFeeCall) => {
    if (!ensureDeployed(identity)) return;
    writeContract({
      address: identity,
      abi: IDENTITY_SYSTEM_ABI,
      chainId,
      ...call,
    });
  };

  return {
    write,
    functionName: variables?.functionName as
      | DevFeeCall["functionName"]
      | undefined,
    txHash,
    isPending,
    isConfirming,
    isSuccess,
    isLoading: isPending || isConfirming,
    error: error ?? receiptError,
    reset,
  };
}
