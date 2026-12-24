/**
 * What a receipt query means for the UI: success only when the transaction
 * itself landed and succeeded. A reverted receipt, or a replacement that
 * cancelled it or sent a different call from the wallet, is an error; a fee
 * bump of the same call (viem's "repriced") still counts as the same send.
 * Once it succeeded, a later failed refetch of the receipt isn't an error.
 */
export function receiptOutcome<R extends { status: "success" | "reverted" }>({
  data,
  error,
  replaced,
}: {
  data: R | undefined;
  error: Error | null;
  /** The transaction was replaced by a different one (not a fee bump) */
  replaced: boolean;
}): { data: R | undefined; isSuccess: boolean; error: Error | null } {
  const succeeded = data?.status === "success" && !replaced;
  return {
    data: succeeded ? data : undefined,
    isSuccess: succeeded,
    error: succeeded
      ? null
      : (error ??
        (replaced
          ? new Error(
              "This transaction was cancelled or replaced in the wallet, so it didn't go through."
            )
          : data && !succeeded
            ? new Error("The transaction reverted.")
            : null)),
  };
}
