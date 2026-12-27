"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { z } from "zod";
import { useCreateToken } from "@/hooks/useIdentityWrites";
import { useIdentityGate } from "@/hooks/useIdentityGate";
import { endOfLocalDayTimestamp, toLocalDateInputValue } from "@/lib/date";
import { CreateTokenModalProps, TxStatus } from "@/lib/types";
import { TransactionStatus } from "@/components/ui/TransactionStatus";
import { DonationCheckbox } from "@/components/ui/DonationCheckbox";
import { useGuardedClose } from "@/hooks/useGuardedClose";
import { CloseNotice } from "@/components/ui/CloseNotice";

export const tokenSchema = z.object({
  name: z.string().min(1, "Token Name is required"),
  type: z.string().trim().min(1, "Token Type is required"),
  value: z.string().min(1, "Token Value is required"),
  about: z.string().optional(),
  validUntil: z.string().optional(), // ISO date string, empty = no expiry
});

type TokenState = z.infer<typeof tokenSchema>;

// Select value that reveals the free-text type input
const CUSTOM_TYPE = "__custom__";

export function CreateTokenModal({
  isOpen,
  onClose,
  onSuccess,
}: CreateTokenModalProps) {
  const [tokenState, setTokenState] = useState<TokenState>({
    name: "",
    type: "",
    value: "",
    about: "",
    validUntil: "",
  });
  const [errors, setErrors] = useState<
    Partial<Record<keyof TokenState, string>>
  >({});
  const [isCustomType, setIsCustomType] = useState(false);

  const router = useRouter();
  const { hasRootIdentity, address, refetchWalletTokens } = useIdentityGate();

  // Write hooks
  const createToken = useCreateToken();

  const [step, setStep] = useState<"idle" | "creating-token">("idle");
  const [donate, setDonate] = useState(true);

  // Declared ahead of the effects below, which call them from their timers.
  const handleClose = useCallback(() => {
    setTokenState({ name: "", type: "", value: "", about: "", validUntil: "" });
    setErrors({});
    setIsCustomType(false);
    setStep("idle");
    setDonate(true);
    createToken.reset();
    onClose();
  }, [onClose, createToken]);

  const submitToken = useCallback(() => {
    // Convert validUntil date to Unix timestamp (0 = no expiry)
    let validUntilTimestamp = 0n;
    if (tokenState.validUntil) {
      validUntilTimestamp = endOfLocalDayTimestamp(tokenState.validUntil);
    }

    setStep("creating-token");
    createToken.write(
      {
        tokenName: tokenState.name,
        tokenType: tokenState.type.trim(),
        tokenValue: tokenState.value,
        about: tokenState.about || "",
        validUntil: validUntilTimestamp,
      },
      donate
    );
  }, [tokenState, createToken, donate]);

  // After token creation succeeds, clean up
  useEffect(() => {
    if (step === "creating-token" && createToken.isSuccess) {
      refetchWalletTokens();
      const timer = setTimeout(() => {
        onSuccess?.();
        handleClose();
      }, 2000);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, createToken.isSuccess]);

  const handleChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >
  ) => {
    const { name, value } = e.target;
    setTokenState((prev) => ({ ...prev, [name]: value }));
    if (errors[name as keyof TokenState]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const handleTypeSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const custom = e.target.value === CUSTOM_TYPE;
    setIsCustomType(custom);
    setTokenState((prev) => ({ ...prev, type: custom ? "" : e.target.value }));
    setErrors((prev) => ({ ...prev, type: undefined }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // A token hangs off a root identity, and that is created in /onboarding
    // where the display name and the terms are confirmed — never from here.
    if (!hasRootIdentity) {
      router.push("/onboarding");
      return;
    }

    const result = tokenSchema.safeParse(tokenState);
    if (!result.success) {
      const newErrors: Partial<Record<keyof TokenState, string>> = {};
      result.error.issues.forEach((issue) => {
        if (issue.path[0]) {
          newErrors[issue.path[0] as keyof TokenState] = issue.message;
        }
      });
      setErrors(newErrors);
      return;
    }

    // Validate validUntil is in the future if set
    if (tokenState.validUntil) {
      if (
        Number(endOfLocalDayTimestamp(tokenState.validUntil)) * 1000 <=
        Date.now()
      ) {
        setErrors((prev) => ({
          ...prev,
          validUntil: "Expiry must be in the future.",
        }));
        return;
      }
    }

    submitToken();
  };

  const getTxStatus = (): TxStatus => {
    if (step === "creating-token") {
      if (createToken.isPending) return "pending";
      if (createToken.isConfirming) return "confirming";
      if (createToken.isSuccess) return "success";
      if (createToken.error) return "error";
    }
    return "idle";
  };

  const txStatus = getTxStatus();
  const isSubmitting = txStatus === "pending" || txStatus === "confirming";
  const { closeNotice, dismiss, requestClose } = useGuardedClose(
    isSubmitting,
    handleClose
  );

  // Below the hooks: a hook can't follow an early return.
  if (!isOpen) return null;

  const currentError = createToken.error;
  const currentTxHash = createToken.txHash;

  // Minimum date for the date picker (tomorrow)
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const minDate = toLocalDateInputValue(tomorrow);

  return (
    <div
      className="animate-in fade-in fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm duration-200"
      onClick={dismiss}
    >
      <div
        className="animate-in zoom-in-95 relative my-auto w-full max-w-xl rounded-2xl p-6 shadow-2xl duration-200 md:max-w-2xl md:p-8"
        style={{
          backgroundColor: "var(--color-app-bg)",
          border: "1px solid rgba(255,255,255,0.06)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header, kept in view while a tall panel scrolls */}
        <div
          className="sticky -top-4 z-10 -mx-6 -mt-6 mb-6 flex items-start justify-between gap-4 rounded-t-2xl border-b border-white/5 px-6 pt-6 pb-4 md:-mx-8 md:-mt-8 md:px-8 md:pt-8"
          style={{ backgroundColor: "var(--color-app-bg)" }}
        >
          <h2 className="font-utsaha text-2xl text-white">
            Mint Identity Token
          </h2>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="-mt-2 -mr-2 shrink-0 rounded-full p-2 text-gray-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X size={20} />
          </button>
        </div>

        {/* Form */}
        <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
          {/* Token Name */}
          <div className="flex flex-col gap-1.5">
            <label className="font-utsaha text-sm text-gray-300">
              Token Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="name"
              value={tokenState.name}
              onChange={handleChange}
              placeholder="Enter the token name"
              disabled={isSubmitting}
              className="w-full rounded-lg px-4 py-2 font-utsaha text-white placeholder-gray-500 transition-all focus:ring-1 focus:ring-brand-blue focus:outline-none disabled:opacity-50"
              style={{
                backgroundColor: "var(--color-modal-inner-bg)",
                border: "1px solid rgba(255,255,255,0.08)",
              }}
            />
            {errors.name && (
              <span className="text-xs text-red-500">{errors.name}</span>
            )}
          </div>

          {/* Token Type */}
          <div className="flex flex-col gap-1.5">
            <label className="font-utsaha text-sm text-gray-300">
              Token Type <span className="text-red-500">*</span>
            </label>
            <select
              name="type"
              value={isCustomType ? CUSTOM_TYPE : tokenState.type}
              onChange={handleTypeSelect}
              disabled={isSubmitting}
              className="w-full appearance-none rounded-lg px-4 py-2 font-utsaha text-white transition-all focus:ring-1 focus:ring-brand-blue focus:outline-none disabled:opacity-50"
              style={{
                backgroundColor: "var(--color-modal-inner-bg)",
                border: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              <option value="" disabled>
                Select a Token Type
              </option>
              <option value="education">Education Credential</option>
              <option value="professional">Professional Skill</option>
              <option value="achievement">Achievement</option>
              <option value="membership">Membership</option>
              <option value="socials">Socials</option>
              <option value={CUSTOM_TYPE}>Custom…</option>
            </select>
            {isCustomType && (
              <input
                type="text"
                name="type"
                value={tokenState.type}
                onChange={handleChange}
                placeholder="Enter your own token type"
                aria-label="Custom token type"
                maxLength={32}
                disabled={isSubmitting}
                className="w-full rounded-lg px-4 py-2 font-utsaha text-white placeholder-gray-500 transition-all focus:ring-1 focus:ring-brand-blue focus:outline-none disabled:opacity-50"
                style={{
                  backgroundColor: "var(--color-modal-inner-bg)",
                  border: "1px solid rgba(255,255,255,0.08)",
                }}
              />
            )}
            {errors.type && (
              <span className="text-xs text-red-500">{errors.type}</span>
            )}
          </div>

          {/* Token Value */}
          <div className="flex flex-col gap-1.5">
            <label className="font-utsaha text-sm text-gray-300">
              Token Value <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="value"
              value={tokenState.value}
              onChange={handleChange}
              placeholder="Enter the token value"
              disabled={isSubmitting}
              className="w-full rounded-lg px-4 py-2 font-utsaha text-white placeholder-gray-500 transition-all focus:ring-1 focus:ring-brand-blue focus:outline-none disabled:opacity-50"
              style={{
                backgroundColor: "var(--color-modal-inner-bg)",
                border: "1px solid rgba(255,255,255,0.08)",
              }}
            />
            {errors.value && (
              <span className="text-xs text-red-500">{errors.value}</span>
            )}
          </div>

          {/* About Token */}
          <div className="flex flex-col gap-1.5">
            <label className="font-utsaha text-sm text-gray-300">
              About Token
            </label>
            <textarea
              name="about"
              value={tokenState.about}
              onChange={handleChange}
              rows={3}
              placeholder="Describe this identity token…"
              disabled={isSubmitting}
              className="w-full resize-none rounded-lg px-4 py-2 font-utsaha text-white placeholder-gray-500 transition-all focus:ring-1 focus:ring-brand-blue focus:outline-none disabled:opacity-50"
              style={{
                backgroundColor: "var(--color-modal-inner-bg)",
                border: "1px solid rgba(255,255,255,0.08)",
              }}
            />
          </div>

          {/* Valid Until (Expiry Date) */}
          <div className="flex flex-col gap-1.5">
            <label className="font-utsaha text-sm text-gray-300">
              Valid Until{" "}
              <span className="text-xs text-gray-500">
                (leave empty for no expiry)
              </span>
            </label>
            <input
              type="date"
              name="validUntil"
              value={tokenState.validUntil}
              onChange={handleChange}
              min={minDate}
              disabled={isSubmitting}
              className="w-full rounded-lg px-4 py-2 font-utsaha text-white placeholder-gray-500 transition-all focus:ring-1 focus:ring-brand-blue focus:outline-none disabled:opacity-50"
              style={{
                backgroundColor: "var(--color-modal-inner-bg)",
                border: "1px solid rgba(255,255,255,0.08)",
                colorScheme: "dark",
              }}
            />
            {errors.validUntil && (
              <span className="text-xs text-red-500">{errors.validUntil}</span>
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
            successMessage="Token minted successfully!"
          />
          <CloseNotice notice={closeNotice} />

          {!hasRootIdentity && (
            <p className="font-utsaha text-xs text-gray-400">
              Tokens are created under your identity, and this wallet
              doesn&rsquo;t have one yet.{" "}
              <Link
                href="/onboarding"
                className="text-brand-blue-link underline underline-offset-2 hover:opacity-80"
              >
                Set one up first
              </Link>{" "}
              — it takes a single transaction.
            </p>
          )}

          {/* Submit */}
          <div className="mt-2">
            <button
              type="submit"
              disabled={isSubmitting || !address}
              className="w-full rounded-lg bg-brand-green py-2.5 font-utsaha text-black transition-all hover:bg-brand-green/90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting
                ? "Minting…"
                : !address
                  ? "Connect Wallet First"
                  : !hasRootIdentity
                    ? "Set up your identity first"
                    : "Mint Identity"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
