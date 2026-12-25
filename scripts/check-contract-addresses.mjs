// Self-check for the contract address overrides — run with `npm run check:contracts`.
// Like the other checks it goes through jiti; plain node cannot resolve the
// extensionless imports in lib/contracts.ts.
import assert from "node:assert/strict";

const SEPOLIA_IDENTITY = "0x15253A56CD3EbC2893914C2139094dc92a42c016";
const SEPOLIA_PROFILE = "0x17dc6AA09432d61ca630b523DAF01fB2b98Bd58D";
const ANVIL_IDENTITY = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
const ANVIL_PROFILE = "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512";

// The module reads these at import time, so set them before loading it.
process.env.NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS = ANVIL_IDENTITY;
process.env.NEXT_PUBLIC_PROFILE_SYSTEM_ADDRESS = ANVIL_PROFILE;

const { IDENTITY_SYSTEM_ADDRESS, PROFILE_SYSTEM_ADDRESS, deploymentAddress } =
  await import("../lib/contracts.ts");

// Configured deployments are used as written, without checksumming.
assert.equal(IDENTITY_SYSTEM_ADDRESS, ANVIL_IDENTITY);
assert.equal(PROFILE_SYSTEM_ADDRESS, ANVIL_PROFILE);
assert.equal(
  deploymentAddress(
    ANVIL_IDENTITY.toLowerCase(),
    SEPOLIA_IDENTITY,
    "NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS"
  ),
  ANVIL_IDENTITY.toLowerCase()
);

// Whitespace around a valid address is trimmed.
assert.equal(
  deploymentAddress(
    `  ${ANVIL_IDENTITY}\n`,
    SEPOLIA_IDENTITY,
    "NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS"
  ),
  ANVIL_IDENTITY
);

// /claim stays on the official Sepolia deployment even with Anvil overrides.
const { CLAIM_IDENTITY_SYSTEM_ADDRESS } = await import("../lib/claim.ts");
assert.equal(CLAIM_IDENTITY_SYSTEM_ADDRESS, SEPOLIA_IDENTITY);

// Missing values keep the official Sepolia deployment.
assert.equal(
  deploymentAddress(
    undefined,
    SEPOLIA_IDENTITY,
    "NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS"
  ),
  SEPOLIA_IDENTITY
);
assert.equal(
  deploymentAddress(
    "",
    SEPOLIA_IDENTITY,
    "NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS"
  ),
  SEPOLIA_IDENTITY
);
assert.equal(
  deploymentAddress(
    "   ",
    SEPOLIA_IDENTITY,
    "NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS"
  ),
  SEPOLIA_IDENTITY
);

// Invalid values throw instead of silently falling back.
assert.throws(
  () =>
    deploymentAddress(
      "not-an-address",
      SEPOLIA_IDENTITY,
      "NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS"
    ),
  /Invalid contract address for NEXT_PUBLIC_IDENTITY_SYSTEM_ADDRESS/
);
assert.throws(
  () =>
    deploymentAddress(
      "0x123",
      SEPOLIA_PROFILE,
      "NEXT_PUBLIC_PROFILE_SYSTEM_ADDRESS"
    ),
  /Invalid contract address for NEXT_PUBLIC_PROFILE_SYSTEM_ADDRESS/
);

console.log("Contract address overrides OK");
