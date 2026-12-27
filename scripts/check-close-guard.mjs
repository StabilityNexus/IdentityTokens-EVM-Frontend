// Self-check for lib/closeGuard.ts — run with `npm run check:close-guard`.
import assert from "node:assert/strict";
import { closeDecision, keepWarning } from "../lib/closeGuard.ts";

// Nothing in flight (idle, the success window, an error): every path closes.
for (const path of ["backdrop", "close"]) {
  for (const warned of [false, true]) {
    assert.equal(closeDecision(path, false, warned), "close", `${path} idle`);
  }
}

// In flight, the backdrop only warns, even after a warning: an accidental
// click never loses the transaction.
assert.equal(closeDecision("backdrop", true, false), "warn");
assert.equal(closeDecision("backdrop", true, true), "warn");

// In flight, a deliberate close (the X, Cancel, Escape) warns first and
// closes on the next attempt.
assert.equal(closeDecision("close", true, false), "warn");
assert.equal(closeDecision("close", true, true), "close");

// The warning lasts only while something is in flight.
assert.equal(keepWarning(true, true), true);
assert.equal(keepWarning(true, false), false);
assert.equal(keepWarning(false, true), false);

// A full run, as the hook keeps `warned` between attempts.
{
  let warned = false;
  const attempt = (path, inFlight) => {
    warned = keepWarning(warned, inFlight);
    const decision = closeDecision(path, inFlight, warned);
    if (decision === "warn") warned = true;
    return decision;
  };
  // A click outside warns; the notice is up, so the X then closes.
  assert.equal(attempt("backdrop", true), "warn");
  assert.equal(attempt("close", true), "close");
  // A new flight: Escape warns, a second Escape closes.
  warned = false;
  assert.equal(attempt("close", true), "warn");
  assert.equal(attempt("close", true), "close");
  // Warned, then the transaction settles: the warning clears, and the next
  // flight warns again before closing.
  warned = false;
  assert.equal(attempt("close", true), "warn");
  assert.equal(attempt("backdrop", false), "close");
  assert.equal(attempt("close", true), "warn", "a new flight warns again");
}

console.log("close guard: all checks passed");
