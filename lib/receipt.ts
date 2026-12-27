/** One instance, so the error's identity stays the same across renders. */
const REPLACED_ERROR = new Error(
  "This transaction was cancelled or replaced in the wallet, so it didn't go through."
);

/**
 * What a receipt query means for the UI: success only when the transaction
 * itself landed and succeeded. A replacement that cancelled it or sent a
 * different call from the wallet is an error; a fee bump of the same call
 * (viem's "repriced") still counts as the same send. A revert arrives as the
 * query's `error`, because wagmi throws for a reverted receipt; after a
 * replacement that error is the other call's, so the replaced message wins,
 * and it stops loading: the query keeps waiting for a receipt that won't come.
 * Once it succeeded, a later failed refetch of the receipt isn't an error.
 */
export function receiptOutcome<R extends { status: "success" | "reverted" }>({
  data,
  error,
  replaced,
  isLoading,
}: {
  data: R | undefined;
  error: Error | null;
  /** The transaction was replaced by a different one (not a fee bump) */
  replaced: boolean;
  /** The receipt query is still loading */
  isLoading: boolean;
}): {
  data: R | undefined;
  isSuccess: boolean;
  error: Error | null;
  isLoading: boolean;
} {
  const succeeded = data?.status === "success" && !replaced;
  return {
    isLoading: isLoading && !replaced,
    data: succeeded ? data : undefined,
    isSuccess: succeeded,
    error: succeeded ? null : replaced ? REPLACED_ERROR : error,
  };
}

/**
 * Whether a replacement reported by viem means the original send didn't go
 * through: a fee bump of the same call ("repriced") doesn't, the rest do.
 */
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
