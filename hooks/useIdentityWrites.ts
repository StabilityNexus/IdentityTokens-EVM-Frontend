"use client";

import { useState } from "react";
import {
  useAccount,
  usePublicClient,
  useWriteContract,
  useWaitForTransactionReceipt,
} from "wagmi";
import { isAddressEqual, toHex, type ContractFunctionParameters } from "viem";
import {
  IDENTITY_SYSTEM_ADDRESS,
  IDENTITY_SYSTEM_ABI,
  PROFILE_SYSTEM_ADDRESS,
  PROFILE_SYSTEM_ABI,
  type ProfileMetadata,
} from "@/lib/contracts";
import { donationAmount } from "@/lib/devFee";
import type { FieldUpdate, LinkUpdate } from "@/lib/profileData";
import { useDevFee } from "@/hooks/useIdentityReads";
import { readBlock, seenBlock } from "@/lib/profileOffers";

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

// IdentitySystem Writes

/** Create a root identity (auto-called before first action if needed) */
export function useCreateRootIdentity({ chainId }: { chainId?: number } = {}) {
  const {
    writeContract,
    data: txHash,
    isPending,
    error,
    reset,
  } = useWriteContract();
  const { donationFor, isPreparing } = useDonation(chainId);

  // A reverted transaction fails here, not at send time, so this error has to
  // be surfaced too or the modal confirms forever.
  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash: txHash, chainId });

  const write = async (displayName: string, donate: boolean) => {
    const call = {
      address: IDENTITY_SYSTEM_ADDRESS,
      abi: IDENTITY_SYSTEM_ABI,
      functionName: "createRootIdentity",
      args: [displayName],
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

/** Create a new identity token */
export function useCreateToken() {
  const {
    writeContract,
    data: txHash,
    isPending,
    error,
    reset,
  } = useWriteContract();
  const { donationFor, isPreparing } = useDonation();

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash: txHash });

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
    const call = {
      address: IDENTITY_SYSTEM_ADDRESS,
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
    writeContract({ ...call, value: await donationFor(call, donate) });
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
  const {
    writeContract,
    data: txHash,
    isPending,
    error,
    reset,
  } = useWriteContract();
  const { donationFor, isPreparing } = useDonation();

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash: txHash });

  const write = async (
    tokenId: bigint,
    durationSeconds: bigint,
    donate: boolean
  ) => {
    const call = {
      address: IDENTITY_SYSTEM_ADDRESS,
      abi: IDENTITY_SYSTEM_ABI,
      functionName: "attestToken",
      args: [tokenId, durationSeconds],
    } as const;
    writeContract({ ...call, value: await donationFor(call, donate) });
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
  const {
    writeContract,
    data: txHash,
    isPending,
    error,
    reset,
  } = useWriteContract();
  const { donationFor, isPreparing } = useDonation();

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash: txHash });

  const write = async (tokenId: bigint, donate: boolean) => {
    const call = {
      address: IDENTITY_SYSTEM_ADDRESS,
      abi: IDENTITY_SYSTEM_ABI,
      functionName: "revokeAttestation",
      args: [tokenId],
    } as const;
    writeContract({ ...call, value: await donationFor(call, donate) });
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
  const {
    writeContract,
    data: txHash,
    isPending,
    error,
    reset,
  } = useWriteContract();
  const { donationFor, isPreparing } = useDonation();

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash: txHash });

  const write = async (tokenId: bigint, donate: boolean) => {
    const call = {
      address: IDENTITY_SYSTEM_ADDRESS,
      abi: IDENTITY_SYSTEM_ABI,
      functionName: "flagToken",
      args: [tokenId],
    } as const;
    writeContract({ ...call, value: await donationFor(call, donate) });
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
  const {
    writeContract,
    data: txHash,
    isPending,
    error,
    reset,
  } = useWriteContract();
  const { donationFor, isPreparing } = useDonation();

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash: txHash });

  const write = async (tokenId: bigint, donate: boolean) => {
    const call = {
      address: IDENTITY_SYSTEM_ADDRESS,
      abi: IDENTITY_SYSTEM_ABI,
      functionName: "burnToken",
      args: [tokenId],
    } as const;
    writeContract({ ...call, value: await donationFor(call, donate) });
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
  const {
    writeContract,
    data: txHash,
    isPending,
    error,
    reset,
  } = useWriteContract();
  const { donationFor, isPreparing } = useDonation();

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash: txHash });

  const write = async (
    tokenId: bigint,
    sendingTo: `0x${string}`,
    donate: boolean
  ) => {
    const call = {
      address: IDENTITY_SYSTEM_ADDRESS,
      abi: IDENTITY_SYSTEM_ABI,
      functionName: "transferToken",
      args: [tokenId, sendingTo],
    } as const;
    writeContract({ ...call, value: await donationFor(call, donate) });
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

/** The offer the user confirmed: its recipient and, for accept, its holder. */
export interface ExpectedOffer {
  pending: `0x${string}`;
  owner?: `0x${string}`;
}

/** The offer changed between the confirm and the send, or couldn't be checked. */
export class OfferChangedError extends Error {
  constructor(cause?: unknown) {
    super(
      cause === undefined
        ? "This offer changed since you confirmed it. Check it again before you continue."
        : "Couldn't check the offer before sending. Try again.",
      { cause }
    );
    this.name = "OfferChangedError";
  }
}

function useProfileOfferWrite(
  functionName: "acceptProfileTransfer" | "cancelProfileTransfer"
) {
  const {
    writeContract,
    data: txHash,
    isPending,
    error,
    reset,
  } = useWriteContract();
  const { donationFor, isPreparing } = useDonation();
  const publicClient = usePublicClient();
  const [changed, setChanged] = useState<OfferChangedError | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  const {
    data: receipt,
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash: txHash });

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
    setChanged(null);
    if (!publicClient) {
      setChanged(new OfferChangedError(new Error("No RPC client")));
      return;
    }
    setIsChecking(true);
    try {
      // At the highest block this tab has seen, so a node behind it fails
      // rather than reporting a change that is only its lag.
      const blockNumber = readBlock(
        await publicClient.getBlockNumber(),
        seenBlock(publicClient.chain.id)
      );
      const read = (name: "pendingProfileTransfer" | "ownerOf") =>
        publicClient.readContract({
          address: IDENTITY_SYSTEM_ADDRESS,
          abi: IDENTITY_SYSTEM_ABI,
          functionName: name,
          args: [tokenId],
          blockNumber,
        });
      const pending = await read("pendingProfileTransfer");
      // An open offer means the token exists, so ownerOf can't revert here.
      const owner =
        expected.owner && isAddressEqual(pending, expected.pending)
          ? await read("ownerOf")
          : undefined;
      if (
        !isAddressEqual(pending, expected.pending) ||
        (expected.owner && owner && !isAddressEqual(owner, expected.owner))
      ) {
        setChanged(new OfferChangedError());
        return;
      }
    } catch (cause) {
      setChanged(new OfferChangedError(cause));
      return;
    } finally {
      setIsChecking(false);
    }
    const call = {
      address: IDENTITY_SYSTEM_ADDRESS,
      abi: IDENTITY_SYSTEM_ABI,
      functionName,
      args: [tokenId],
    } as const;
    writeContract({ ...call, value: await donationFor(call, donate) });
  };

  return {
    write,
    txHash,
    /** Block of the confirmed transaction, once it has landed */
    receiptBlock: receipt?.blockNumber,
    isPending: isChecking || isPreparing || isPending,
    isConfirming,
    isSuccess,
    isLoading: isChecking || isPreparing || isPending || isConfirming,
    error: changed ?? error ?? receiptError,
    reset: () => {
      setChanged(null);
      reset();
    },
  };
}

// ProfileSystem Writes

/** Create a profile (calls ProfileSystem which internally mints via IdentitySystem) */
export function useCreateProfile() {
  const {
    writeContract,
    data: txHash,
    isPending,
    error,
    reset,
  } = useWriteContract();
  const { donationFor, isPreparing } = useDonation();

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash: txHash });

  const write = async (
    data: ProfileMetadata,
    links: LinkUpdate[],
    donate: boolean
  ) => {
    const call = {
      address: PROFILE_SYSTEM_ADDRESS,
      abi: PROFILE_SYSTEM_ABI,
      functionName: "createProfile",
      args: [data, links],
    } as const;
    writeContract({ ...call, value: await donationFor(call, donate) });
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
  const {
    writeContract,
    data: txHash,
    isPending,
    error,
    reset,
  } = useWriteContract();
  const { donationFor, isPreparing } = useDonation();

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash: txHash });

  const write = async (
    tokenId: bigint,
    fields: FieldUpdate[],
    links: LinkUpdate[],
    donate: boolean
  ) => {
    const call = {
      address: PROFILE_SYSTEM_ADDRESS,
      abi: PROFILE_SYSTEM_ABI,
      functionName: "updateProfile",
      args: [tokenId, fields, links],
    } as const;
    writeContract({ ...call, value: await donationFor(call, donate) });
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
  const {
    writeContract,
    data: txHash,
    isPending,
    error,
    reset,
    variables,
  } = useWriteContract();

  const {
    isLoading: isConfirming,
    isSuccess,
    error: receiptError,
  } = useWaitForTransactionReceipt({ hash: txHash });

  const write = (call: DevFeeCall) => {
    writeContract({
      address: IDENTITY_SYSTEM_ADDRESS,
      abi: IDENTITY_SYSTEM_ABI,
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
