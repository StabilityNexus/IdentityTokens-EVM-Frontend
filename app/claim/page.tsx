"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowUpRight, Loader2 } from "lucide-react";
import { useConnectModal } from "@/hooks/useConnectModal";
import { useAccount, useBalance, useSwitchChain } from "wagmi";
import Navbar from "@/components/Navbar";
import { IDCard } from "@/components/cards/IDCard";
import { ReserveStatus } from "@/components/claim/ReserveStatus";
import { ReservedView } from "@/components/claim/ReservedView";
import { ShareCardModal } from "@/components/claim/ShareCardModal";
import { TermsConsent } from "@/components/terms/TermsConsent";
import { DonationCheckbox } from "@/components/ui/DonationCheckbox";
import { UsernameField } from "@/components/claim/UsernameField";
import { useRootId, useRootIdentityView } from "@/hooks/useIdentityReads";
import { useCreateRootIdentity } from "@/hooks/useIdentityWrites";
import {
  CLAIM_CHAIN,
  formatCardDate,
  normalizeUsernameInput,
} from "@/lib/claim";
import { markTourPending, recordTermsAcceptance } from "@/lib/onboarding";
import { TxStatus } from "@/lib/types";
import { validateUsername } from "@/lib/validation";
import { useIsMounted } from "@/hooks/useIsMounted";

const noSubscription = () => () => {};

export default function ClaimPage() {
  const [username, setUsername] = useState("");
  const [hasAgreed, setHasAgreed] = useState(false);
  const [donate, setDonate] = useState(true);
  const [termsNudge, setTermsNudge] = useState(false);
  const [submittedName, setSubmittedName] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<unknown>(null);
  const [isShareOpen, setIsShareOpen] = useState(false);

  const { address, isConnected, chainId } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { switchChainAsync, isPending: isSwitching } = useSwitchChain();
  const createRoot = useCreateRootIdentity({
    chainId: CLAIM_CHAIN.id,
  });
  const validation = validateUsername(username);
  const mounted = useIsMounted();
  const walletAddress = mounted ? address : undefined;
  const walletConnected = mounted && isConnected;
  const walletChainId = mounted ? chainId : undefined;

  const {
    data: rootId,
    isSuccess: isRootLoaded,
    isError: isRootError,
    refetch: refetchRootId,
  } = useRootId(address, CLAIM_CHAIN.id);
  // Proceed on a failed read: the contract rejects a second root anyway.
  const isRootResolved = isRootLoaded || isRootError;
  const hasRoot = !!rootId && rootId > 0n;
  const { data: rootView } = useRootIdentityView(
    hasRoot ? rootId : undefined,
    CLAIM_CHAIN.id
  );
  const { data: balance } = useBalance({
    address,
    chainId: CLAIM_CHAIN.id,
    query: { enabled: !!address },
  });

  // Client-only, so the prerendered page carries no stale date.
  const todayLabel = useSyncExternalStore(
    noSubscription,
    () => formatCardDate(new Date()),
    () => ""
  );

  // The receipt can land after the root read flips; either means done.
  const isConfirmed = createRoot.isSuccess || (!!createRoot.txHash && hasRoot);

  const txStatus: TxStatus = createRoot.isPending
    ? "pending"
    : createRoot.isConfirming && !isConfirmed
      ? "confirming"
      : isConfirmed
        ? "success"
        : createRoot.error
          ? "error"
          : "idle";

  const isSubmitting =
    isSwitching || txStatus === "pending" || txStatus === "confirming";

  const hasExistingRoot = hasRoot && !createRoot.txHash;
  const reservedName = isConfirmed
    ? submittedName
    : hasExistingRoot
      ? (rootView?.displayName ?? null)
      : null;
  const isReserved = isConfirmed || hasExistingRoot;

  const cardName = isReserved ? (reservedName ?? "") : username;
  const cardDate =
    hasExistingRoot && rootView
      ? formatCardDate(new Date(Number(rootView.createdAt) * 1000))
      : todayLabel;

  // Switching accounts starts the reservation over.
  useEffect(() => {
    createRoot.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset on account change only
  }, [address]);

  // Poll until the new root is readable; nothing else refreshes that read.
  useEffect(() => {
    if (!createRoot.txHash || hasRoot) return;
    const poll = setInterval(() => refetchRootId(), 1500);
    return () => clearInterval(poll);
  }, [createRoot.txHash, hasRoot, refetchRootId]);

  // Same bookkeeping as /onboarding once the root identity exists.
  useEffect(() => {
    if (!isConfirmed || !address) return;
    recordTermsAcceptance(address);
    markTourPending();
  }, [isConfirmed, address]);

  const handleUsernameChange = (value: string) => {
    setUsername(normalizeUsernameInput(value));
    setSwitchError(null);
    if (createRoot.error) createRoot.reset();
  };

  const handleAgreedChange = (agreed: boolean) => {
    setHasAgreed(agreed);
    if (agreed) setTermsNudge(false);
  };

  const handleReserve = async (event: React.FormEvent) => {
    event.preventDefault();
    if (validation.status !== "valid" || isSubmitting) return;

    if (!hasAgreed) {
      setTermsNudge(true);
      return;
    }
    if (!isConnected || !address) {
      openConnectModal?.();
      return;
    }
    if (!isRootResolved || hasRoot) return;

    setSwitchError(null);
    createRoot.reset();
    try {
      if (chainId !== CLAIM_CHAIN.id) {
        await switchChainAsync({ chainId: CLAIM_CHAIN.id });
      }
    } catch (error) {
      setSwitchError(error);
      return;
    }

    setSubmittedName(username);
    createRoot.write(username, donate);
  };

  const handleSpinSettled = () => {
    if (isConfirmed) setIsShareOpen(true);
  };

  const isCheckingWallet = walletConnected && !isRootResolved;

  const buttonLabel = isSwitching
    ? "Switching network…"
    : txStatus === "pending"
      ? "Confirm in your wallet…"
      : txStatus === "confirming"
        ? `Reserving @${submittedName}…`
        : validation.status === "valid"
          ? isCheckingWallet
            ? "Checking your wallet…"
            : `Reserve @${username}`
          : "Choose your username";

  const isButtonDisabled =
    validation.status !== "valid" || isSubmitting || isCheckingWallet;

  return (
    <main className="relative min-h-screen w-full overflow-x-clip bg-landing-bg dark:bg-landing-bg-dark">
      <Navbar />

      <div
        aria-hidden="true"
        className="claim-grid pointer-events-none absolute inset-0 text-corner-stroke/70 dark:text-corner-stroke-dark"
      />

      <section className="relative mx-auto flex w-full max-w-3xl flex-col items-center px-4 pt-24 pb-16 md:pt-28">
        <IDCard
          username={cardName}
          walletAddress={walletAddress}
          dateLabel={cardDate}
          spinning={isSubmitting && !isConfirmed}
          onSpinSettled={handleSpinSettled}
        />

        {isReserved ? (
          <ReservedView
            name={reservedName}
            isNew={isConfirmed}
            txHash={createRoot.txHash}
            onShare={() => setIsShareOpen(true)}
          />
        ) : (
          <form
            onSubmit={handleReserve}
            className="mt-14 flex w-full max-w-lg flex-col items-center text-center md:mt-16"
          >
            <h1 className="font-utsaha text-4xl leading-[1.1] font-normal md:text-6xl">
              <span className="block text-landhead-text dark:text-landhead-text-dark">
                Reserve your
              </span>
              <span className="block text-brand-blue">username.</span>
            </h1>
            <p className="mt-4 max-w-md font-utsaha text-base leading-relaxed text-gray-600 md:text-lg dark:text-gray-300">
              Reserve your username and claim your DIT.
            </p>

            <div className="mt-7 w-full max-w-md">
              <UsernameField
                value={username}
                onChange={handleUsernameChange}
                validation={validation}
                disabled={isSubmitting}
              />
            </div>

            <div className="mt-4 w-full max-w-md">
              <TermsConsent
                agreed={hasAgreed}
                onAgreedChange={handleAgreedChange}
                error={
                  termsNudge
                    ? "Accept the Terms of Use to reserve your username."
                    : undefined
                }
                disabled={isSubmitting}
                variant="page"
              />
              <DonationCheckbox
                checked={donate}
                onChange={setDonate}
                disabled={isSubmitting}
                chainId={CLAIM_CHAIN.id}
                variant="page"
                className="mt-3 text-left"
              />
            </div>

            <button
              type="submit"
              disabled={isButtonDisabled}
              className="mt-6 claim-button-primary"
            >
              {isSubmitting && (
                <Loader2
                  size={18}
                  className="animate-spin"
                  aria-hidden="true"
                />
              )}
              {buttonLabel}
              {!isSubmitting && <ArrowUpRight size={18} aria-hidden="true" />}
            </button>

            <div className="mt-4 w-full max-w-md">
              <ReserveStatus
                switchError={switchError}
                txStatus={txStatus}
                txHash={createRoot.txHash}
                txError={createRoot.error}
                showHints={validation.status === "valid" && !isSubmitting}
                onWrongChain={
                  walletConnected && walletChainId !== CLAIM_CHAIN.id
                }
                needsGas={walletConnected && balance?.value === 0n}
              />
            </div>

            <p className="mt-6 max-w-sm font-utsaha text-xs leading-relaxed text-gray-500 dark:text-gray-400">
              Reserving creates your identity on-chain, tied to this wallet.
              Your username is stored with it and can&rsquo;t be changed later.{" "}
              <Link
                href="/"
                className="underline underline-offset-2 hover:text-gray-700 dark:hover:text-gray-200"
              >
                Learn more about dit
              </Link>
            </p>
          </form>
        )}
      </section>

      {reservedName && (
        <ShareCardModal
          isOpen={isShareOpen}
          onClose={() => setIsShareOpen(false)}
          username={reservedName}
          walletAddress={walletAddress}
          dateLabel={cardDate}
          txHash={isConfirmed ? createRoot.txHash : undefined}
        />
      )}
    </main>
  );
}
