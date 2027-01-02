"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TokenList } from "@/components/dashboard/TokenList";
import { AttestersModal } from "@/components/attestations/AttestersModal";
import { useIdentityGate } from "@/hooks/useIdentityGate";
import type { TokenTuple } from "@/hooks/useWalletTokenList";
import {
  RECENT_PAGE_SIZE,
  useTokenDetail,
  useActiveAttestationCount,
  useTokenOwner,
  useRecentTokens,
  useMultipleTokenDetails,
  useMultipleAttestationCounts,
  useMultipleTokenOwners,
  useProfile,
  useResolveUsername,
  useRootIdentityView,
} from "@/hooks/useIdentityReads";
import { useIdentitySystemAddress } from "@/hooks/useSystemAddresses";
import { CREDENTIAL_TYPE_OPTIONS } from "@/lib/credentialType";
import { formatExpiry, truncateAddress } from "@/lib/helpers";
import { formatTokenId, parseTokenId, tokenTypeOf } from "@/lib/tokenId";
import { TOKEN_TYPE } from "@/lib/types";
import { validateUsername } from "@/lib/validation";

type SortOption = "newest" | "most-attested" | "expiring-soon";

interface RecentTokenRow {
  tokenId: string;
  name: string;
  type: string;
  isProfile: boolean;
  createdAt: bigint;
  validUntil: bigint;
  expiresIn: string;
  attestations: number;
  hasUnresolvedAttestations: boolean;
  owner: string | undefined;
}

const PRESET_TYPE_VALUES = new Set<string>(
  CREDENTIAL_TYPE_OPTIONS.map((option) => option.value)
);

const FILTER_OPTIONS: { value: string; label: string }[] = [
  { value: "all", label: "All" },
  { value: "profile", label: "Profile" },
  ...CREDENTIAL_TYPE_OPTIONS,
  { value: "custom", label: "Custom" },
];

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "most-attested", label: "Most Attested" },
  { value: "expiring-soon", label: "Expiring Soon" },
];

function SearchMessage({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-center rounded-2xl border border-card-border bg-card-bg py-16">
      <div className="px-4 text-center">
        <p className="font-utsaha text-lg text-gray-400">{title}</p>
        {hint && (
          <p className="mt-2 font-utsaha text-sm text-gray-500">{hint}</p>
        )}
        {action && <div className="mt-4">{action}</div>}
      </div>
    </div>
  );
}

function SearchLoading({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center rounded-2xl border border-card-border bg-card-bg py-12">
      <div className="text-center">
        <div className="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-brand-green border-t-transparent" />
        <p className="font-utsaha text-sm text-gray-400">{label}</p>
      </div>
    </div>
  );
}

/** One search hit that links to the page that can render it in full. */
function ResultCard({
  title,
  subtitle,
  id,
  href,
  action,
}: {
  title: string;
  subtitle: string;
  id: string;
  href: string;
  action: string;
}) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-card-border bg-card-bg p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div className="min-w-0">
        <h3 className="truncate font-utsaha text-lg text-white">{title}</h3>
        <p className="truncate font-utsaha text-sm text-gray-500">
          {subtitle} · ID: {id}
        </p>
      </div>
      <Link
        href={href}
        className="inline-flex shrink-0 items-center justify-center rounded-xl bg-brand-green px-5 py-2 font-utsaha text-base font-semibold text-dashboard-bg transition-transform duration-200 hover:scale-[1.02] hover:bg-brand-green/90"
      >
        {action}
      </Link>
    </div>
  );
}

function ProfileResult({ tokenId }: { tokenId: bigint }) {
  const { data: profile, isLoading } = useProfile(tokenId);

  if (isLoading) return <SearchLoading label="Loading profile…" />;
  // Burned or never-minted profiles read back with an empty username
  if (!profile?.username) {
    return (
      <SearchMessage
        title={`No profile ${formatTokenId(tokenId)}`}
        hint="Check the id, or search the username instead."
      />
    );
  }

  return (
    <ResultCard
      title={profile.name}
      subtitle={`@${profile.username}`}
      id={formatTokenId(tokenId)}
      href={`/profile?u=${profile.username}`}
      action="View profile"
    />
  );
}

function UsernameResult({ username }: { username: string }) {
  const { data: tokenId, isLoading } = useResolveUsername(username);

  if (isLoading) return <SearchLoading label={`Looking up @${username}…`} />;
  if (!tokenId) {
    return (
      <SearchMessage
        title={`No profile named @${username}`}
        hint="Usernames are exact: lowercase letters, numbers, dots and underscores."
      />
    );
  }
  return <ProfileResult tokenId={tokenId} />;
}

function RootResult({ rootId }: { rootId: bigint }) {
  const { data: root, isLoading } = useRootIdentityView(rootId);

  if (isLoading) return <SearchLoading label="Loading identity…" />;
  if (!root || /^0x0+$/.test(root.walletAddress)) {
    return <SearchMessage title={`No identity ${formatTokenId(rootId)}`} />;
  }

  return (
    <ResultCard
      title={root.displayName || "Unnamed identity"}
      subtitle={`Identity of ${truncateAddress(root.walletAddress)} · ${root.tokenCount} tokens`}
      id={formatTokenId(rootId)}
      href={`/wallet?u=${root.walletAddress}`}
      action="View wallet"
    />
  );
}

function SearchedToken({
  tokenId,
  onViewAttesters,
}: {
  tokenId: bigint;
  onViewAttesters: (tokenId: bigint, tokenName: string) => void;
}) {
  const { data: token } = useTokenDetail(tokenId);
  const { data: attestationCount } = useActiveAttestationCount(tokenId);
  const { data: owner } = useTokenOwner(tokenId);

  if (!token) {
    return <SearchLoading label={`Loading token ${formatTokenId(tokenId)}…`} />;
  }

  const tokenTuple = token as TokenTuple;
  // Burned or never-minted tokens read back zeroed
  if (tokenTuple[7] === 0n) {
    return (
      <SearchMessage
        title={`No token ${formatTokenId(tokenId)}`}
        hint="It may have been burned, or the id has a typo."
      />
    );
  }
  const tokenName = tokenTuple[2] || "Unnamed";
  const tokenType = tokenTuple[3] || "Unknown";
  const validUntil = tokenTuple[6];
  const attestCount = Number(attestationCount ?? 0n);

  const tokenData = [
    {
      tokenId: formatTokenId(tokenId),
      name: tokenName,
      type: tokenType,
      expiresIn: formatExpiry(validUntil),
      attestations: attestCount,
      owner: owner as string | undefined,
    },
  ];

  return (
    <TokenList
      variant="discover"
      tokens={tokenData}
      onViewAll={() => onViewAttesters(tokenId, tokenName)}
    />
  );
}

function RecentTokensFeed({
  onViewAttesters,
}: {
  onViewAttesters: (tokenId: bigint, tokenName: string) => void;
}) {
  const [limit, setLimit] = useState<bigint>(RECENT_PAGE_SIZE);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortOption>("newest");

  const {
    data: recentIds,
    isLoading: isIdsLoading,
    hasMore,
  } = useRecentTokens(limit);
  const ids = recentIds.length > 0 ? recentIds : undefined;

  const {
    data: tokenDetails,
    isLoading: isDetailsLoading,
    isError: isDetailsError,
    refetch: refetchDetails,
  } = useMultipleTokenDetails(ids);
  const {
    data: attestationCounts,
    isError: isCountsError,
    refetch: refetchCounts,
  } = useMultipleAttestationCounts(ids);
  const { data: tokenOwners } = useMultipleTokenOwners(ids);

  const [isRetrying, setIsRetrying] = useState(false);

  const identity = useIdentitySystemAddress();
  // Keep the last list and hasMore state that loaded cleanly for the active
  // deployment so "Load more" (and any failed batch read) keeps existing cards,
  // counts, and retry/load-more controls visible until the new list arrives.
  const [lastLoaded, setLastLoaded] = useState<{
    scope: `0x${string}` | undefined;
    batchRef: { tokens: RecentTokenRow[]; failedIds: Set<string> } | null;
    tokens: RecentTokenRow[];
    hasMore: boolean;
  }>({
    scope: identity,
    batchRef: null,
    tokens: [],
    hasMore: false,
  });

  // Burned ids read back zeroed and drop out; keep all loaded live tokens
  // newest-first so type filters and sorting run before the `limit` cut.
  const resolvedBatch = useMemo<{
    tokens: RecentTokenRow[];
    failedIds: Set<string>;
  } | null>(() => {
    if (!ids || !tokenDetails) return null;
    if (!tokenDetails.some((detail) => detail.status === "success")) {
      return null;
    }

    const failedIds = new Set<string>();
    const tokens = ids
      .map((id, i) => {
        const detail = tokenDetails[i];
        if (detail?.status === "failure") {
          failedIds.add(formatTokenId(id));
        }
        const token =
          detail?.status === "success"
            ? (detail.result as TokenTuple)
            : undefined;
        return { id, i, token };
      })
      .filter(
        (row): row is { id: bigint; i: number; token: TokenTuple } =>
          !!row.token && row.token[7] > 0n
      )
      .sort((a, b) => Number(b.token[7] - a.token[7]))
      .map(({ id, i, token }) => {
        const attestResult = attestationCounts?.[i];
        const ownerResult = tokenOwners?.[i];
        const owner =
          ownerResult?.status === "success"
            ? (ownerResult.result as string)
            : undefined;
        const rawType = token[3] || "Unknown";
        const countResolved = attestResult?.status === "success";

        return {
          tokenId: formatTokenId(id),
          name: token[2] || "Unnamed",
          type: rawType,
          isProfile: tokenTypeOf(id) === TOKEN_TYPE.PROFILE,
          createdAt: token[7],
          validUntil: token[6],
          expiresIn: formatExpiry(token[6]),
          attestations: countResolved ? Number(attestResult.result) : 0,
          hasUnresolvedAttestations: !countResolved,
          owner,
        };
      });

    return { tokens, failedIds };
  }, [ids, tokenDetails, attestationCounts, tokenOwners]);

  if (lastLoaded.scope !== identity) {
    setLastLoaded({
      scope: identity,
      batchRef: resolvedBatch,
      tokens: resolvedBatch?.tokens ?? [],
      hasMore: resolvedBatch ? hasMore : false,
    });
  } else if (
    resolvedBatch &&
    (lastLoaded.batchRef !== resolvedBatch || lastLoaded.hasMore !== hasMore)
  ) {
    const prevById = new Map(
      lastLoaded.tokens.map((row) => [row.tokenId, row])
    );
    let nextTokens = resolvedBatch.tokens.map((row) => {
      if (!row.hasUnresolvedAttestations) return row;
      const prev = prevById.get(row.tokenId);
      if (!prev || prev.hasUnresolvedAttestations) return row;
      return {
        ...row,
        attestations: prev.attestations,
        hasUnresolvedAttestations: false,
      };
    });
    if (resolvedBatch.failedIds.size > 0 && lastLoaded.tokens.length > 0) {
      const preserved = lastLoaded.tokens.filter((row) =>
        resolvedBatch.failedIds.has(row.tokenId)
      );
      if (preserved.length > 0) {
        nextTokens = [...nextTokens, ...preserved].sort((a, b) =>
          Number(b.createdAt - a.createdAt)
        );
      }
    }
    setLastLoaded({
      scope: identity,
      batchRef: resolvedBatch,
      tokens: nextTokens,
      hasMore,
    });
  }

  const allTokens = lastLoaded.tokens;
  const effectiveHasMore = lastLoaded.hasMore;
  const hasDetailFailure = (resolvedBatch?.failedIds.size ?? 0) > 0;
  const hasCountFailure =
    isCountsError ||
    (!!attestationCounts &&
      allTokens.some((token) => token.hasUnresolvedAttestations));

  const handleRetryFailed = async () => {
    setIsRetrying(true);
    try {
      await Promise.all([
        ...(isDetailsError || resolvedBatch === null || hasDetailFailure
          ? [refetchDetails()]
          : []),
        ...(hasCountFailure ? [refetchCounts()] : []),
      ]);
    } finally {
      setIsRetrying(false);
    }
  };

  const tokenData = useMemo(() => {
    const filtered = allTokens.filter((token) => {
      if (typeFilter === "all") return true;
      if (typeFilter === "profile") return token.isProfile;
      if (typeFilter === "custom") {
        return !token.isProfile && !PRESET_TYPE_VALUES.has(token.type);
      }
      return !token.isProfile && token.type === typeFilter;
    });
    const sorted =
      sortBy === "newest"
        ? filtered
        : [...filtered].sort((a, b) => {
            if (sortBy === "most-attested") {
              if (a.hasUnresolvedAttestations !== b.hasUnresolvedAttestations) {
                return a.hasUnresolvedAttestations ? 1 : -1;
              }
              return (
                b.attestations - a.attestations ||
                Number(b.createdAt - a.createdAt)
              );
            }
            const bucketOf = (expiresIn: string) =>
              expiresIn === "Never" ? 2 : expiresIn === "Expired" ? 1 : 0;
            const aBucket = bucketOf(a.expiresIn);
            const bBucket = bucketOf(b.expiresIn);
            if (aBucket !== bBucket) return aBucket - bBucket;
            if (aBucket === 0 && a.validUntil !== b.validUntil) {
              return Number(a.validUntil - b.validUntil);
            }
            if (aBucket === 1 && a.validUntil !== b.validUntil) {
              return Number(b.validUntil - a.validUntil);
            }
            return Number(b.createdAt - a.createdAt);
          });
    return sorted.slice(0, Number(limit));
  }, [allTokens, typeFilter, sortBy, limit]);

  const isInitialLoading =
    (isIdsLoading || (!!ids && isDetailsLoading)) && allTokens.length === 0;
  if (isInitialLoading) {
    return <SearchLoading label="Loading recent tokens…" />;
  }

  const initialReadFailed =
    !!ids &&
    !isDetailsLoading &&
    allTokens.length === 0 &&
    (isDetailsError || resolvedBatch === null || hasDetailFailure);
  if (initialReadFailed) {
    return (
      <SearchMessage
        title="Couldn’t load recent tokens"
        hint="Check your connection or network and try again."
        action={
          <button
            type="button"
            disabled={isRetrying}
            onClick={handleRetryFailed}
            className="font-utsaha text-sm text-brand-green hover:underline disabled:opacity-50"
          >
            {isRetrying ? "Retrying…" : "Retry"}
          </button>
        }
      />
    );
  }

  if (allTokens.length === 0 && !effectiveHasMore) {
    return (
      <SearchMessage
        title="No recent tokens found"
        hint="Tokens created recently will appear here"
      />
    );
  }

  const isFiltered = typeFilter !== "all";
  const isLoadingMore = !!ids && isDetailsLoading;
  const loadMoreFailed =
    !!ids &&
    !isDetailsLoading &&
    (isDetailsError ||
      resolvedBatch === null ||
      hasDetailFailure ||
      hasCountFailure);
  const showFooter = effectiveHasMore || loadMoreFailed;

  const activeSortLabel =
    SORT_OPTIONS.find((option) => option.value === sortBy)?.label ?? "Newest";

  const countLabel = effectiveHasMore
    ? isFiltered
      ? `${tokenData.length} of ${allTokens.length} loaded`
      : `${tokenData.length} loaded`
    : isFiltered
      ? `${tokenData.length} of ${allTokens.length}`
      : `${tokenData.length} ${tokenData.length === 1 ? "token" : "tokens"}`;

  const headerRight = (
    <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end sm:gap-3">
      <span className="shrink-0 rounded-full border border-brand-green/30 bg-brand-green/10 px-3 py-1 font-utsaha text-xs font-medium whitespace-nowrap text-brand-green">
        {countLabel}
      </span>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex shrink-0 items-center gap-2 rounded-lg border border-white/15 bg-modal-inner-bg px-3 py-1.5 font-utsaha text-sm whitespace-nowrap text-white transition-colors hover:border-brand-blue/60 hover:bg-modal-border data-[state=open]:border-brand-blue"
          >
            <span className="text-gray-300">Sort:</span>
            <span>{activeSortLabel}</span>
            <ChevronDown size={15} className="text-gray-300" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-44 rounded-xl border border-white/10 bg-[#18191d] p-1.5 font-utsaha text-white shadow-2xl"
        >
          <DropdownMenuRadioGroup
            value={sortBy}
            onValueChange={(value) => setSortBy(value as SortOption)}
          >
            {SORT_OPTIONS.map((option) => (
              <DropdownMenuRadioItem
                key={option.value}
                value={option.value}
                className="cursor-pointer rounded-lg py-2 pr-2.5 pl-8 text-sm text-gray-200 transition-colors hover:bg-white/10 hover:text-white focus:bg-white/10 focus:text-white data-[state=checked]:text-brand-green"
              >
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  const toolbar = (
    <div
      className="flex items-center gap-2 overflow-x-auto border-b border-white/6 pb-3 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:pb-4 [&::-webkit-scrollbar]:hidden"
      role="group"
      aria-label="Filter by credential type"
    >
      {FILTER_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={typeFilter === option.value}
          onClick={() => setTypeFilter(option.value)}
          className={`shrink-0 rounded-lg border px-3 py-1 font-utsaha text-xs whitespace-nowrap transition-colors sm:text-sm ${
            typeFilter === option.value
              ? "border-brand-blue bg-brand-blue text-white shadow-sm"
              : "border-white/12 bg-modal-inner-bg text-gray-200 hover:border-white/25 hover:bg-modal-border hover:text-white"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );

  return (
    <TokenList
      variant="discover"
      tokens={tokenData}
      headerRight={headerRight}
      toolbar={toolbar}
      emptyMessage={
        isFiltered
          ? effectiveHasMore
            ? "No matches in the loaded tokens."
            : "No tokens match this filter."
          : "No live tokens in this batch."
      }
      emptyAction={
        isFiltered ? (
          <button
            type="button"
            onClick={() => setTypeFilter("all")}
            className="rounded-xl border border-white/10 px-4 py-1.5 font-utsaha text-sm text-white transition-colors hover:bg-white/5"
          >
            Reset filters
          </button>
        ) : undefined
      }
      footer={
        showFooter ? (
          <div className="flex justify-center">
            <button
              type="button"
              disabled={isLoadingMore || isRetrying}
              onClick={() => {
                if (loadMoreFailed) {
                  void handleRetryFailed();
                } else {
                  setLimit((prev) => prev + RECENT_PAGE_SIZE);
                }
              }}
              className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-6 py-2 font-utsaha text-sm text-white transition-colors hover:bg-white/10 disabled:opacity-50 sm:w-auto"
            >
              {isRetrying
                ? "Retrying…"
                : isLoadingMore
                  ? "Loading more…"
                  : loadMoreFailed
                    ? "Retry loading more"
                    : "Load more"}
            </button>
          </div>
        ) : undefined
      }
      onViewAll={(id) => {
        const token = tokenData.find((t) => t.tokenId === id);
        onViewAttesters(parseTokenId(id)!, token?.name || "");
      }}
    />
  );
}

export default function DiscoverPage() {
  const searchParams = useSearchParams();
  const query = (searchParams?.get("q") ?? "").trim();

  // Derived from the query string, so the search needs no state of its own.
  // Ids must be complete (prefix + 10 digits): "tk-1" gets a hint, never a guess.
  const searchedId = parseTokenId(query);
  const searchedType =
    searchedId !== undefined ? tokenTypeOf(searchedId) : undefined;
  const username = query.toLowerCase();
  const isUsername =
    searchedId === undefined && validateUsername(username).status === "valid";

  // Anyone may inspect a token's attesters, connected or not.
  const [attestersTarget, setAttestersTarget] = useState<{
    tokenId: bigint;
    tokenName: string;
  } | null>(null);

  const { isConnected } = useIdentityGate();

  return (
    <main className="flex flex-col gap-6 px-4 pt-9 pb-12 sm:px-6 md:pr-14 md:pl-10">
      {!isConnected && (
        <div className="rounded-2xl border border-white/10 bg-card-bg p-6 text-center">
          <p className="font-utsaha text-gray-400">
            Connect your wallet to attest or revoke tokens
          </p>
        </div>
      )}

      {/* Search Results or Recent Feed */}
      {!query ? (
        <RecentTokensFeed
          onViewAttesters={(tokenId, tokenName) =>
            setAttestersTarget({ tokenId, tokenName })
          }
        />
      ) : searchedId !== undefined && searchedType === TOKEN_TYPE.SUB ? (
        <SearchedToken
          tokenId={searchedId}
          onViewAttesters={(tokenId, tokenName) =>
            setAttestersTarget({ tokenId, tokenName })
          }
        />
      ) : searchedId !== undefined && searchedType === TOKEN_TYPE.PROFILE ? (
        <ProfileResult tokenId={searchedId} />
      ) : searchedId !== undefined ? (
        <RootResult rootId={searchedId} />
      ) : isUsername ? (
        <UsernameResult username={username} />
      ) : /^(id|tk|pf)-/i.test(query) ? (
        <SearchMessage
          title="Ids have 10 digits after the prefix"
          hint="For example tk-0901699435. Copy the full id from the token or profile."
        />
      ) : (
        <SearchMessage
          title="Nothing matches that search"
          hint="Search a token (tk-…), profile (pf-…), identity (id-…) or a username."
        />
      )}

      {attestersTarget && (
        <AttestersModal
          isOpen
          onClose={() => setAttestersTarget(null)}
          tokenId={attestersTarget.tokenId}
          tokenName={attestersTarget.tokenName}
        />
      )}
    </main>
  );
}
