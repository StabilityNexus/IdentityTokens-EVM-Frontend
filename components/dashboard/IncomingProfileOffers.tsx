"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useAccount, useChainId } from "wagmi";
import { ConfirmTxModal } from "@/components/forms/ConfirmTxModal";
import { useProfile } from "@/hooks/useIdentityReads";
import {
  OfferChangedError,
  useAcceptProfileTransfer,
} from "@/hooks/useIdentityWrites";
import { noteSeenBlock } from "@/lib/profileOffers";
import {
  useIncomingProfileOffers,
  useRefreshProfileState,
  type ProfileOffer,
} from "@/hooks/useProfileOffers";
import { getContractErrorMessage } from "@/lib/errors";
import { truncateAddress } from "@/lib/helpers";
import { formatTokenId } from "@/lib/tokenId";

/**
 * On /onboarding: a wallet with no identity yet can't open Home, so it is told
 * here that a profile is waiting for it.
 */
export function IncomingOffersNotice({
  address,
}: {
  address: `0x${string}` | undefined;
}) {
  const offers = useIncomingProfileOffers(address).data?.offers;
  if (!offers || offers.length === 0) return null;

  return (
    <p
      role="status"
      className="max-w-md rounded-lg border border-brand-green/30 bg-brand-green/10 px-4 py-3 text-center font-utsaha text-sm text-gray-300"
    >
      {offers.length === 1
        ? "A profile has been offered to this wallet. Create your identity, then accept it on Home."
        : `${offers.length} profiles have been offered to this wallet. Create your identity, then accept one on Home.`}
    </p>
  );
}

/**
 * Profiles other wallets have offered to the connected one, each with an
 * Accept button. Hidden when there are none; a retry if they can't be read.
 */
export function IncomingProfileOffers({
  address,
  hasProfile,
}: {
  address: `0x${string}` | undefined;
  /** The wallet already holds a profile, so accepting would revert */
  hasProfile: boolean;
}) {
  const { data, isError, refetch } = useIncomingProfileOffers(address);
  // Accepted here: hidden until the offers are read at or after the accept's
  // block. Such a read can't show it open again, while a later offer of the
  // same profile still shows.
  const [acceptedAt, setAcceptedAt] = useState<ReadonlyMap<bigint, bigint>>(
    new Map()
  );
  const offers = (data?.offers ?? []).filter((offer) => {
    const block = acceptedAt.get(offer.tokenId);
    return block === undefined || data!.block >= block;
  });

  // A failed scan with nothing on screen (never loaded, or a cached empty
  // list from before a new offer) would otherwise look like "no offers".
  // Cached offers stay shown, with Accept, meanwhile.
  if (isError && offers.length === 0) {
    return (
      <div className="flex w-full items-center justify-between gap-3 rounded-2xl border border-card-border bg-card-bg px-4 py-3 font-utsaha text-sm text-gray-400 sm:px-6">
        <span role="alert">Couldn&apos;t load profile offers.</span>
        <button
          type="button"
          onClick={() => refetch()}
          className="text-brand-green hover:underline"
        >
          Retry
        </button>
      </div>
    );
  }

  if (offers.length === 0) return null;

  return (
    <section
      aria-labelledby="incoming-offers"
      className="w-full rounded-2xl border border-brand-green/30 bg-card-bg p-4 sm:p-6"
    >
      <h2
        id="incoming-offers"
        className="font-utsaha text-xl text-white md:text-2xl"
      >
        Profile offers
      </h2>
      <p className="mt-1 font-utsaha text-sm text-gray-400">
        {hasProfile
          ? "This wallet already has a profile. A wallet can hold only one, so burn yours first if you want to accept one of these."
          : "Accepting moves the profile, with its username, details, links and attestations, to this wallet."}
      </p>
      <ul className="mt-4 flex flex-col gap-3">
        {offers.map((offer) => (
          <OfferRow
            key={offer.tokenId.toString()}
            offer={offer}
            hasProfile={hasProfile}
            onAccepted={(block) =>
              setAcceptedAt((map) => new Map(map).set(offer.tokenId, block))
            }
          />
        ))}
      </ul>
    </section>
  );
}

function OfferRow({
  offer,
  hasProfile,
  onAccepted,
}: {
  offer: ProfileOffer;
  hasProfile: boolean;
  onAccepted: (block: bigint) => void;
}) {
  const { address } = useAccount();
  const chainId = useChainId();
  const { data: profile } = useProfile(offer.tokenId);
  const accept = useAcceptProfileTransfer();
  const refresh = useRefreshProfileState();
  const [confirming, setConfirming] = useState(false);

  // Refused because the offer changed: show what it is now.
  const offerChanged = accept.error instanceof OfferChangedError;
  useEffect(() => {
    if (offerChanged) refresh();
  }, [offerChanged, refresh]);

  useEffect(() => {
    if (accept.receiptBlock === undefined) return;
    // Later offer reads stay at or after this block, so none can show the
    // accepted offer open again.
    noteSeenBlock(chainId, accept.receiptBlock);
    refresh();
    onAccepted(accept.receiptBlock);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accept.receiptBlock, refresh]);

  const id = formatTokenId(offer.tokenId);
  const label = profile?.username ? `@${profile.username}` : "Profile";

  return (
    <li className="flex flex-col gap-3 rounded-[16px] border border-card-border p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
      <div className="min-w-0 font-utsaha">
        <p className="truncate text-lg leading-tight text-white">
          {label} <span className="text-sm text-gray-500">{id}</span>
        </p>
        <p className="truncate text-sm text-gray-400">
          Offered by{" "}
          <Link
            href={`/wallet?u=${offer.from}`}
            title={offer.from}
            className="text-brand-blue-link hover:underline"
          >
            {truncateAddress(offer.from)}
          </Link>
        </p>
        {accept.error && (
          <p role="alert" className="mt-1 text-xs text-red-400">
            {getContractErrorMessage(accept.error)}
          </p>
        )}
      </div>

      <button
        type="button"
        disabled={hasProfile || accept.isLoading}
        title={hasProfile ? "Burn your own profile first" : undefined}
        aria-label={`${accept.isLoading ? "Accepting" : "Accept"} ${label} (${id})`}
        onClick={() => {
          accept.reset();
          setConfirming(true);
        }}
        className="shrink-0 rounded-lg bg-brand-green px-4 py-2 font-utsaha text-sm text-dashboard-bg transition-all hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {accept.isLoading ? "Accepting…" : "Accept"}
      </button>

      {confirming && (
        <ConfirmTxModal
          title="Accept profile"
          description={`Take ${label} (${id}) from ${truncateAddress(offer.from)}. A wallet can hold only one profile.`}
          confirmLabel="Accept"
          tone="green"
          onConfirm={(donate) => {
            if (!address) return;
            accept.write(offer.tokenId, donate, {
              pending: address,
              owner: offer.from,
            });
          }}
          onClose={() => setConfirming(false)}
        />
      )}
    </li>
  );
}
