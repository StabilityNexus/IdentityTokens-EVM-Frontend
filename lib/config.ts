import { fallback, http } from "wagmi";
import { foundry, sepolia, polygon } from "wagmi/chains";
import { createWalletLinkConfig } from "@stability-nexus/walletlink";

// Keyed Sepolia RPC (e.g. Alchemy) when set; the public fallback rate-limits.
const sepoliaRpcUrl = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || undefined;

const SEPOLIA_PUBLIC_RPCS = [
  "https://ethereum-sepolia-rpc.publicnode.com",
  "https://1rpc.io/sepolia",
  "https://rpc.sepolia.ethpandaops.io",
] as const;

const sepoliaTransport = fallback(
  [
    ...(sepoliaRpcUrl ? [sepoliaRpcUrl] : []),
    ...SEPOLIA_PUBLIC_RPCS.filter((url) => url !== sepoliaRpcUrl),
  ].map((url) => http(url, { batch: { wait: 16 } }))
);

const devChains = [foundry, sepolia, polygon] as const;
const prodChains = [sepolia, polygon] as const;

const transports = {
  [foundry.id]: http(),
  [sepolia.id]: sepoliaTransport,
  [polygon.id]: http(),
};

export const config = createWalletLinkConfig({
  chains: process.env.NODE_ENV === "development" ? devChains : prodChains,
  transports,
  ssr: true,
});
