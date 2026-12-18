"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { isAddressEqual, zeroAddress } from "viem";
import { ConfirmTxModal } from "@/components/forms/ConfirmTxModal";
import { usePendingProfileTransfer } from "@/hooks/useIdentityReads";
import {
  OfferChangedError,
  useCancelProfileTransfer,
} from "@/hooks/useIdentityWrites";
import { useRefreshProfileState } from "@/hooks/useProfileOffers";
import { getContractErrorMessage } from "@/lib/errors";
import { truncateAddress } from "@/lib/helpers";

/**
 * On the holder's own profile token: the wallet it is offered to, if any,
 * and a Cancel offer button. Renders nothing while there is no offer, and a
 * retry if the offer can't be read.
 */
export function ProfileOfferStatus({ tokenId }: { tokenId: bigint }) {
  const cancel = useCancelProfileTransfer();
  const refresh = useRefreshProfileState();
  const [confirming, setConfirming] = useState(false);
  // The recipient whose offer was cancelled, until a read shows it gone
  const [cancelledFor, setCancelledFor] = useState<string>();
  // Polls after a cancel, so a refetch from a node a block behind is retried
  const {
    data: pending,
    isError,
    refetch,
  } = usePendingProfileTransfer(
    tokenId,
    cancel.isSuccess && cancelledFor !== undefined ? 3_000 : false
  );

  // Refused because the offer changed: show what it is now.
  const offerChanged = cancel.error instanceof OfferChangedError;
  useEffect(() => {
    if (offerChanged) refresh();
  }, [offerChanged, refresh]);

  useEffect(() => {
    if (!cancel.isSuccess) return;
    refresh();
    // Stop polling after a while even if the offer still reads as open (it
    // may have been made again to the same wallet in the meantime).
    const timer = setTimeout(() => setCancelledFor(undefined), 30_000);
    return () => clearTimeout(timer);
  }, [cancel.isSuccess, refresh]);

  const hasOffer = !!pending && !isAddressEqual(pending, zeroAddress);

  // Once the refetch shows the offer gone, a new offer to the same wallet
  // can be cancelled again (state adjusted during render, not in an effect).
  if (cancel.isSuccess && !hasOffer && cancelledFor !== undefined) {
    setCancelledFor(undefined);
  }

  // A failed read with no offer on screen (never loaded, or a cached "no
  // offer" from before a new one) would otherwise look like "no offer" and
  // hide a possible offer and its Cancel. A cached real offer stays shown,
  // with Cancel, meanwhile.
  if (isError && !hasOffer) {
    return (
      <div className="flex w-full items-center justify-between gap-3 rounded-lg border border-brand-blue/30 bg-brand-blue/10 px-3 py-2 font-utsaha text-sm text-gray-400 xl:col-span-12">
        <span role="alert">Couldn&apos;t load this profile&apos;s offer.</span>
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

  if (!hasOffer && !cancel.isSuccess && !cancel.error) return null;

  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-blue/30 bg-brand-blue/10 px-3 py-2 font-utsaha text-sm xl:col-span-12">
      {hasOffer ? (
        <span role="status" className="min-w-0 text-gray-300">
          Offer sent to{" "}
          <Link
            href={`/wallet?u=${pending}`}
            title={pending}
            className="text-brand-blue-link hover:underline"
          >
            {truncateAddress(pending)}
          </Link>
          , waiting for them to accept.
        </span>
      ) : (
        <span
          className={cancel.error ? "text-red-400" : "text-gray-400"}
          role={cancel.error ? "alert" : "status"}
        >
          {cancel.error
            ? getContractErrorMessage(cancel.error)
            : "Offer cancelled."}
        </span>
      )}

      {hasOffer && (
        <button
          type="button"
          disabled={
            cancel.isLoading || (cancel.isSuccess && pending === cancelledFor)
          }
          onClick={() => {
            cancel.reset();
            setConfirming(true);
          }}
          className="shrink-0 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-1.5 text-xs text-red-500 transition-colors hover:bg-red-500/20 disabled:opacity-50 sm:text-sm"
        >
          {cancel.isLoading ? "Cancelling…" : "Cancel offer"}
        </button>
      )}

      {hasOffer && cancel.error && (
        <span role="alert" className="w-full text-xs text-red-400">
          {getContractErrorMessage(cancel.error)}
        </span>
      )}

      {confirming && hasOffer && (
        <ConfirmTxModal
          title="Withdraw profile offer"
          description={`Withdraw the offer to ${truncateAddress(pending)}. Your profile stays with you, and you can offer it again later.`}
          confirmLabel="Withdraw offer"
          tone="red"
          onConfirm={(donate) => {
            setCancelledFor(pending);
            cancel.write(tokenId, donate, { pending });
          }}
          onClose={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
