export const CLOSE_NOTICE =
  "A transaction is still in progress. If you close now, its result won't show here. Press close again to close anyway.";

/** How a modal is being dismissed: a click outside it, or a deliberate close (the X, Cancel, Escape). */
export type ClosePath = "backdrop" | "close";

/**
 * What a dismiss attempt does in a modal that sends a transaction. With
 * nothing in flight it closes. While one is pending or confirming, the
 * backdrop only warns (an accidental click must not lose the transaction),
 * and a deliberate close warns first and closes on the next attempt, so a
 * transaction that never settles can't trap the user.
 */
export function closeDecision(
  path: ClosePath,
  inFlight: boolean,
  warned: boolean
): "close" | "warn" {
  if (!inFlight) return "close";
  if (path === "backdrop") return "warn";
  return warned ? "close" : "warn";
}

/** The warning lasts only while something is in flight, so the next attempt starts clean. */
export function keepWarning(warned: boolean, inFlight: boolean): boolean {
  return warned && inFlight;
}
