"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import { X, ChevronDown } from "lucide-react";
import { useAccount } from "wagmi";
import { isAddress, isAddressEqual } from "viem";
import { useBurnToken, useTransferToken } from "@/hooks/useIdentityWrites";
import { TOKEN_TYPE, type TokenFormProps, type TxStatus } from "@/lib/types";
import { formatTokenId, tokenTypeOf } from "@/lib/tokenId";
import { useRefreshProfileState } from "@/hooks/useProfileOffers";
import { TransactionStatus } from "@/components/ui/TransactionStatus";
import { DonationCheckbox } from "@/components/ui/DonationCheckbox";
import { useGuardedClose } from "@/hooks/useGuardedClose";
import { CloseNotice } from "@/components/ui/CloseNotice";

export function TokenForm({
  isOpen,
  onClose,
  tokenName = "Token Name",
  tokenId,
  onSuccess,
  openTransfer = false,
}: TokenFormProps) {
  const [transferAddress, setTransferAddress] = useState("");
  const [showTransfer, setShowTransfer] = useState(openTransfer);
  const [showBurnConfirm, setShowBurnConfirm] = useState(false);
  const [action, setAction] = useState<"idle" | "burning" | "transferring">(
    "idle"
  );
  const [donate, setDonate] = useState(true);

  const { address } = useAccount();
  const refresh = useRefreshProfileState();
  const burnToken = useBurnToken();
  const transferToken = useTransferToken();

  // Reset on close. Clearing this from an effect is the trade-off for the
  // parent owning `isOpen`; the effect-free fix is to remount the modal on
  // close (a `key`, or an inner component) rather than gate it on a prop.
  useEffect(() => {
    if (!isOpen) {
      setTransferAddress("");
      setShowTransfer(false);
      setShowBurnConfirm(false);
      setAction("idle");
      setDonate(true);
      burnToken.reset();
      transferToken.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Auto-close on success
  useEffect(() => {
    if (
      (action === "burning" && burnToken.isSuccess) ||
      (action === "transferring" && transferToken.isSuccess)
    ) {
      refresh();
      const timer = setTimeout(() => {
        onSuccess?.();
        onClose();
      }, 2000);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action, burnToken.isSuccess, transferToken.isSuccess]);

  // Worked out above the early return: the close guard below is a hook.
  const getTxStatus = (): TxStatus => {
    if (action === "burning") {
      if (burnToken.isPending) return "pending";
      if (burnToken.isConfirming) return "confirming";
      if (burnToken.isSuccess) return "success";
      if (burnToken.error) return "error";
    }
    if (action === "transferring") {
      if (transferToken.isPending) return "pending";
      if (transferToken.isConfirming) return "confirming";
      if (transferToken.isSuccess) return "success";
      if (transferToken.error) return "error";
    }
    return "idle";
  };

  const txStatus = getTxStatus();
  const isSubmitting = txStatus === "pending" || txStatus === "confirming";
  const { closeNotice, dismiss, requestClose } = useGuardedClose(
    isSubmitting,
    onClose
  );

  if (!isOpen || tokenId === undefined) return null;

  // A profile is only offered: it moves once the recipient accepts
  const isProfile = tokenTypeOf(tokenId) === TOKEN_TYPE.PROFILE;

  const handleBurn = () => {
    if (!showBurnConfirm) {
      setShowBurnConfirm(true);
      return;
    }
    setAction("burning");
    burnToken.write(tokenId, donate);
  };

  const recipient = transferAddress.trim();
  const isSelf =
    !!address && isAddress(recipient) && isAddressEqual(recipient, address);

  const handleTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAddress(recipient) || isSelf) return;
    setAction("transferring");
    transferToken.write(tokenId, recipient, donate);
  };

  const currentError =
    action === "burning" ? burnToken.error : transferToken.error;
  const currentTxHash =
    action === "burning" ? burnToken.txHash : transferToken.txHash;

  return (
    <div
      className="animate-in fade-in fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm duration-200"
      onClick={dismiss}
    >
      <div
        className="animate-in zoom-in-95 relative my-auto w-full max-w-xl overflow-clip rounded-2xl shadow-2xl duration-200 md:max-w-2xl"
        style={{
          backgroundColor: "var(--color-app-bg)",
          border: "1px solid rgba(255,255,255,0.06)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header, kept in view while a tall panel scrolls ── */}
        <div
          className="sticky -top-4 z-10 flex items-center justify-between rounded-t-2xl border-b border-white/5 px-6 pt-6 pb-5"
          style={{ backgroundColor: "var(--color-app-bg)" }}
        >
          {/* Title + dropdown */}
          <button
            type="button"
            className="flex min-w-0 cursor-pointer items-center gap-2 font-utsaha text-lg leading-tight text-white transition-opacity hover:opacity-80"
          >
            <span className="max-w-[260px] truncate md:max-w-sm">
              {tokenName} /{" "}
              <span className="text-base text-gray-400">
                {formatTokenId(tokenId)}
              </span>
            </span>
            <ChevronDown size={20} className="shrink-0 text-gray-400" />
          </button>

          {/* Close */}
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="ml-4 shrink-0 rounded-full p-2 text-gray-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X size={20} />
          </button>
        </div>

        {/* ── Body ── */}
        <div className="flex flex-col gap-4 px-6 py-5">
          {/* Transfer section (collapsible) */}
          <div>
            <button
              type="button"
              onClick={() => setShowTransfer(!showTransfer)}
              className="font-utsaha text-sm text-gray-400 transition-colors hover:text-white"
              disabled={isSubmitting}
            >
              {`${showTransfer ? "▼" : "▸"} ${isProfile ? "Transfer Profile" : "Transfer Token"}`}
            </button>

            {showTransfer && (
              <form
                onSubmit={handleTransfer}
                className="mt-3 flex flex-col gap-3"
              >
                <div className="flex flex-col gap-1.5">
                  <label className="font-utsaha text-sm text-gray-300">
                    Recipient Address
                  </label>
                  <input
                    type="text"
                    value={transferAddress}
                    onChange={(e) => setTransferAddress(e.target.value)}
                    placeholder="0x..."
                    disabled={isSubmitting}
                    className="w-full rounded-lg px-4 py-2 font-utsaha text-white placeholder-gray-500 transition-all focus:ring-1 focus:ring-brand-blue focus:outline-none disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--color-modal-inner-bg)",
                      border: "1px solid rgba(255,255,255,0.08)",
                    }}
                  />
                  {isSelf && (
                    <p
                      role="alert"
                      className="font-utsaha text-xs text-red-400"
                    >
                      {isProfile
                        ? "You cannot transfer your profile to yourself."
                        : "You cannot transfer a token to yourself."}
                    </p>
                  )}
                  {isProfile && (
                    <p className="font-utsaha text-xs text-gray-400">
                      The profile moves only when the recipient accepts the
                      transfer. Until then it stays yours: you can cancel the
                      transfer from your token list, a new transfer replaces it,
                      and burning the profile ends it.
                    </p>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting || !isAddress(recipient) || isSelf}
                  className="w-full rounded-lg bg-brand-blue py-2 font-utsaha text-white transition-all hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {action === "transferring" && isSubmitting
                    ? isProfile
                      ? "Sending transfer…"
                      : "Transferring…"
                    : isProfile
                      ? "Send transfer"
                      : "Transfer"}
                </button>
              </form>
            )}
          </div>

          <DonationCheckbox
            checked={donate}
            onChange={setDonate}
            disabled={isSubmitting}
          />

          {/* Transaction Status */}
          <TransactionStatus
            status={txStatus}
            txHash={currentTxHash}
            error={currentError}
            successMessage={
              action === "burning"
                ? "Token burned permanently!"
                : isProfile
                  ? "Transfer sent, waiting for the recipient to accept."
                  : "Token transferred successfully!"
            }
          />
          <CloseNotice notice={closeNotice} />

          {/* ── Action buttons ── */}
          <div className="mt-2 flex items-center gap-3">
            {/* Burn */}
            <button
              type="button"
              onClick={handleBurn}
              disabled={isSubmitting}
              className="flex flex-1 items-center justify-center gap-2.5 rounded-lg py-2.5 font-utsaha text-base text-black transition-all hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              style={{
                backgroundColor: showBurnConfirm
                  ? "var(--color-border-error)"
                  : "var(--color-text-red)",
              }}
            >
              <Image
                src="/assets/trash.svg"
                alt="burn"
                width={20}
                height={20}
              />
              {showBurnConfirm
                ? action === "burning" && isSubmitting
                  ? "Burning…"
                  : "Confirm Burn"
                : "Burn"}
            </button>
          </div>

          {showBurnConfirm && !isSubmitting && (
            <p className="text-center font-utsaha text-xs text-red-400">
              ⚠ This action is permanent and cannot be undone.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
