"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useAccount, useChainId } from "wagmi";
import { useConnectModal } from "@/hooks/useConnectModal";
import Metrics from "@/components/dashboard/Metrics";
import { TokenList } from "@/components/dashboard/TokenList";
import { IncomingProfileOffers } from "@/components/dashboard/IncomingProfileOffers";
import { AttestersModal } from "@/components/attestations/AttestersModal";
import { useIdentityGate } from "@/hooks/useIdentityGate";
import { useWalletTokenList } from "@/hooks/useWalletTokenList";
import { getContractErrorMessage } from "@/lib/errors";
import { parseTokenId } from "@/lib/tokenId";

export default function Home() {
  const { isConnected, address, hasProfile, walletTokenIds, isLoading, error } =
    useIdentityGate();

  const [attestersFor, setAttestersFor] = useState<{
    tokenId: bigint;
    name: string;
  } | null>(null);

  const {
    tokens: tokenListData,
    socialTokens,
    totalAttestations,
  } = useWalletTokenList(walletTokenIds);

  const { openConnectModal } = useConnectModal();
  const chainId = useChainId();
  // The wallet's own chain: useChainId stays put when the wallet moves to a
  // chain the app isn't configured for.
  const { chainId: walletChainId } = useAccount();
  // The chain and wallet whose reads have loaded once. Later loads, such as a
  // profile read after an accept, keep the page (and the offers panel's
  // state) up instead of going back to the spinner.
  const loadKey = `${walletChainId ?? chainId}:${address}`;
  const [loadedFor, setLoadedFor] = useState<string>();
  // Any switch (chain, account, disconnect) starts over: the reads loaded for
  // an earlier key may be gone by the time it returns.
  if (!isLoading && !error && address && loadedFor !== loadKey) {
    setLoadedFor(loadKey);
  } else if (loadedFor !== undefined && loadedFor !== loadKey) {
    setLoadedFor(undefined);
  }

  if (!isConnected) {
    return (
      <main className="flex h-full items-center justify-center px-4">
        <div className="max-w-md text-center">
          <h2 className="font-utsaha text-2xl text-white">
            Connect Your Wallet
          </h2>
          <p className="mt-2 font-utsaha text-sm text-gray-400 sm:text-base">
            Connect your wallet to view your identity tokens, attestations, and
            metrics
          </p>
          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => openConnectModal?.()}
              className="inline-flex w-full cursor-pointer items-center justify-center rounded-xl bg-brand-green px-6 py-2.5 font-utsaha text-base font-semibold text-dashboard-bg shadow-md transition-transform duration-200 ease-out hover:scale-[1.02] hover:bg-brand-green/90 active:scale-[0.98] sm:w-auto"
            >
              Connect Wallet
            </button>
            <Link
              href="/discover"
              className="inline-flex w-full items-center justify-center rounded-xl border border-white/10 px-5 py-2.5 font-utsaha text-base text-gray-300 transition-colors hover:bg-white/5 hover:text-white sm:w-auto"
            >
              Explore Discover
            </Link>
          </div>
        </div>
      </main>
    );
  }

  // A failed first load replaces the page. A failed refetch after that keeps
  // it (and an accept still confirming in the offers panel) and shows inline.
  if (error && loadedFor !== loadKey) {
    return (
      <div className="flex h-full items-center justify-center bg-app-bg px-4">
        <div className="max-w-md text-center">
          <p className="font-utsaha text-lg text-white">
            Couldn&rsquo;t load your identity
          </p>
          <p className="mt-2 font-utsaha text-sm text-gray-400">
            {getContractErrorMessage(error)}
          </p>
          <p className="mt-3 font-utsaha text-xs text-gray-500">
            If this persists, the deployed contracts may not match this build.
            Check that your wallet is on a supported network.
          </p>
        </div>
      </div>
    );
  }

  if (isLoading && loadedFor !== loadKey) {
    return (
      <main className="flex h-full items-center justify-center">
        <div className="text-center">
          <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-brand-green border-t-transparent" />
          <p className="font-utsaha text-gray-400">Loading tokens…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex flex-col gap-6 px-4 pt-9 pb-12 sm:px-6 md:pr-14 md:pl-10">
      {error && (
        <p
          role="alert"
          className="rounded-2xl border border-card-border bg-card-bg px-4 py-3 font-utsaha text-sm text-gray-400 sm:px-6"
        >
          Couldn&rsquo;t refresh your identity, so this may be out of date:{" "}
          {getContractErrorMessage(error)}
        </p>
      )}
      {/* Keyed by chain too: its accepted-offer markers are per chain */}
      <IncomingProfileOffers
        key={`${chainId}:${address}`}
        address={address}
        hasProfile={hasProfile}
      />

      <Metrics
        totalAttestations={totalAttestations}
        activeTokens={tokenListData.length}
        socials={socialTokens}
      />

      <TokenList
        variant="tokens"
        tokens={tokenListData}
        onViewAll={(id) =>
          setAttestersFor({
            tokenId: parseTokenId(id)!,
            name: tokenListData.find((t) => t.tokenId === id)?.name || "",
          })
        }
      />

      {attestersFor && (
        <AttestersModal
          isOpen
          onClose={() => setAttestersFor(null)}
          tokenId={attestersFor.tokenId}
          tokenName={attestersFor.name}
        />
      )}
    </main>
  );
}
