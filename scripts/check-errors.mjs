// Self-check for lib/errors.ts and lib/receipt.ts — run with `npm run check:errors`.
import assert from "node:assert/strict";
import { getContractErrorMessage } from "../lib/errors.ts";
import { createPublicClient, custom } from "viem";
import { waitForTransactionReceipt } from "viem/actions";
import {
  isDifferentTransaction,
  receiptOutcome,
  replacedHashOf,
} from "../lib/receipt.ts";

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

// A replacement that sends a different call and reverts: the revert is the
// other call's, so the replaced message wins over the query's error.
{
  const otherRevert = receiptOutcome({
    data: undefined,
    error: new Error("reverted: NotPendingProfileRecipient()"),
    replaced: true,
  });
  assert.equal(otherRevert.isSuccess, false);
  assert.match(otherRevert.error.message, /cancelled or replaced/);
}

// What the hook records comes from viem's own onReplaced, run here against a
// stub RPC: the original send is never mined, and the block holds a
// replacement from the same sender and nonce. The recorded hash must be the
// original's (the one the hook compares), and a fee bump records nothing.
{
  const FROM = "0x00000000000000000000000000000000000000aa";
  const TO = "0x00000000000000000000000000000000000000bb";
  const ORIGINAL = `0x${"11".repeat(32)}`;
  const REPLACEMENT = `0x${"22".repeat(32)}`;
  const tx = (hash, fields) => ({
    hash,
    from: FROM,
    to: TO,
    nonce: "0x5",
    value: "0x0",
    input: "0x1234",
    gas: "0x5208",
    gasPrice: "0x1",
    type: "0x0",
    blockHash: null,
    blockNumber: null,
    transactionIndex: null,
    v: "0x1b",
    r: "0x1",
    s: "0x1",
    ...fields,
  });
  const recordedFor = async (replacement) => {
    const request = async ({ method, params }) => {
      if (method === "eth_chainId") return "0x7a69";
      if (method === "eth_blockNumber") return "0x10";
      if (method === "eth_getTransactionByHash")
        return params[0] === ORIGINAL ? tx(ORIGINAL) : null;
      if (method === "eth_getTransactionReceipt") {
        if (params[0] !== REPLACEMENT) return null;
        return {
          transactionHash: REPLACEMENT,
          blockHash: `0x${"33".repeat(32)}`,
          blockNumber: "0x10",
          transactionIndex: "0x0",
          from: FROM,
          to: replacement.to ?? TO,
          status: "0x1",
          logs: [],
          logsBloom: `0x${"00".repeat(256)}`,
          cumulativeGasUsed: "0x5208",
          gasUsed: "0x5208",
          effectiveGasPrice: "0x2",
          contractAddress: null,
          type: "0x0",
        };
      }
      if (method === "eth_getBlockByNumber")
        return {
          number: "0x10",
          hash: `0x${"33".repeat(32)}`,
          parentHash: `0x${"44".repeat(32)}`,
          timestamp: "0x1",
          transactions: [
            tx(REPLACEMENT, { blockNumber: "0x10", ...replacement }),
          ],
        };
      throw new Error(`unexpected ${method}`);
    };
    const client = createPublicClient({
      transport: custom({ request }),
      pollingInterval: 5,
    });
    let recorded = "none";
    await waitForTransactionReceipt(client, {
      hash: ORIGINAL,
      retryDelay: () => 1,
      onReplaced: (r) => {
        recorded = replacedHashOf(r);
      },
    });
    return recorded;
  };
  assert.equal(
    await recordedFor({ input: "0xabcd" }),
    ORIGINAL,
    "different call"
  );
  assert.equal(
    await recordedFor({ to: FROM, input: "0x" }),
    ORIGINAL,
    "cancelled"
  );
  assert.equal(await recordedFor({ gasPrice: "0x2" }), undefined, "fee bump");
}

console.log("errors: all checks passed");
