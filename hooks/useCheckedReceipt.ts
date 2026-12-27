"use client";

import { useState } from "react";
import type { Hash } from "viem";
import { useWaitForTransactionReceipt } from "wagmi";
import { receiptOutcome, replacedHashOf } from "@/lib/receipt";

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
  const query = useWaitForTransactionReceipt({
    hash,
    chainId,
    onReplaced: (replacement) => {
      const replaced = replacedHashOf(replacement);
      if (replaced) setReplacedHash(replaced);
    },
  });

  return receiptOutcome({
    data: query.data,
    error: query.error,
    replaced: hash !== undefined && replacedHash === hash,
    isLoading: query.isLoading,
  });
}
