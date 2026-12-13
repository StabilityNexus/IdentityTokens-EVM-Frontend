"use client";

import { useAppStore } from "@/store/useAppStore";

/**
 * Opens the single shared wallet picker mounted in the provider tree.
 *
 * Keeps the existing `openConnectModal?.()` call sites working while there is
 * only one modal instance mounted for the whole app.
 */
export function useConnectModal() {
  const setWalletModalOpen = useAppStore((state) => state.setWalletModalOpen);

  return {
    openConnectModal: () => setWalletModalOpen(true),
  };
}
