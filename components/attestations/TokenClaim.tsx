"use client";

import React from "react";
import { useTokenDetail } from "@/hooks/useIdentityReads";
import type { TokenTuple } from "@/hooks/useWalletTokenList";
import { tokenClaimRows } from "@/lib/tokenClaim";

/** What a token claims: the value and about text saved when it was minted. */
export function TokenClaim({ tokenId }: { tokenId: bigint }) {
  const { data, isError, refetch } = useTokenDetail(tokenId);

  if (!data) {
    return isError ? (
      <p className="font-utsaha text-sm text-red-300">
        Couldn&rsquo;t load token details.{" "}
        <button
          type="button"
          onClick={() => refetch()}
          className="text-white underline underline-offset-2 hover:opacity-80"
        >
          Try again
        </button>
      </p>
    ) : (
      <p className="font-utsaha text-sm text-gray-400">
        Loading token details…
      </p>
    );
  }

  const token = data as TokenTuple;
  // Anyone can mint any text, so both stay plain text and are never linked.
  const rows = tokenClaimRows(token[4], token[5]);

  // Profile tokens have neither.
  if (rows.length === 0) return null;

  return (
    <dl
      // Focusable so a keyboard can scroll it.
      tabIndex={0}
      aria-label="Token details"
      className="flex max-h-32 flex-col gap-2 overflow-y-auto rounded-xl border border-white/8 bg-modal-inner-bg px-3.5 py-3 font-utsaha focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:outline-none"
    >
      {rows.map(({ label, text }) => (
        <div key={label}>
          <dt className="text-xs text-gray-400">{label}</dt>
          <dd className="text-sm break-words whitespace-pre-wrap text-white">
            {text}
          </dd>
        </div>
      ))}
    </dl>
  );
}
