import { http } from "wagmi";
import { foundry, sepolia, polygon } from "wagmi/chains";
import { createWalletLinkConfig } from "@stability-nexus/walletlink";

// Keyed Sepolia RPC (e.g. Alchemy) when set; the public fallback rate-limits.
const sepoliaRpcUrl = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || undefined;

const devChains = [foundry, sepolia, polygon] as const;
const prodChains = [sepolia, polygon] as const;

const transports = {
  [foundry.id]: http(),
  [sepolia.id]: http(sepoliaRpcUrl),
  [polygon.id]: http(),
};

export const config = createWalletLinkConfig({
  chains: process.env.NODE_ENV === "development" ? devChains : prodChains,
  transports,
  ssr: true,
});
