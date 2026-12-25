// Self-check for the contract address overrides — run with `npm run check:contracts`.
// Like the other checks it goes through jiti; plain node cannot resolve the
// extensionless imports in lib/contracts.ts.
import assert from "node:assert/strict";
import { foundry, sepolia } from "wagmi/chains";

const SEPOLIA_IDENTITY = "0x15253A56CD3EbC2893914C2139094dc92a42c016";
const SEPOLIA_PROFILE = "0x17dc6AA09432d61ca630b523DAF01fB2b98Bd58D";
const ANVIL_IDENTITY = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
const ANVIL_PROFILE = "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512";
const OVERRIDE_IDENTITY = "0x1111111111111111111111111111111111111111";
const OVERRIDE_PROFILE = "0x2222222222222222222222222222222222222222";

// The module reads these at import time, so set them before loading it.
// Use values different from the Anvil fallback to prove the env is applied.
process.env.NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS = OVERRIDE_IDENTITY;
process.env.NEXT_PUBLIC_PROFILE_SYSTEM_ADDRESS = OVERRIDE_PROFILE;

const { SYSTEM_ADDRESSES, DEPLOY_BLOCKS, deploymentAddress } =
  await import("../lib/contracts.ts");

// Configured deployments are used for the local Foundry chain.
assert.deepEqual(SYSTEM_ADDRESSES[foundry.id], {
  identity: OVERRIDE_IDENTITY,
  profile: OVERRIDE_PROFILE,
});

// Sepolia keeps the official deployment even when the env points elsewhere.
assert.deepEqual(SYSTEM_ADDRESSES[sepolia.id], {
  identity: SEPOLIA_IDENTITY,
  profile: SEPOLIA_PROFILE,
});

// Chains without a deployment have no entry.
assert.equal(SYSTEM_ADDRESSES[1], undefined);

// Every chain with addresses also has a deploy block, and the reverse —
// without the second one the log scan for that chain stays off silently.
assert.deepEqual(
  Object.keys(DEPLOY_BLOCKS).sort(),
  Object.keys(SYSTEM_ADDRESSES).sort()
);

// Missing values fall back; valid values are kept as written (no checksumming).
assert.equal(
  deploymentAddress(
    undefined,
    ANVIL_IDENTITY,
    "NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS"
  ),
  ANVIL_IDENTITY
);
assert.equal(
  deploymentAddress("", ANVIL_IDENTITY, "NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS"),
  ANVIL_IDENTITY
);
assert.equal(
  deploymentAddress(
    "   ",
    ANVIL_IDENTITY,
    "NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS"
  ),
  ANVIL_IDENTITY
);
assert.equal(
  deploymentAddress(
    OVERRIDE_IDENTITY.toLowerCase(),
    ANVIL_IDENTITY,
    "NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS"
  ),
  OVERRIDE_IDENTITY.toLowerCase()
);

// Whitespace around a valid address is trimmed.
assert.equal(
  deploymentAddress(
    `  ${OVERRIDE_IDENTITY}\n`,
    ANVIL_IDENTITY,
    "NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS"
  ),
  OVERRIDE_IDENTITY
);

// Invalid values throw and name the env var.
assert.throws(
  () =>
    deploymentAddress(
      "not-an-address",
      ANVIL_IDENTITY,
      "NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS"
    ),
  /Invalid contract address for NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS/
);
assert.throws(
  () =>
    deploymentAddress(
      "0x123",
      ANVIL_PROFILE,
      "NEXT_PUBLIC_PROFILE_SYSTEM_ADDRESS"
    ),
  /Invalid contract address for NEXT_PUBLIC_PROFILE_SYSTEM_ADDRESS/
);

console.log("Contract address overrides OK");
