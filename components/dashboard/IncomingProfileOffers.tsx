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
import { noteSeenBlock, visibleOffers } from "@/lib/profileOffers";
import {
  useIncomingProfileOffers,
  useRefreshProfileState,
  type ProfileOffer,
} from "@/hooks/useProfileOffers";
import { getContractErrorMessage } from "@/lib/errors";
import { truncateAddress } from "@/lib/helpers";
import { formatTokenId } from "@/lib/tokenId";

const RETRY = "text-brand-green hover:underline";

/**
 * On /onboarding: a wallet with no identity yet can't open Home, so it is told
 * here that a profile is waiting for it, or that the check is still running or
 * failed.
 */
export function IncomingOffersNotice({
  address,
}: {
  address: `0x${string}` | undefined;
}) {
  const { data, isLoading, isError, refetch } =
    useIncomingProfileOffers(address);
  const offers = data?.offers ?? [];
  const box =
    "max-w-md rounded-lg border px-4 py-3 text-center font-utsaha text-sm";

  if (offers.length > 0) {
    return (
      <p
        role="status"
        className={`${box} border-brand-green/30 bg-brand-green/10 text-gray-300`}
      >
        {offers.length === 1
          ? "A Profile Transfer is waiting for this wallet. Create your identity, then accept it on Home."
          : `${offers.length} Profile Transfers are waiting for this wallet. Create your identity, then accept one on Home.`}
      </p>
    );
  }
  if (isError) {
    return (
      <p
        role="alert"
        className={`${box} border-card-border bg-card-bg text-gray-400`}
      >
        Couldn&apos;t check for profile transfers to this wallet.{" "}
        <button type="button" onClick={() => refetch()} className={RETRY}>
          Retry
        </button>
      </p>
    );
  }
  if (isLoading || data?.catchingUp) {
    return (
      <p
        role="status"
        className={`${box} border-card-border bg-card-bg text-gray-400`}
      >
        Checking for profile transfers to this wallet…
      </p>
    );
  }
  return null;
}

/** The offer an accept was confirmed for. */
interface Accepting {
  tokenId: bigint;
  /** e.g. "@alice (pf-2463525193)" */
  label: string;
}

/**
 * Profiles other wallets have offered to the connected one, each with an
 * Accept button, plus a note while the scan is still checking and after an
 * accept. Hidden when there is none of that; a retry if they can't be read.
 *
 * The accept transaction lives here, not in its row: a refetch can drop the
 * row (the offer reads closed) before the receipt arrives, and the
 * confirmation, the seen block and the follow-up reads must not go with it.
 */
export function IncomingProfileOffers({
  address,
  hasProfile,
}: {
  address: `0x${string}` | undefined;
  /** The wallet already holds a profile, so accepting would revert */
  hasProfile: boolean;
}) {
  const { data, isLoading, isError, refetch } =
    useIncomingProfileOffers(address);
  const chainId = useChainId();
  const refresh = useRefreshProfileState();
  const accept = useAcceptProfileTransfer();
  const [accepting, setAccepting] = useState<Accepting>();
  // The profile last accepted here, confirmed once its row is hidden
  const [accepted, setAccepted] = useState<string>();
  // Set by an accept until the wallet's profile read shows the profile, so the
  // other offers can't be accepted from a stale "no profile" meanwhile.
  const [awaitingProfile, setAwaitingProfile] = useState(false);
  // The note goes once the wallet no longer holds a profile (moved or burned
  // since), not while the read after the accept is still catching up.
  if (accepted !== undefined && !hasProfile && !awaitingProfile) {
    setAccepted(undefined);
  }
  // Accepted here: hidden until the offers are read at or after the accept's
  // block. Such a read can't show it open again, while a later offer of the
  // same profile still shows.
  const [acceptedAt, setAcceptedAt] = useState<ReadonlyMap<bigint, bigint>>(
    new Map()
  );

  // Refused because the offer changed: show what it is now.
  const offerChanged = accept.error instanceof OfferChangedError;
  useEffect(() => {
    if (offerChanged) refresh();
  }, [offerChanged, refresh]);

  useEffect(() => {
    if (accept.receiptBlock === undefined || !accepting) return;
    // Later offer reads stay at or after this block, so none can show the
    // accepted offer open again.
    noteSeenBlock(accept.receiptChainId ?? chainId, accept.receiptBlock);
    refresh();
    const block = accept.receiptBlock;
    setAcceptedAt((map) => new Map(map).set(accepting.tokenId, block));
    setAccepted(accepting.label);
    setAwaitingProfile(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accept.receiptBlock]);

  // Clears once the read shows the profile (a later burn or move then
  // re-enables Accept), or after 30 s if the read never catches up.
  useEffect(() => {
    if (!awaitingProfile) return;
    if (hasProfile) {
      setAwaitingProfile(false);
      return;
    }
    const timer = setTimeout(() => setAwaitingProfile(false), 30_000);
    return () => clearTimeout(timer);
  }, [awaitingProfile, hasProfile]);

  // Re-read the wallet a couple of times after an accept: a node a block
  // behind can still answer the first refresh from before it.
  useEffect(() => {
    if (accepted === undefined) return;
    const timers = [4_000, 12_000].map((ms) => setTimeout(refresh, ms));
    return () => timers.forEach(clearTimeout);
  }, [accepted, refresh]);

  const offers = visibleOffers(
    data?.offers ?? [],
    data?.block ?? 0n,
    acceptedAt
  );

  // The first scan, or a later one that hasn't reached the head yet; not
  // while the scan keeps failing, which is shown as an error instead.
  const checking = (isLoading || (data?.catchingUp ?? false)) && !isError;
  // The offer being accepted is gone from the list (accepted, or closed)
  const acceptingGone =
    !!accepting && !offers.some((offer) => offer.tokenId === accepting.tokenId);
  // A failed accept shows its error in its row, or here once its row is
  // gone (the refresh after a refusal, or a cancel landing first, removes
  // it).
  const listNote = (() => {
    const error = accept.error;
    if (!error || !accepting || !acceptingGone) return undefined;
    const { label } = accepting;
    if (error instanceof OfferChangedError) {
      return error.cause === undefined
        ? `The transfer of ${label} changed or closed before you accepted; nothing was sent.`
        : `Accepting ${label} failed: ${getContractErrorMessage(error)}`;
    }
    return `Accepting ${label} failed: ${getContractErrorMessage(error)}`;
  })();
  // An accept still confirming after the scan already dropped its row
  const acceptingNote =
    accept.isLoading && accepting && acceptingGone
      ? `Accepting ${accepting.label}…`
      : undefined;
  const notes = (
    <>
      {acceptingNote && (
        <p role="status" className="font-utsaha text-sm text-gray-400">
          {acceptingNote}
        </p>
      )}
      {listNote && (
        <p role="alert" className="font-utsaha text-sm text-red-400">
          {listNote}
        </p>
      )}
      {accepted && (
        <p role="status" className="font-utsaha text-sm text-brand-green">
          {accepted} accepted. It is now in this wallet&apos;s tokens.
        </p>
      )}
      {checking && (
        <p role="status" className="font-utsaha text-sm text-gray-400">
          {isLoading
            ? "Checking for profile transfers…"
            : "Still checking earlier blocks for profile transfers…"}
        </p>
      )}
    </>
  );

  // A failed scan with nothing on screen (never loaded, or a cached empty
  // list from before a new offer) would otherwise look like "no offers".
  // Cached offers stay shown, with Accept, meanwhile. The read after an
  // accept can fail while the node catches up, so the note stays shown too.
  if (isError && offers.length === 0) {
    return (
      <div className="flex w-full flex-col gap-1 rounded-2xl border border-card-border bg-card-bg px-4 py-3 sm:px-6">
        {notes}
        <div className="flex items-center justify-between gap-3 font-utsaha text-sm text-gray-400">
          <span role="alert">Couldn&apos;t load profile transfers.</span>
          <button type="button" onClick={() => refetch()} className={RETRY}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (offers.length === 0) {
    if (!accepted && !checking && !listNote && !acceptingNote) return null;
    return (
      <div className="flex w-full flex-col gap-1 rounded-2xl border border-card-border bg-card-bg px-4 py-3 sm:px-6">
        {notes}
      </div>
    );
  }

  return (
    <section
      aria-labelledby="incoming-offers"
      className="w-full rounded-2xl border border-brand-green/30 bg-card-bg p-4 sm:p-6"
    >
      <h2
        id="incoming-offers"
        className="font-utsaha text-xl text-white md:text-2xl"
      >
        Profile Transfers
      </h2>
      <p className="mt-1 font-utsaha text-sm text-gray-400">
        {hasProfile
          ? "This wallet already has a profile, and a wallet can hold only one. To accept one of these, first move yours to another wallet (transfer it from its card) or burn it, which can't be undone. The sender can still cancel the transfer until you accept."
          : "Accepting moves the profile, with its username, details, links and attestations, to this wallet."}
      </p>
      {(accepted || checking || listNote || acceptingNote) && (
        <div className="mt-2">{notes}</div>
      )}
      <ul className="mt-4 flex flex-col gap-3">
        {offers.map((offer) => {
          const mine = accepting?.tokenId === offer.tokenId;
          return (
            <OfferRow
              key={offer.tokenId.toString()}
              offer={offer}
              hasProfile={hasProfile}
              isAccepting={mine && accept.isLoading}
              // One accept at a time: a wallet can hold only one profile, and
              // after an accept hasProfile is stale until its read returns
              busy={accept.isLoading || awaitingProfile}
              error={mine ? accept.error : null}
              onConfirm={(label, donate) => {
                if (!address) return;
                accept.reset();
                setAccepting({ tokenId: offer.tokenId, label });
                accept.write(offer.tokenId, donate, {
                  pending: address,
                  owner: offer.from,
                });
              }}
            />
          );
        })}
      </ul>
    </section>
  );
}

function OfferRow({
  offer,
  hasProfile,
  isAccepting,
  busy,
  error,
  onConfirm,
}: {
  offer: ProfileOffer;
  hasProfile: boolean;
  isAccepting: boolean;
  busy: boolean;
  error: Error | null;
  onConfirm: (label: string, donate: boolean) => void;
}) {
  const { address } = useAccount();
  const { data: profile } = useProfile(offer.tokenId);
  const [confirming, setConfirming] = useState(false);

  const id = formatTokenId(offer.tokenId);
  const label = profile?.username ? `@${profile.username}` : "Profile";
  // Until the accept, the profile is still the sender's own
  const sender =
    profile?.name.trim() ||
    (profile?.username ? `@${profile.username}` : truncateAddress(offer.from));

  return (
    <li className="flex flex-col gap-3 rounded-[16px] border border-card-border p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
      <div className="min-w-0 font-utsaha">
        <p className="truncate text-lg leading-tight text-white">
          {label} <span className="text-sm text-gray-500">{id}</span>
        </p>
        <p className="truncate text-sm text-gray-400">
          Profile Transfer by{" "}
          <Link
            href={`/wallet?u=${offer.from}`}
            title={offer.from}
            className="text-brand-blue-link hover:underline"
          >
            {sender}
          </Link>
        </p>
        {error && (
          <p role="alert" className="mt-1 text-xs text-red-400">
            {getContractErrorMessage(error)}
          </p>
        )}
      </div>

      <button
        type="button"
        disabled={hasProfile || busy || !address}
        title={hasProfile ? "Move or burn your own profile first" : undefined}
        aria-label={`${isAccepting ? "Accepting" : "Accept"} ${label} (${id})`}
        onClick={() => setConfirming(true)}
        className="shrink-0 rounded-lg bg-brand-green px-4 py-2 font-utsaha text-sm text-dashboard-bg transition-all hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isAccepting ? "Accepting…" : "Accept"}
      </button>

      {confirming && (
        <ConfirmTxModal
          title="Accept profile"
          description={`Take ${label} (${id}) from ${truncateAddress(offer.from)}. A wallet can hold only one profile.`}
          confirmLabel="Accept"
          tone="green"
          onConfirm={(donate) => onConfirm(`${label} (${id})`, donate)}
          onClose={() => setConfirming(false)}
        />
      )}
    </li>
  );
}
