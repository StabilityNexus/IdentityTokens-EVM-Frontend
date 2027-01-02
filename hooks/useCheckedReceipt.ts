"use client";

import { useState } from "react";
import type { Hash } from "viem";
import { useWaitForTransactionReceipt } from "wagmi";
import {
  receiptOutcome,
  replacedHashOf,
  revertedRepriceHashOf,
} from "@/lib/receipt";

/**
 * A transaction's receipt, judged by receiptOutcome: viem resolves a replaced
 * send with the replacement's receipt, which can read as success.
 */
export function useCheckedReceipt({
  hash,
  chainId,
}: {
  hash?: Hash;
  chainId?: number;
}) {
  // The original hash of a transaction replaced by a different one. Never
  // reset: it is compared against the current `hash` below, so a stale value
  // from an earlier send can't mark a later one as replaced.
  const [replacedHash, setReplacedHash] = useState<Hash>();
  // The same, for a fee bump that reverted
  const [revertedRepriceHash, setRevertedRepriceHash] = useState<Hash>();
  const query = useWaitForTransactionReceipt({
    hash,
    chainId,
    onReplaced: (replacement) => {
      const replaced = replacedHashOf(replacement);
      if (replaced) setReplacedHash(replaced);
      const reverted = revertedRepriceHashOf(replacement);
      if (reverted) setRevertedRepriceHash(reverted);
    },
  });

  return receiptOutcome({
    data: query.data,
    error: query.error,
    replaced: hash !== undefined && replacedHash === hash,
    repricedFailure:
      hash !== undefined && revertedRepriceHash === hash
        ? query.failureReason
        : null,
    isLoading: query.isLoading,
  });
}
