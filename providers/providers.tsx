"use client";
// app/providers.tsx

import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { WalletLinkModal } from "@stability-nexus/walletlink";
import { config } from "@/lib/config";
import { useAppStore } from "@/store/useAppStore";

declare global {
  interface BigInt {
    toJSON(): string;
  }
}

// Polyfill for BigInt serialization (prevents "Do not know how to serialize a
// BigInt" in React Query / Wagmi mutations). Defined rather than assigned so it
// stays non-enumerable, matching the native prototype methods -- a plain
// assignment would show up in `for...in` over a BigInt.
if (typeof BigInt !== "undefined" && !("toJSON" in BigInt.prototype)) {
  Object.defineProperty(BigInt.prototype, "toJSON", {
    value: function (this: bigint) {
      return this.toString();
    },
    writable: true,
    configurable: true,
  });
}

const queryClient = new QueryClient();

export function Providers({ children }: { children: React.ReactNode }) {
  const walletModalOpen = useAppStore((state) => state.walletModalOpen);
  const setWalletModalOpen = useAppStore((state) => state.setWalletModalOpen);

  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        {children}
        {/* One picker for the whole app; screens open it through useConnectModal. */}
        <WalletLinkModal
          open={walletModalOpen}
          onOpenChange={setWalletModalOpen}
        />
      </QueryClientProvider>
    </WagmiProvider>
  );
}
