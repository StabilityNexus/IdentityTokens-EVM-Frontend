import { useState } from "react";
import {
  CLOSE_NOTICE,
  closeDecision,
  keepWarning,
  type ClosePath,
} from "@/lib/closeGuard";

/**
 * Close handling for a modal that sends a transaction (see `closeDecision`):
 * `dismiss` for the backdrop, `requestClose` for the X, Cancel and Escape.
 * Closing resets the write hook, so its success handling and refresh never
 * run.
 */
export function useGuardedClose(inFlight: boolean, close: () => void) {
  const [warned, setWarned] = useState(false);
  if (warned !== keepWarning(warned, inFlight)) setWarned(false);

  const attempt = (path: ClosePath) => {
    // Known gap (#176): a second deliberate close while in flight still
    // closes and resets the write hook, so that transaction's result is lost
    // here. It's the escape hatch for one that never settles; following a
    // transaction after its modal closes needs a tracker outside the modal.
    if (closeDecision(path, inFlight, warned) === "close") close();
    else setWarned(true);
  };

  return {
    closeNotice: keepWarning(warned, inFlight) ? CLOSE_NOTICE : null,
    dismiss: () => attempt("backdrop"),
    requestClose: () => attempt("close"),
  };
}
