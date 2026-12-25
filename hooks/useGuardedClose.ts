import { useState } from "react";

const CLOSE_NOTICE =
  "A transaction is still in progress. If you close now, its result won't show here. Press close again to close anyway.";

/**
 * Close handling for a modal that sends a transaction. Closing resets the
 * write hook, so its success handling and refresh never run. While one is
 * pending or confirming, `dismiss` (backdrop, Escape) does nothing, and
 * `requestClose` (the close button) shows `closeNotice` first and closes on
 * the second press, so a transaction that never settles can't trap the user.
 */
export function useGuardedClose(inFlight: boolean, close: () => void) {
  const [warned, setWarned] = useState(false);
  // Forget the warning once nothing is in flight, so the next attempt, or the
  // next time the modal opens, starts clean.
  if (warned && !inFlight) setWarned(false);

  return {
    closeNotice: warned && inFlight ? CLOSE_NOTICE : null,
    dismiss: () => {
      if (!inFlight) close();
    },
    requestClose: () => {
      if (inFlight && !warned) setWarned(true);
      else close();
    },
  };
}
