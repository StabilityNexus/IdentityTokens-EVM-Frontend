// Self-check for the contract address overrides -- run with `npm run check:contracts`.
// Like the other checks it goes through jiti; plain node cannot resolve the
// extensionless imports in lib/contracts.ts.
import assert from "node:assert/strict";
import { foundry, sepolia } from "wagmi/chains";

const SEPOLIA_IDENTITY = "0x8C1940e044B4e2f63E36B1c1312DdeE3Af9e5b8b";
const SEPOLIA_PROFILE = "0xD09656B0E65dcf9Eb58d802c3A731Ae5008AE63F";
const ANVIL_IDENTITY = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
const ANVIL_PROFILE = "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512";
const OVERRIDE_IDENTITY = "0x1111111111111111111111111111111111111111";
const OVERRIDE_PROFILE = "0x2222222222222222222222222222222222222222";
// A valid mixed-case (checksummed) address: proves we keep values as written,
// not lowercased/checksummed.
const MIXED_CASE_ADDRESS = "0x5FbDB2315678afecb367f032d93F642f64180aa3";

// The module reads these at import time, so set them before loading it.
// Use values different from the Anvil fallback to prove the env is applied.
process.env.NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS = OVERRIDE_IDENTITY;
process.env.NEXT_PUBLIC_PROFILE_SYSTEM_ADDRESS = OVERRIDE_PROFILE;

const {
  SYSTEM_ADDRESSES,
  DEPLOY_BLOCKS,
  deploymentAddress,
  resolveSystemAddresses,
} = await import("../lib/contracts.ts");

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

// Every chain with addresses also has a deploy block, and the reverse --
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
    MIXED_CASE_ADDRESS,
    "0x0000000000000000000000000000000000000001",
    "NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS"
  ),
  MIXED_CASE_ADDRESS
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

// Resolution used by hooks: known chain resolves, missing/unsupported do not.
const configured = [foundry.id, sepolia.id];
assert.deepEqual(resolveSystemAddresses(foundry.id, configured), {
  identity: OVERRIDE_IDENTITY,
  profile: OVERRIDE_PROFILE,
});
assert.equal(resolveSystemAddresses(1, configured), undefined);
assert.equal(resolveSystemAddresses(undefined, configured), undefined);

// Defaults: a fresh module load with no env vars must fall back to Anvil.
// Use a fresh jiti instance so the module re-reads env instead of reusing cache.
delete process.env.NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS;
delete process.env.NEXT_PUBLIC_PROFILE_SYSTEM_ADDRESS;
const { createJiti } = await import("jiti");
const jiti = createJiti(import.meta.url, { moduleCache: false });
const fresh = await jiti.import("../lib/contracts.ts");
assert.deepEqual(fresh.SYSTEM_ADDRESSES[foundry.id], {
  identity: ANVIL_IDENTITY,
  profile: ANVIL_PROFILE,
});

console.log("Contract address overrides OK");
