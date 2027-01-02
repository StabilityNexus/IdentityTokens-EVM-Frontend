// Self-check for lib/validation.ts — run with `npm run check:validation`.
import assert from "node:assert/strict";
import {
  usernameAvailability,
  validateDiscord,
  validateEns,
  validateGithub,
  validateX,
} from "../lib/validation.ts";

// Subnames, emoji and DNS names are all valid ENS names.
for (const name of [
  "vitalik.eth",
  "alice.base.eth",
  "pay.vitalik.eth",
  "🦊.eth",
  "nick.xyz",
]) {
  assert.equal(validateEns(name).status, "valid", name);
}

for (const bad of [".eth", "a..eth", "alice base.eth", "vitalik"]) {
  assert.equal(validateEns(bad).status, "invalid", bad);
}

assert.equal(validateEns("").status, "idle");
assert.deepEqual(validateEns("Vitalik.eth"), {
  status: "warning",
  message: "ENS uses this form.",
  suggestion: "vitalik.eth",
});

// A pasted profile link can't be saved, only the handle it suggests.
for (const [validate, link] of [
  [validateGithub, "https://github.com/alice"],
  [validateGithub, "github.com/alice"],
  [validateX, "https://x.com/alice"],
  [validateX, "twitter.com/alice"],
  [validateDiscord, "discord.com/users/alice"],
]) {
  const { status, suggestion } = validate(link);
  assert.equal(status, "invalid", link);
  assert.equal(suggestion, "alice", link);
  assert.equal(validate(suggestion).status, "valid", link);
}

// The on-chain username check: a failed read with no answer doesn't say
// "Available.", and a failed refetch keeps the last answer.
{
  const read = (isTaken, isLoading, isError) =>
    usernameAvailability({ isTaken, isLoading, isError }).status;
  assert.equal(read(undefined, true, false), "checking");
  assert.equal(read(true, false, false), "invalid");
  assert.equal(read(false, false, false), "valid");
  assert.equal(read(undefined, false, true), "warning", "failed read");
  assert.equal(read(false, false, true), "valid", "failed refetch");
  assert.equal(read(true, false, true), "invalid", "failed refetch");
}

console.log("validation: all checks passed");
