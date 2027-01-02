"use client";

import React from "react";
import { TokenCard } from "../cards/TokenCard";
import { TokenListProps } from "@/lib/types";
import { getCardVariant, getSectionTitle } from "@/lib/helpers";

export function TokenList({
  variant,
  tokens,
  className = "",
  title,
  headerRight,
  toolbar,
  onViewAll,
  readOnly = false,
  emptyMessage = "No tokens found.",
  emptyAction,
  footer,
}: TokenListProps) {
  const cardVariant = getCardVariant(variant);
  const heading = title ?? getSectionTitle(variant);

  return (
    <div
      className={`w-full overflow-hidden rounded-2xl border border-card-border bg-card-bg p-4 sm:p-6 ${className}`}
    >
      {/* Section Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 md:mb-6">
        <h2 className="font-utsaha text-xl text-white md:text-2xl">
          {heading}
        </h2>
        {headerRight}
      </div>

      {toolbar && <div className="mb-5">{toolbar}</div>}

      {/* Token Cards */}
      <div className="flex flex-col gap-3">
        {tokens.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-center font-utsaha text-lg text-gray-500">
            <span>{emptyMessage}</span>
            {emptyAction}
          </div>
        ) : (
          tokens.map((token) => (
            <TokenCard
              key={token.tokenId}
              variant={cardVariant}
              tokenId={token.tokenId}
              name={token.name}
              type={token.type}
              expiresIn={token.expiresIn}
              attestations={token.attestations}
              onViewAll={onViewAll ? () => onViewAll(token.tokenId) : undefined}
              readOnly={readOnly}
              owner={token.owner}
            />
          ))
        )}
      </div>

      {footer && <div className="mt-5">{footer}</div>}
    </div>
  );
}

export default TokenList;
