"use client";

import React, { useState, useEffect, useId } from "react";
import Link from "next/link";
import { useAttestToken } from "@/hooks/useIdentityWrites";
import { useIdentityGate } from "@/hooks/useIdentityGate";
import { useTokenDetail, useTokenOwner } from "@/hooks/useIdentityReads";
import { AttestModalProps, TxStatus } from "@/lib/types";
import { tokenFlag } from "@/lib/tokenFlags";
import { formatTokenId } from "@/lib/tokenId";
import { NO_EXPIRY_DURATION } from "@/lib/helpers";
import { TokenClaim } from "@/components/attestations/TokenClaim";
import { TransactionStatus } from "@/components/ui/TransactionStatus";
import { DonationCheckbox } from "@/components/ui/DonationCheckbox";
import { Modal } from "@/components/ui/Modal";

/** Duration presets in seconds */
const DURATION_PRESETS = [
  { label: "30 Days", seconds: 30n * 24n * 60n * 60n },
  { label: "90 Days", seconds: 90n * 24n * 60n * 60n },
  { label: "180 Days", seconds: 180n * 24n * 60n * 60n },
  { label: "1 Year", seconds: 365n * 24n * 60n * 60n },
  { label: "No expiration", seconds: NO_EXPIRY_DURATION },
] as const;

/** The contract has no exposed maximum, so only the lower bound is enforced. */
const MIN_DURATION_DAYS = 1;

export function AttestModal({
  isOpen,
  onClose,
  tokenId,
  tokenName,
  onSuccess,
}: AttestModalProps) {
  const [selectedPreset, setSelectedPreset] = useState<number>(1); // default: 90 days
  const [customDays, setCustomDays] = useState("");
  const [useCustom, setUseCustom] = useState(false);
  const [donate, setDonate] = useState(true);

  const { address, rootId } = useIdentityGate();
  const { data: ownerAddress } = useTokenOwner(tokenId);
  // The same cached read TokenClaim shows: no attesting an unseen claim.
  const { data: token } = useTokenDetail(tokenId);
  const flag = token && tokenFlag(token[10], token[11]);

  const attestToken = useAttestToken();

  const isSelfToken =
    !!address &&
    !!ownerAddress &&
    address.toLowerCase() === ownerAddress.toLowerCase();
  const hasNoRootIdentity = !rootId || rootId === 0n;

  const titleId = useId();
  const durationLabelId = `${titleId}-duration`;
  const customDaysId = `${titleId}-custom-days`;
  const customDaysErrorId = `${titleId}-custom-days-error`;
  const flagWarningId = `${titleId}-flag-warning`;

  // Auto-close on success
  useEffect(() => {
    if (attestToken.isSuccess) {
      const timer = setTimeout(() => {
        onSuccess?.();
        onClose();
      }, 2000);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attestToken.isSuccess]);

  if (!isOpen) return null;

  /** Why the custom duration cannot be submitted, if it cannot. */
  const customDaysError = (): string | undefined => {
    if (!useCustom) return undefined;
    if (!customDays.trim()) return "Enter a number of days.";
    const days = Number(customDays);
    if (!Number.isFinite(days) || !Number.isInteger(days)) {
      return "Enter a whole number of days.";
    }
    if (days < MIN_DURATION_DAYS) {
      return `Attest for at least ${MIN_DURATION_DAYS} day.`;
    }
    return undefined;
  };

  const durationError = customDaysError();

  const getDurationSeconds = (): bigint => {
    // Number() first: the field accepts forms like "2e1" that BigInt rejects.
    if (useCustom) return BigInt(Number(customDays)) * 24n * 60n * 60n;
    return DURATION_PRESETS[selectedPreset].seconds;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Previously a custom value of 0 or below fell through to a silent return.
    if (durationError) return;
    attestToken.write(tokenId, getDurationSeconds(), donate);
  };

  const getTxStatus = (): TxStatus => {
    if (attestToken.isPending) return "pending";
    if (attestToken.isConfirming) return "confirming";
    if (attestToken.isSuccess) return "success";
    if (attestToken.error) return "error";
    return "idle";
  };

  const txStatus = getTxStatus();
  const isSubmitting = txStatus === "pending" || txStatus === "confirming";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      titleId={titleId}
      title="Attest Token"
      subtitle={
        tokenName
          ? `Attesting \u201C${tokenName}\u201D (${formatTokenId(tokenId)})`
          : undefined
      }
    >
      <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
        <TokenClaim tokenId={tokenId} />

        {/* Always mounted, so a warning that loads late is announced */}
        <div
          id={flagWarningId}
          role="status"
          className={
            flag
              ? `rounded-lg border p-3 text-center font-utsaha text-sm ${
                  flag.auto
                    ? "border-red-500/30 bg-red-500/10 text-red-400"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-400"
                }`
              : "sr-only"
          }
        >
          {flag &&
            (flag.auto
              ? "⚠️ This token was flagged automatically because many of its attestations were revoked."
              : `⚠️ ${token[11]} ${token[11] === 1n ? "person" : "people"} flagged this token as untrustworthy.`)}
        </div>

        {/* Duration presets */}
        <div
          className="flex flex-col gap-2"
          role="group"
          aria-labelledby={durationLabelId}
        >
          <span
            id={durationLabelId}
            className="font-utsaha text-sm text-gray-300"
          >
            Attestation Duration
          </span>
          <div className="grid grid-cols-2 gap-2">
            {DURATION_PRESETS.map((preset, i) => (
              <button
                key={preset.label}
                type="button"
                disabled={isSubmitting}
                className={`rounded-lg px-3 py-2 font-utsaha text-sm transition-all last:col-span-2 ${
                  !useCustom && selectedPreset === i
                    ? "bg-brand-blue text-white"
                    : "bg-modal-inner-bg text-gray-400 hover:bg-modal-border hover:text-white"
                }`}
                style={{ border: "1px solid rgba(255,255,255,0.08)" }}
                onClick={() => {
                  setSelectedPreset(i);
                  setUseCustom(false);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
          {!useCustom &&
            DURATION_PRESETS[selectedPreset].seconds === NO_EXPIRY_DURATION && (
              <span className="font-utsaha text-xs text-gray-400">
                Stays active until you revoke it or the token expires.
              </span>
            )}
        </div>

        {/* Custom duration */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={isSubmitting}
            className={`w-fit font-utsaha text-xs transition-colors ${
              useCustom
                ? "text-brand-blue"
                : "text-gray-500 hover:text-gray-300"
            }`}
            onClick={() => setUseCustom(!useCustom)}
          >
            {useCustom ? "▼ Custom Duration" : "▸ Custom Duration"}
          </button>

          {useCustom && (
            <>
              <div className="flex items-center gap-2">
                <input
                  id={customDaysId}
                  type="number"
                  value={customDays}
                  onChange={(e) => setCustomDays(e.target.value)}
                  placeholder="Number of days"
                  min={MIN_DURATION_DAYS}
                  aria-label="Custom duration in days"
                  aria-invalid={!!durationError}
                  aria-describedby={
                    durationError ? customDaysErrorId : undefined
                  }
                  className="w-full rounded-lg px-4 py-2 font-utsaha text-white placeholder-gray-500 transition-all focus:ring-1 focus:ring-brand-blue focus:outline-none"
                  style={{
                    backgroundColor: "var(--color-modal-inner-bg)",
                    border: durationError
                      ? "1px solid rgba(239,68,68,0.55)"
                      : "1px solid rgba(255,255,255,0.08)",
                  }}
                  disabled={isSubmitting}
                />
                <span className="font-utsaha text-sm text-gray-400">days</span>
              </div>
              {durationError && (
                <span
                  id={customDaysErrorId}
                  className="font-utsaha text-xs text-red-400"
                >
                  {durationError}
                </span>
              )}
            </>
          )}
        </div>

        {/* Validation Warnings */}
        {isSelfToken && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-center font-utsaha text-sm text-amber-400">
            ⚠️ You cannot attest a token owned by your wallet.
          </div>
        )}

        {hasNoRootIdentity && !isSelfToken && (
          <div className="flex flex-col gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 p-3 text-center font-utsaha text-sm text-blue-300">
            <p>
              ℹ️ You need an identity before you can attest tokens on-chain.
            </p>
            <Link
              href="/onboarding"
              className="mt-1 w-full rounded-md bg-brand-blue py-1.5 font-utsaha text-xs text-white transition-colors hover:bg-blue-600"
            >
              Set up your identity
            </Link>
          </div>
        )}

        <DonationCheckbox
          checked={donate}
          onChange={setDonate}
          disabled={isSubmitting}
        />

        {/* Transaction Status */}
        <TransactionStatus
          status={txStatus}
          txHash={attestToken.txHash}
          error={attestToken.error}
          successMessage="Attestation given successfully!"
        />

        {/* Submit */}
        <button
          type="submit"
          aria-describedby={flag ? flagWarningId : undefined}
          disabled={
            isSubmitting ||
            !address ||
            isSelfToken ||
            hasNoRootIdentity ||
            !token ||
            !!durationError
          }
          className="w-full rounded-lg bg-brand-green py-2.5 font-utsaha text-black transition-all hover:bg-brand-green/90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? "Attesting…" : "Attest"}
        </button>
      </form>
    </Modal>
  );
}
