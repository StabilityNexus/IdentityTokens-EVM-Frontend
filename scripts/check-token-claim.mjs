// Self-check for lib/tokenClaim.ts — run with `npm run check:claim`.
import assert from "node:assert/strict";
import { toHex } from "viem";
import { tokenClaimRows } from "../lib/tokenClaim.ts";

const value = (text) => ({ label: "Value", text });
const about = (text) => ({ label: "About", text });

// Both filled, encoded the way the mint form does, and trimmed.
assert.deepEqual(
  tokenClaimRows(toHex(" github.com/alice "), "\n My account \n"),
  [value("github.com/alice"), about("My account")]
);

// Profile tokens have neither; whitespace counts as empty.
assert.deepEqual(tokenClaimRows("0x", ""), []);
assert.deepEqual(tokenClaimRows(toHex(" \n\t "), "  \n "), []);

// Only one filled.
assert.deepEqual(tokenClaimRows(toHex("1"), ""), [value("1")]);
assert.deepEqual(tokenClaimRows("0x", "Only about"), [about("Only about")]);

// Inner line breaks survive the trim.
assert.deepEqual(tokenClaimRows(toHex("a\nb\n"), "\none\n\ntwo"), [
  value("a\nb"),
  about("one\n\ntwo"),
]);

// Multi-byte text.
assert.deepEqual(tokenClaimRows(toHex("नमस्ते 🎉"), "पहचान 👩‍💻"), [
  value("नमस्ते 🎉"),
  about("पहचान 👩‍💻"),
]);

// Invalid UTF-8 decodes to the replacement character instead of throwing.
assert.deepEqual(tokenClaimRows("0xff", ""), [value("\ufffd")]);

// HTML comes back untouched, as text.
const html = '<img src=x onerror="alert(1)"><a href="//evil">x</a>';
assert.deepEqual(tokenClaimRows(toHex(html), html), [value(html), about(html)]);

console.log("tokenClaim: all checks passed");
