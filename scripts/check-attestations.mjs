// Self-check for the attestation helpers in lib/helpers.ts — run with
// `npm run check:attestations`.
import assert from "node:assert/strict";
import {
  NO_EXPIRY_DURATION,
  attestationStatus,
  countActiveAttesters,
  formatAttestationLength,
  listGivenAttestations,
} from "../lib/helpers.ts";

const DAY = 86400n;
const now = BigInt(Math.floor(Date.now() / 1000));
const lasting = (seconds) =>
  formatAttestationLength({ timestamp: now, expiresAt: now + seconds });

// Units match the attest presets: days under a year, then whole years.
assert.equal(lasting(DAY - 1n), "< 1 day");
assert.equal(lasting(DAY), "1 day");
assert.equal(lasting(90n * DAY), "90 days");
assert.equal(lasting(364n * DAY), "364 days");
assert.equal(lasting(365n * DAY), "1 year");
assert.equal(lasting(800n * DAY), "2 years");
assert.equal(lasting(NO_EXPIRY_DURATION), "No expiration");

const attestation = (
  attesterTokenId,
  { timestamp = now - DAY, revokedAt = 0n, expiresAt = now + DAY } = {}
) => ({
  attestation: { attesterTokenId, timestamp, revokedAt, expiresAt },
});
assert.equal(attestationStatus(attestation(1n).attestation), "active");
assert.equal(
  attestationStatus(attestation(1n, { revokedAt: now }).attestation),
  "revoked"
);
assert.equal(
  attestationStatus(attestation(1n, { expiresAt: now - 1n }).attestation),
  "expired"
);

// One person on two tokens counts once; revoked and expired don't count.
assert.equal(
  countActiveAttesters([
    attestation(1n),
    attestation(1n),
    attestation(2n),
    attestation(3n, { revokedAt: now }),
    attestation(4n, { expiresAt: now - 1n }),
  ]),
  2
);
assert.equal(countActiveAttesters([]), 0);

// Given: only this identity's active attestation, soonest first, never last.
const given = listGivenAttestations(
  [
    {
      tokenId: 1n,
      attesters: [attestation(7n, { expiresAt: now + NO_EXPIRY_DURATION })],
    },
    {
      tokenId: 2n,
      attesters: [attestation(7n, { expiresAt: now + 9n * DAY })],
    },
    // Revoked, then attested again: the live one counts.
    {
      tokenId: 3n,
      attesters: [
        attestation(8n, { expiresAt: now + 1n }),
        attestation(7n, { revokedAt: now }),
        attestation(7n, { timestamp: now, expiresAt: now + 2n * DAY }),
      ],
    },
    { tokenId: 4n, attesters: [attestation(7n, { revokedAt: now })] },
    { tokenId: 5n, attesters: [attestation(7n, { expiresAt: now - 1n })] },
    { tokenId: 6n, attesters: [attestation(8n)] },
  ],
  7n
);
assert.deepEqual(
  given.map((token) => [token.tokenId, token.givenAt, token.expiresAt]),
  [
    [3n, now, now + 2n * DAY],
    [2n, now - DAY, now + 9n * DAY],
    [1n, now - DAY, now + NO_EXPIRY_DURATION],
  ]
);
assert.deepEqual(listGivenAttestations([], 7n), []);

console.log("attestations: all checks passed");
