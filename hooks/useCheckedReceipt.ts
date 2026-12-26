"use client";

import { useState } from "react";
import type { Hash } from "viem";
import { useWaitForTransactionReceipt } from "wagmi";
import { isDifferentTransaction, receiptOutcome } from "@/lib/receipt";

/**
 * A transaction's receipt, judged by `receiptOutcome`. wagmi already throws
 * on a revert, but the status is checked too, and a replacement resolves
 * with the replacement's receipt, which wagmi would report as success.
 */
export function useCheckedReceipt({
  hash,
  chainId,
}: {
  hash?: Hash;
  chainId?: number;
}) {
  // The original hash of a transaction replaced by a different one
  const [replacedHash, setReplacedHash] = useState<Hash>();
  const query = useWaitForTransactionReceipt({
    hash,
    chainId,
    onReplaced: ({ reason, replacedTransaction }) => {
      if (isDifferentTransaction(reason))
        setReplacedHash(replacedTransaction.hash);
    },
  });

  const outcome = receiptOutcome({
    data: query.data,
    error: query.error,
    replaced: hash !== undefined && replacedHash === hash,
  });
  return { ...outcome, isLoading: query.isLoading };
}
