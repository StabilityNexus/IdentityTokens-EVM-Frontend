// Self-check for lib/errors.ts — run with `npm run check:errors`.
import assert from "node:assert/strict";
import { getContractErrorMessage } from "../lib/errors.ts";
import { isDifferentTransaction, receiptOutcome } from "../lib/receipt.ts";

// A reverted receipt names only the raw selector; it maps to our message.
assert.equal(
  getContractErrorMessage(
    new Error("Execution reverted with reason: custom error 0x0c296c8a.")
  ),
  "Your identity must be at least 30 days old to flag tokens."
);
// On a geth-style node the raw data sits in the RPC error's `data`, deep in
// the cause chain (the shape viem gives a replayed reverted receipt).
assert.equal(
  getContractErrorMessage({
    name: "CallExecutionError",
    shortMessage: "Execution reverted for an unknown reason.",
    cause: {
      name: "ExecutionRevertedError",
      cause: { name: "RpcRequestError", data: "0x71ed6338" },
    },
  }),
  "This profile transfer is no longer open. It was accepted or cancelled, or the profile was burned."
);
// An error name in the text still maps as before.
assert.equal(
  getContractErrorMessage(new Error("reverted: NoPendingProfileTransfer()")),
  "This profile transfer is no longer open. It was accepted or cancelled, or the profile was burned."
);
// A selector that isn't one of ours falls through to the error's own text.
assert.match(
  getContractErrorMessage(new Error("custom error 0xdeadbeef")),
  /0xdeadbeef/
);

// A cause chain that points back at itself is walked a bounded depth.
{
  const looped = new Error("execution reverted");
  looped.cause = looped;
  assert.equal(typeof getContractErrorMessage(looped), "string");
}

// A receipt counts as success only when it succeeded and wasn't replaced.
{
  const ok = { status: "success" };
  assert.equal(
    receiptOutcome({ data: ok, error: null, replaced: false }).isSuccess,
    true
  );
  assert.equal(
    receiptOutcome({ data: ok, error: null, replaced: false }).data,
    ok
  );
  // wagmi throws for a reverted receipt, so a revert arrives as the error
  const revert = new Error("unknown reason");
  const reverted = receiptOutcome({
    data: undefined,
    error: revert,
    replaced: false,
  });
  assert.equal(reverted.isSuccess, false);
  assert.equal(reverted.error, revert);
  const replaced = receiptOutcome({ data: ok, error: null, replaced: true });
  assert.equal(replaced.isSuccess, false);
  assert.match(replaced.error.message, /cancelled or replaced/);
  const pending = receiptOutcome({
    data: undefined,
    error: null,
    replaced: false,
  });
  assert.deepEqual(pending, { data: undefined, isSuccess: false, error: null });
  // a failed refetch after a confirmed success isn't an error
  const after = receiptOutcome({
    data: ok,
    error: new Error("refetch failed"),
    replaced: false,
  });
  assert.equal(after.isSuccess, true);
  assert.equal(after.error, null);
}

// A fee bump of the same call is still the same send; the rest are not.
assert.equal(isDifferentTransaction("repriced"), false);
assert.equal(isDifferentTransaction("cancelled"), true);
assert.equal(isDifferentTransaction("replaced"), true);

console.log("errors: all checks passed");
