"use client";

import React from "react";
import { hexToString } from "viem";
import { useTokenDetail } from "@/hooks/useIdentityReads";
import type { TokenTuple } from "@/hooks/useWalletTokenList";

/** What a token claims: the value and about text saved when it was minted. */
export function TokenClaim({ tokenId }: { tokenId: bigint }) {
  const { data, isError } = useTokenDetail(tokenId);

  if (!data) {
    return isError ? (
      <p className="font-utsaha text-sm text-red-300">
        Couldn&rsquo;t load token details.
      </p>
    ) : (
      <p className="font-utsaha text-sm text-gray-400">
        Loading token details…
      </p>
    );
  }

  const token = data as TokenTuple;
  // Anyone can mint any text, so both stay plain text and are never linked.
  const rows = [
    { label: "Value", text: hexToString(token[4]).trim() },
    { label: "About", text: token[5].trim() },
  ].filter((row) => row.text);

  // Profile tokens have neither.
  if (rows.length === 0) return null;

  return (
    <dl
      className="flex max-h-32 flex-col gap-2 overflow-y-auto rounded-xl border border-white/8 px-3.5 py-3 font-utsaha"
      style={{
        backgroundColor: "var(--color-modal-inner-bg)",
        colorScheme: "dark",
      }}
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
