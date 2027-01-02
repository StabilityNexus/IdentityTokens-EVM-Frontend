// Self-check for lib/errors.ts and lib/receipt.ts — run with `npm run check:errors`.
import assert from "node:assert/strict";
import { getContractErrorMessage } from "../lib/errors.ts";
import {
  ContractFunctionExecutionError,
  ContractFunctionRevertedError,
  UserRejectedRequestError,
  createPublicClient,
  custom,
  encodeErrorResult,
} from "viem";
import { waitForTransactionReceipt } from "viem/actions";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { createConfig } from "wagmi";
import { foundry } from "wagmi/chains";
import { waitForTransactionReceiptQueryOptions } from "wagmi/query";
import {
  receiptOutcome,
  replacedHashOf,
  revertedRepriceHashOf,
} from "../lib/receipt.ts";
import { IDENTITY_SYSTEM_ABI, PROFILE_SYSTEM_ABI } from "../lib/contracts.ts";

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
// An error name in the text maps to its message.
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
  assert.equal(getContractErrorMessage(looped), "execution reverted");
}

// A receipt counts as success only when it succeeded and wasn't replaced.
{
  const ok = { status: "success" };
  assert.equal(
    receiptOutcome({ data: ok, error: null, replaced: false, isLoading: false })
      .isSuccess,
    true
  );
  assert.equal(
    receiptOutcome({ data: ok, error: null, replaced: false, isLoading: false })
      .data,
    ok
  );
  // wagmi throws for a reverted receipt, so a revert arrives as the error
  const revert = new Error("unknown reason");
  const reverted = receiptOutcome({
    data: undefined,
    error: revert,
    replaced: false,
    isLoading: false,
  });
  assert.equal(reverted.isSuccess, false);
  assert.equal(reverted.error, revert);
  const replaced = receiptOutcome({
    data: ok,
    error: null,
    replaced: true,
    isLoading: false,
  });
  assert.equal(replaced.isSuccess, false);
  assert.match(replaced.error.message, /cancelled or replaced/);
  const pending = receiptOutcome({
    data: undefined,
    error: null,
    replaced: false,
    isLoading: false,
  });
  assert.deepEqual(pending, {
    data: undefined,
    isSuccess: false,
    error: null,
    isLoading: false,
  });
  // a failed refetch after a confirmed success isn't an error
  const after = receiptOutcome({
    data: ok,
    error: new Error("refetch failed"),
    replaced: false,
    isLoading: false,
  });
  assert.equal(after.isSuccess, true);
  assert.equal(after.error, null);
}

// A replacement that sends a different call and reverts: the revert is the
// other call's, so the replaced message wins over the query's error.
{
  const otherRevert = receiptOutcome({
    data: undefined,
    error: new Error("reverted: NotPendingProfileRecipient()"),
    replaced: true,
    // The retry after the replacement's revert waits for the original forever
    isLoading: true,
  });
  assert.equal(otherRevert.isLoading, false, "a replaced send stops loading");
  // The same error object on every call (every render), not a new one
  assert.equal(
    receiptOutcome({
      data: undefined,
      error: null,
      replaced: true,
      isLoading: false,
    }).error,
    otherRevert.error
  );
  assert.equal(
    receiptOutcome({
      data: undefined,
      error: null,
      replaced: false,
      isLoading: true,
    }).isLoading,
    true
  );
  assert.equal(otherRevert.isSuccess, false);
  assert.match(otherRevert.error.message, /cancelled or replaced/);
}

// What the hook records comes from viem's own onReplaced, run here against a
// stub RPC: the original send is never mined, and the block holds a
// replacement from the same sender and nonce. The recorded hash must be the
// original's (the one the hook compares): as replaced for a different call,
// as a reverted fee bump only when the fee bump's receipt reverted.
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
  const recordedFor = async (replacement, status = "0x1") => {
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
          status,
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
        recorded = [replacedHashOf(r), revertedRepriceHashOf(r)];
      },
    });
    return recorded;
  };
  assert.deepEqual(
    await recordedFor({ input: "0xabcd" }),
    [ORIGINAL, undefined],
    "different call"
  );
  assert.deepEqual(
    await recordedFor({ input: "0xabcd" }, "0x0"),
    [ORIGINAL, undefined],
    "different call, reverted"
  );
  assert.deepEqual(
    await recordedFor({ to: FROM, input: "0x" }),
    [ORIGINAL, undefined],
    "cancelled"
  );
  assert.deepEqual(
    await recordedFor({ gasPrice: "0x2" }),
    [undefined, undefined],
    "fee bump"
  );
  assert.deepEqual(
    await recordedFor({ gasPrice: "0x2" }, "0x0"),
    [undefined, ORIGINAL],
    "fee bump, reverted"
  );

  // The same fee bump, reverted, through wagmi's receipt query and
  // react-query's browser retry: the query stays pending after the revert, as
  // its retry waits for the dropped original, and the outcome must still stop
  // loading.
  const mined = { blockHash: `0x${"33".repeat(32)}`, blockNumber: "0x10" };
  const receipt = (hash, status) => ({
    transactionHash: hash,
    ...mined,
    transactionIndex: "0x0",
    from: FROM,
    to: TO,
    status,
    logs: [],
    logsBloom: `0x${"00".repeat(256)}`,
    cumulativeGasUsed: "0x5208",
    gasUsed: "0x5208",
    effectiveGasPrice: "0x2",
    contractAddress: null,
    type: "0x0",
  });
  let originalLookups = 0;
  // viem checks again on each new block
  let block = 16;
  // Set once checked, so the original's wait resolves and polling stops
  let done = false;
  const request = async ({ method, params }) => {
    if (method === "eth_chainId") return "0x7a69";
    if (method === "eth_blockNumber") return `0x${(block++).toString(16)}`;
    if (method === "eth_getTransactionByHash") {
      if (params[0] === REPLACEMENT)
        return tx(REPLACEMENT, { gasPrice: "0x2", ...mined });
      if (done) return tx(ORIGINAL, mined);
      // Seen pending once, then dropped for the fee bump
      return originalLookups++ === 0 ? tx(ORIGINAL) : null;
    }
    if (method === "eth_getTransactionReceipt") {
      if (params[0] === REPLACEMENT) return receipt(REPLACEMENT, "0x0");
      return done ? receipt(ORIGINAL, "0x1") : null;
    }
    if (method === "eth_getBlockByNumber")
      return {
        number: "0x10",
        hash: mined.blockHash,
        parentHash: `0x${"44".repeat(32)}`,
        timestamp: "0x1",
        transactions: [tx(REPLACEMENT, { gasPrice: "0x2", ...mined })],
      };
    if (method === "eth_call") throw new Error("execution reverted");
    throw new Error(`unexpected ${method}`);
  };
  const config = createConfig({
    chains: [foundry],
    transports: { [foundry.id]: custom({ request }) },
    pollingInterval: 5,
  });
  // Node turns react-query's retry off; the browser default is 3
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 3, retryDelay: 1 } },
  });
  let revertedHash;
  const observer = new QueryObserver(
    queryClient,
    waitForTransactionReceiptQueryOptions(config, {
      hash: ORIGINAL,
      chainId: foundry.id,
      onReplaced: (r) => {
        revertedHash = revertedRepriceHashOf(r);
      },
    })
  );
  const unsubscribe = observer.subscribe(() => {});
  for (let i = 0; i < 400 && !observer.getCurrentResult().failureReason; i++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  const query = observer.getCurrentResult();
  const outcome = receiptOutcome({
    data: query.data,
    error: query.error,
    replaced: false,
    repricedFailure: revertedHash === ORIGINAL ? query.failureReason : null,
    isLoading: query.isLoading,
  });
  // Before asserting, so a failure can't leave the process polling
  done = true;
  unsubscribe();
  assert.match(query.failureReason?.message ?? "", /reverted/);
  assert.equal(query.status, "pending");
  assert.equal(query.isLoading, true);
  assert.equal(outcome.isLoading, false, "the reverted fee bump stops loading");
  assert.equal(outcome.error, query.failureReason);
}

// Every contract error decodes to a message, not viem's "unknown reason":
// from the raw revert data, and from Anvil's text, where an error's
// arguments follow the selector after a colon.
{
  const UNKNOWN = "Execution reverted for an unknown reason.";
  const zero = (type) =>
    type.startsWith("uint") || type.startsWith("int")
      ? 0n
      : type === "address"
        ? "0x0000000000000000000000000000000000000000"
        : type === "bool"
          ? false
          : type === "string"
            ? ""
            : "0x";
  const errors = [...IDENTITY_SYSTEM_ABI, ...PROFILE_SYSTEM_ABI].filter(
    (item) => item.type === "error"
  );
  assert.ok(errors.length > 40);
  for (const item of errors) {
    const data = encodeErrorResult({
      abi: [item],
      errorName: item.name,
      args: item.inputs.map((input) => zero(input.type)),
    });
    const fromData = getContractErrorMessage({
      shortMessage: UNKNOWN,
      cause: { name: "RpcRequestError", data },
    });
    assert.notEqual(fromData, UNKNOWN, `${item.name} from data`);
    const args = data.slice(10);
    const fromText = getContractErrorMessage(
      new Error(
        `execution reverted: custom error ${data.slice(0, 10)}${args ? `: ${args}` : ""}`
      )
    );
    assert.equal(fromText, fromData, `${item.name} from text`);
  }
  // The one a burned token gives, from ownerOf
  assert.equal(
    getContractErrorMessage(
      new Error(
        "execution reverted: custom error 0x7e273289: 0000000000000000000000000000000000000000000000000000000000000005"
      )
    ),
    "This token doesn't exist; it may have been burned."
  );
}

// Solidity's built-in Error(string), as viem knows it
const SOLIDITY_ERROR = {
  type: "error",
  name: "Error",
  inputs: [{ type: "string", name: "message" }],
};

// Error(string) and Panic decode too (viem knows them), and show their reason
// from the raw data, not their name, even when viem's own text is generic.
{
  const reasonData = encodeErrorResult({
    abi: [SOLIDITY_ERROR],
    errorName: "Error",
    args: ["Ownable: caller is not the owner"],
  });
  assert.equal(
    getContractErrorMessage({
      shortMessage: "Execution reverted.",
      cause: { name: "RpcRequestError", data: reasonData },
    }),
    "Execution reverted with reason: Ownable: caller is not the owner."
  );
  const panicData = encodeErrorResult({
    abi: [
      {
        type: "error",
        name: "Panic",
        inputs: [{ type: "uint256", name: "reason" }],
      },
    ],
    errorName: "Panic",
    args: [0x11n],
  });
  assert.equal(
    getContractErrorMessage({
      shortMessage: "Execution reverted.",
      cause: { name: "RpcRequestError", data: panicData },
    }),
    "Execution reverted with reason: Arithmetic operation resulted in underflow or overflow."
  );
}

// Edge cases of the reason text.
{
  const viaData = (data) =>
    getContractErrorMessage({
      shortMessage: "Execution reverted.",
      cause: { name: "RpcRequestError", data },
    });
  const reasonOf = (message) =>
    encodeErrorResult({
      abi: [SOLIDITY_ERROR],
      errorName: "Error",
      args: [message],
    });
  const panicOf = (code) =>
    encodeErrorResult({
      abi: [
        {
          type: "error",
          name: "Panic",
          inputs: [{ type: "uint256", name: "reason" }],
        },
      ],
      errorName: "Panic",
      args: [code],
    });
  assert.equal(
    viaData(panicOf(0x99n)),
    "Execution reverted with reason: Panic code 0x99."
  );
  assert.equal(
    viaData(panicOf(0x12n)),
    "Execution reverted with reason: Division or modulo by zero (e.g. `5 / 0` or `23 % 0`)."
  );
  assert.equal(
    viaData(reasonOf("NotAdmin")),
    "Execution reverted with reason: NotAdmin."
  );
  assert.equal(viaData(reasonOf("execution reverted")), "Execution reverted.");
  assert.equal(
    viaData(reasonOf("Stop!")),
    "Execution reverted with reason: Stop!"
  );
}

// An Error(string) with an empty reason keeps viem's text, not "(Error)"
{
  const emptyReason = encodeErrorResult({
    abi: [SOLIDITY_ERROR],
    errorName: "Error",
    args: [""],
  });
  assert.equal(
    getContractErrorMessage({
      shortMessage: "Execution reverted.",
      cause: { name: "RpcRequestError", data: emptyReason },
    }),
    "Execution reverted."
  );
}

// viem's own decoding of a contract error with no message of its own still
// shows its name (the walk over viem's error tree).
{
  const abi = [...IDENTITY_SYSTEM_ABI, ...PROFILE_SYSTEM_ABI];
  const data = encodeErrorResult({ abi, errorName: "OnlyIdentitySystem" });
  const reverted = new ContractFunctionRevertedError({
    abi,
    data,
    functionName: "mintProfile",
  });
  const wrapped = new ContractFunctionExecutionError(reverted, {
    abi,
    functionName: "mintProfile",
  });
  assert.equal(
    getContractErrorMessage(wrapped),
    "The contract rejected this transaction (OnlyIdentitySystem)."
  );
}

// Through viem's error tree (a simulate or gas estimate), an Error(string)
// keeps its reason and a wallet rejection its text.
{
  const abi = [...IDENTITY_SYSTEM_ABI, ...PROFILE_SYSTEM_ABI];
  const data = encodeErrorResult({
    abi: [SOLIDITY_ERROR],
    errorName: "Error",
    args: ["Ownable: caller is not the owner"],
  });
  const reverted = new ContractFunctionRevertedError({
    abi,
    data,
    functionName: "mintProfile",
  });
  const wrapped = new ContractFunctionExecutionError(reverted, {
    abi,
    functionName: "mintProfile",
  });
  assert.equal(
    getContractErrorMessage(wrapped),
    "Execution reverted with reason: Ownable: caller is not the owner."
  );
  assert.match(
    getContractErrorMessage(
      new UserRejectedRequestError(new Error("User rejected the request."))
    ),
    /rejected/i
  );
  assert.doesNotMatch(
    getContractErrorMessage(
      new UserRejectedRequestError(new Error("User rejected the request."))
    ),
    /contract rejected this transaction/
  );
}

// A selector written in upper case in Anvil's text still decodes.
assert.equal(
  getContractErrorMessage(
    new Error("execution reverted: custom error 0x7E273289: 05")
  ),
  "This token doesn't exist; it may have been burned."
);

console.log("errors: all checks passed");
