"use client";

import React, { useEffect, useId, useState } from "react";
import Link from "next/link";
import { ActiveAllToggle, StatusBadge } from "./AttestersModal";
import { ConfirmTxModal } from "@/components/forms/ConfirmTxModal";
import { Modal } from "@/components/ui/Modal";
import { ProfileCard } from "@/components/profile/ProfileCard";
import {
  useGivenAttestations,
  type GivenAttestations,
} from "@/hooks/useGivenAttestations";
import { useRevokeAttestation } from "@/hooks/useIdentityWrites";
import { getContractErrorMessage } from "@/lib/errors";
import {
  NO_EXPIRY_DURATION,
  attestationStatus,
  countActiveAttesters,
  formatAttestationLength,
  formatExpiry,
  formatTimeAgo,
  truncateAddress,
} from "@/lib/helpers";
import { formatTokenId, tokenTypeOf } from "@/lib/tokenId";
import { TOKEN_TYPE, TokenAttester, WhoAttestedData } from "@/lib/types";
import { cn } from "@/lib/utils";

interface WhoAttestedProps extends WhoAttestedData {
  /** The dashboard card beside the ID card, or the profile page's side card. */
  variant: "dashboard" | "profile";
  /** Dashboard only: whose given attestations the "Given" view lists. */
  rootId?: bigint | null;
  /** Whether this is the viewer's own wallet, which can revoke. */
  isOwn?: boolean;
}

type View = "received" | "given";

// Rows are a fixed height, so the loading and empty states can hold exactly the
// space the rows take. The dashboard card can't outgrow the ID card beside it,
// so it fits 3 rows. Gaps are in px.
const ROW_PX = 54;
const VARIANTS = {
  dashboard: {
    rows: 3,
    gap: 6,
    viewAll: "text-brand-blue hover:text-blue-400",
  },
  profile: {
    rows: 4,
    gap: 16,
    viewAll: "text-profile-accent-soft hover:text-white",
  },
} as const;

const isActive = (attester: TokenAttester) =>
  attestationStatus(attester.attestation) === "active";

/** Who attested a wallet's tokens, newest first, with the full list in a modal. */
export function WhoAttested({
  attesters,
  isLoading,
  isError,
  variant,
  rootId,
  isOwn = false,
}: WhoAttestedProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [view, setView] = useState<View>("received");
  // Stays true once Given is opened: nothing is read before, and a revoke's
  // status survives a look at Received.
  const [givenOpened, setGivenOpened] = useState(false);
  const isGiven = view === "given";
  const given = useGivenAttestations(
    givenOpened && rootId ? rootId : undefined
  );
  const { rows, gap, viewAll } = VARIANTS[variant];
  const shown = attesters.filter(isActive).slice(0, rows);
  const people = countActiveAttesters(attesters);
  const label = isGiven ? "Attested" : "Who attested";
  const count = isGiven ? given.given.length : people;
  const title = count > 0 ? `${label} · ${count}` : label;
  const hasMore = isGiven
    ? given.given.length > rows
    : attesters.length > shown.length;

  // Whatever the card leaves out, revoked and expired included, is in the modal.
  const action = hasMore && (
    <button
      type="button"
      onClick={() => setIsModalOpen(true)}
      className={cn("shrink-0 font-utsaha text-sm transition-colors", viewAll)}
    >
      View all
    </button>
  );

  const body = (
    <div
      className={cn("flex flex-1 flex-col", isGiven && "hidden")}
      style={{ minHeight: rows * ROW_PX + (rows - 1) * gap }}
    >
      {isError ? (
        <p className="m-auto font-utsaha text-sm text-red-300">
          Couldn&rsquo;t load attestations.
        </p>
      ) : isLoading ? (
        <div className="flex flex-col" style={{ gap }}>
          {Array.from({ length: rows }, (_, i) => (
            <div
              key={i}
              className="rounded-xl bg-white/5 motion-safe:animate-pulse"
              style={{ height: ROW_PX }}
            />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="m-auto flex flex-col gap-1 text-center">
          <p className="font-utsaha text-sm text-white">
            No active attestations
          </p>
          <p className="font-utsaha text-xs text-gray-400">
            When someone attests one of these tokens, they show up here.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col" style={{ gap }}>
          {shown.map((attester, i) => (
            <AttesterRow
              key={`${attester.tokenId}-${attester.attestation.attesterTokenId}-${i}`}
              attester={attester}
            />
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <>
      {variant === "profile" ? (
        <ProfileCard title={title} action={action}>
          {body}
        </ProfileCard>
      ) : (
        <section className="flex w-full flex-col gap-3 overflow-hidden rounded-2xl border border-card-border bg-card-bg p-5 lg:h-full">
          {/* The smaller title keeps this on one line on narrow desktops, where
              a second line would outgrow the ID card. */}
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3">
            <h3 className="font-utsaha text-xl leading-tight text-white md:text-2xl lg:max-[1340px]:text-xl">
              {title}
            </h3>
            <div className="flex items-center gap-2">
              <ViewToggle
                view={view}
                onChange={(next) => {
                  setView(next);
                  if (next === "given") setGivenOpened(true);
                }}
              />
              {action}
            </div>
          </div>
          {body}
          {givenOpened && (
            <GivenList
              {...given}
              isOwn={isOwn}
              hidden={!isGiven}
              isListOpen={isGiven && isModalOpen}
              onCloseList={() => setIsModalOpen(false)}
            />
          )}
        </section>
      )}

      {isModalOpen && !isGiven && (
        <WhoAttestedModal
          attesters={attesters}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </>
  );
}

function WhoAttestedModal({
  attesters,
  onClose,
}: {
  attesters: TokenAttester[];
  onClose: () => void;
}) {
  const titleId = useId();
  const [activeOnly, setActiveOnly] = useState(true);
  const listed = activeOnly ? attesters.filter(isActive) : attesters;
  const people = new Set(listed.map((a) => a.attestation.attesterTokenId)).size;
  const tokens = new Set(listed.map((a) => a.tokenId)).size;
  const count = (n: number, noun: string) =>
    `${n} ${noun}${n === 1 ? "" : "s"}`;

  return (
    <Modal
      isOpen
      onClose={onClose}
      titleId={titleId}
      title="Who attested"
      subtitle="Who has vouched for these tokens"
      widthClassName="max-w-lg"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <p className="font-utsaha text-sm text-gray-400">
            {count(listed.length, "attestation")} from{" "}
            {count(people, "attester")} on {count(tokens, "token")}
          </p>
          <ActiveAllToggle activeOnly={activeOnly} onChange={setActiveOnly} />
        </div>

        {listed.length === 0 ? (
          <p className="py-8 text-center font-utsaha text-sm text-gray-400">
            No active attestations.
          </p>
        ) : (
          <ul className="flex max-h-[22rem] flex-col gap-2 overflow-y-auto">
            {listed.map((attester, i) => (
              <AttesterRow
                key={`${attester.tokenId}-${attester.attestation.attesterTokenId}-${i}`}
                attester={attester}
                showWhen
              />
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

/** A profile token opens the profile; any other token opens its search result. */
function tokenHref(id: bigint) {
  const tokenId = formatTokenId(id);
  return tokenTypeOf(id) === TOKEN_TYPE.PROFILE
    ? `/profile?u=${tokenId}`
    : `/discover?q=${tokenId}`;
}

function AttesterRow({
  attester,
  showWhen = false,
}: {
  attester: TokenAttester;
  /** Adds how long ago it was given; the modal has room for it. */
  showWhen?: boolean;
}) {
  const { attestation } = attester;
  const status = attestationStatus(attestation);
  // Same fallback as the per-token attesters list.
  const name =
    attester.displayName?.trim() ||
    truncateAddress(attestation.attesterAddress, 8, 6);
  const tokenId = formatTokenId(attester.tokenId);

  return (
    <li
      className={cn(
        "flex shrink-0 flex-col justify-center rounded-xl border border-white/8 bg-white/[0.03] px-3.5",
        status !== "active" && "opacity-60"
      )}
      style={{ height: ROW_PX }}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {/* The attester's wallet view, as in the per-token attesters list. */}
          <Link
            href={`/wallet?u=${attestation.attesterAddress}`}
            className="truncate font-utsaha text-sm text-white transition-colors hover:text-brand-blue hover:underline"
          >
            {name}
          </Link>
          <StatusBadge status={status} />
        </div>
        <span className="shrink-0 font-utsaha text-xs text-gray-400">
          {formatAttestationLength(attestation)}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 font-utsaha text-xs text-gray-400">
        <Link
          href={tokenHref(attester.tokenId)}
          className="flex min-w-0 gap-1 transition-colors hover:text-white"
        >
          <span className="truncate">{attester.tokenName}</span>
          <span className="shrink-0">· {tokenId}</span>
        </Link>
        {showWhen && (
          <span className="shrink-0">
            {formatTimeAgo(attestation.timestamp)}
          </span>
        )}
      </div>
    </li>
  );
}

/** The Received / Given switch, styled like ActiveAllToggle. */
function ViewToggle({
  view,
  onChange,
}: {
  view: View;
  onChange: (view: View) => void;
}) {
  return (
    <div className="flex rounded-lg border border-white/10 p-0.5">
      {(
        [
          ["Received", "received"],
          ["Given", "given"],
        ] as const
      ).map(([label, value]) => (
        <button
          key={value}
          type="button"
          onClick={() => onChange(value)}
          aria-pressed={view === value}
          className={cn(
            "rounded-md px-2 py-1 font-utsaha text-xs transition-colors",
            view === value
              ? "bg-white/10 text-white"
              : "text-gray-400 hover:text-white"
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

type GivenAttestation = GivenAttestations["given"][number];

/** The tokens a wallet attests, in the card and in the "View all" modal. */
function GivenList({
  given,
  isLoading,
  isError,
  markRevoked,
  refetch,
  retry,
  isOwn,
  hidden,
  isListOpen,
  onCloseList,
}: GivenAttestations & {
  isOwn: boolean;
  hidden: boolean;
  isListOpen: boolean;
  onCloseList: () => void;
}) {
  const titleId = useId();
  const { rows: maxRows, gap } = VARIANTS.dashboard;
  const revoke = useRevokeAttestation();
  const [confirming, setConfirming] = useState<GivenAttestation | null>(null);
  const [revoking, setRevoking] = useState<GivenAttestation | null>(null);

  // The row goes at once; the refresh may fail or still return it.
  const { isSuccess, reset } = revoke;
  useEffect(() => {
    if (!isSuccess || !revoking) return;
    markRevoked(revoking);
    reset();
    refetch();
  }, [isSuccess, revoking, markRevoked, reset, refetch]);

  const status = revoke.error
    ? getContractErrorMessage(revoke.error)
    : revoke.isLoading
      ? "Revoking…"
      : null;

  const renderRows = (rows: GivenAttestation[], className?: string) =>
    isLoading ? (
      <div className="flex flex-col" style={{ gap }}>
        {Array.from({ length: maxRows }, (_, i) => (
          <div
            key={i}
            className="rounded-xl bg-white/5 motion-safe:animate-pulse"
            style={{ height: ROW_PX }}
          />
        ))}
      </div>
    ) : isError ? (
      <div className="m-auto flex flex-col items-center gap-2">
        <p className="font-utsaha text-sm text-red-300">
          Couldn&rsquo;t load attestations.
        </p>
        <button
          type="button"
          onClick={retry}
          className="rounded-lg border border-white/10 px-3 py-1 font-utsaha text-xs text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          Try again
        </button>
      </div>
    ) : rows.length === 0 ? (
      <div className="m-auto flex flex-col gap-1 text-center">
        <p className="font-utsaha text-sm text-white">No active attestations</p>
        <p className="font-utsaha text-xs text-gray-400">
          {isOwn
            ? "When you attest a token, it shows up here."
            : "When this wallet attests a token, it shows up here."}
        </p>
      </div>
    ) : (
      <ul className={cn("flex flex-col", className)} style={{ gap }}>
        {rows.map((row) => (
          <GivenRow
            key={String(row.tokenId)}
            row={row}
            status={isOwn && row.tokenId === revoking?.tokenId ? status : null}
            isError={!!revoke.error}
            disabled={revoke.isLoading || revoke.isSuccess}
            onRevoke={
              isOwn
                ? () => {
                    revoke.reset();
                    setConfirming(row);
                  }
                : undefined
            }
          />
        ))}
      </ul>
    );

  return (
    <>
      <div
        className={cn("flex flex-1 flex-col", hidden && "hidden")}
        style={{ minHeight: maxRows * ROW_PX + (maxRows - 1) * gap }}
      >
        {renderRows(given.slice(0, maxRows))}
      </div>

      {/* Hidden while confirming: every open Modal reacts to Escape and Tab. */}
      <Modal
        isOpen={isListOpen && !(isOwn && confirming)}
        onClose={onCloseList}
        titleId={titleId}
        title="Attested"
        subtitle="Active attestations given, soonest to expire first"
        widthClassName="max-w-lg"
      >
        {renderRows(given, "max-h-[22rem] overflow-y-auto")}
      </Modal>

      {isOwn && confirming && (
        <ConfirmTxModal
          title="Revoke attestation"
          description={`Withdraw your attestation of “${confirming.name || formatTokenId(confirming.tokenId)}”. It stops counting toward this token’s trust.`}
          confirmLabel="Revoke"
          tone="red"
          onConfirm={(donate) => {
            setRevoking(confirming);
            revoke.write(confirming.tokenId, donate);
          }}
          onClose={() => setConfirming(null)}
        />
      )}
    </>
  );
}

function GivenRow({
  row,
  status,
  isError,
  disabled,
  onRevoke,
}: {
  row: GivenAttestation;
  /** Progress or error of this row's revoke; takes the second line's place. */
  status: string | null;
  isError: boolean;
  disabled: boolean;
  /** Left out when the viewer can't revoke. */
  onRevoke?: () => void;
}) {
  const tokenId = formatTokenId(row.tokenId);

  return (
    <li
      className="flex shrink-0 items-center justify-between gap-3 rounded-xl border border-white/8 bg-white/[0.03] px-3.5"
      style={{ height: ROW_PX }}
    >
      <div className="min-w-0 flex-1 font-utsaha text-xs text-gray-400">
        <Link
          href={tokenHref(row.tokenId)}
          className="flex min-w-0 items-baseline gap-1 transition-colors hover:text-white"
        >
          <span className="truncate text-sm text-white">
            {row.name || tokenId}
          </span>
          {row.name && <span className="shrink-0">· {tokenId}</span>}
        </Link>
        {status ? (
          <p
            role="status"
            title={status}
            className={cn("truncate", isError && "text-red-400")}
          >
            {status}
          </p>
        ) : (
          <p className="truncate">
            {row.holder && (
              <>
                <Link
                  href={`/wallet?u=${row.holder}`}
                  className="transition-colors hover:text-white"
                >
                  {truncateAddress(row.holder)}
                </Link>
                {" · "}
              </>
            )}
            {row.expiresAt >= NO_EXPIRY_DURATION
              ? "never expires"
              : `expires in ${formatExpiry(row.expiresAt)}`}
          </p>
        )}
      </div>
      {onRevoke && (
        <button
          type="button"
          disabled={disabled}
          onClick={onRevoke}
          className="shrink-0 rounded-lg border border-red-500/20 bg-red-500/10 px-2 py-1.5 font-utsaha text-xs text-red-500 transition-colors hover:bg-red-500/20 disabled:opacity-50"
        >
          Revoke
        </button>
      )}
    </li>
  );
}

export default WhoAttested;
