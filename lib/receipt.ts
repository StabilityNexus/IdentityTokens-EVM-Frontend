/** One instance, so the error's identity stays the same across renders. */
const REPLACED_ERROR = new Error(
  "This transaction was cancelled or replaced in the wallet, so it didn't go through."
);

/**
 * What a receipt query means for the UI: success only when this transaction
 * landed and succeeded. A replacement other than a fee bump ("repriced") fails
 * it with its own message and stops loading: if the replacement reverted,
 * wagmi throws that revert and react-query's retry waits for the original,
 * which never lands. A fee bump that reverted stops loading the same way,
 * with wagmi's error. A failed refetch after success isn't an error.
 */
export function receiptOutcome<R extends { status: "success" | "reverted" }>({
  data,
  error,
  replaced,
  repricedFailure = null,
  isLoading,
}: {
  data: R | undefined;
  error: Error | null;
  /** The transaction was replaced by a different one (not a fee bump) */
  replaced: boolean;
  /** The query's failure after this send's fee bump reverted */
  repricedFailure?: Error | null;
  isLoading: boolean;
}): {
  data: R | undefined;
  isSuccess: boolean;
  error: Error | null;
  isLoading: boolean;
} {
  const succeeded = data?.status === "success" && !replaced;
  return {
    isLoading: isLoading && !replaced && !repricedFailure,
    data: succeeded ? data : undefined,
    isSuccess: succeeded,
    error: succeeded
      ? null
      : replaced
        ? REPLACED_ERROR
        : (error ?? repricedFailure),
  };
}

function isDifferentTransaction(
  reason: "repriced" | "cancelled" | "replaced"
): boolean {
  return reason !== "repriced";
}

/**
 * From viem's `onReplaced`: the hash of the send that was replaced
 * (`replacedTransaction`), when the replacement means it didn't go through.
 */
export function replacedHashOf(replacement: {
  reason: "repriced" | "cancelled" | "replaced";
  replacedTransaction: { hash: `0x${string}` };
}): `0x${string}` | undefined {
  return isDifferentTransaction(replacement.reason)
    ? replacement.replacedTransaction.hash
    : undefined;
}

/** The same, for a fee bump whose receipt reverted. */
export function revertedRepriceHashOf(replacement: {
  reason: "repriced" | "cancelled" | "replaced";
  replacedTransaction: { hash: `0x${string}` };
  transactionReceipt: { status: "success" | "reverted" };
}): `0x${string}` | undefined {
  return replacement.reason === "repriced" &&
    replacement.transactionReceipt.status === "reverted"
    ? replacement.replacedTransaction.hash
    : undefined;
}
