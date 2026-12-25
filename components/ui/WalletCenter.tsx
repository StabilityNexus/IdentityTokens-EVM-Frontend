"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Wallet,
  Copy,
  Check,
  AlertCircle,
  ExternalLink,
  LogOut,
  Globe,
} from "lucide-react";
import { useSwitchChain } from "wagmi";
import { useWalletLink } from "@stability-nexus/walletlink";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { getEtherscanAddressUrl } from "@/lib/errors";
import { TOUR_TARGETS } from "@/lib/tour";
import { truncateAddress } from "@/lib/helpers";
import { useConnectModal } from "@/hooks/useConnectModal";
import { useIsMounted } from "@/hooks/useIsMounted";
import copyMessages from "@/messages/en/wallet-copy.json";

const TRIGGER_CLASSES =
  "relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white/60 transition-all duration-200 hover:bg-white/5 hover:text-white focus:outline-none sm:h-10 sm:w-10";

const ITEM_CLASSES =
  "cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-sm text-gray-200 transition-colors hover:bg-white/10 hover:text-white focus:bg-white/10 focus:text-white";

export function WalletCenter() {
  const { address, isConnected, chain, disconnect, disconnectAsync } =
    useWalletLink();
  const { chains, switchChain } = useSwitchChain();
  const { openConnectModal } = useConnectModal();
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">(
    "idle"
  );
  const [copyAnnouncement, setCopyAnnouncement] = useState("");
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const announceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useIsMounted();

  const connected = mounted && isConnected;

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }
      if (announceTimeoutRef.current) {
        clearTimeout(announceTimeoutRef.current);
      }
    };
  }, []);

  const announceCopyResult = (message: string) => {
    if (announceTimeoutRef.current) {
      clearTimeout(announceTimeoutRef.current);
    }
    setCopyAnnouncement("");
    announceTimeoutRef.current = setTimeout(() => {
      setCopyAnnouncement(message);
      announceTimeoutRef.current = null;
    }, 100);
  };

  const scheduleCopyReset = () => {
    if (copyTimeoutRef.current) {
      clearTimeout(copyTimeoutRef.current);
    }
    copyTimeoutRef.current = setTimeout(() => {
      setCopyStatus("idle");
      setCopyAnnouncement("");
      copyTimeoutRef.current = null;
    }, 2000);
  };

  const handleCopyAddress = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopyStatus("copied");
      announceCopyResult(copyMessages.announcements.copied);
    } catch {
      setCopyStatus("error");
      announceCopyResult(copyMessages.announcements.error);
    }
    scheduleCopyReset();
  };

  const copyLabel = copyMessages.labels[copyStatus];

  // Disconnect first, then open the picker once the wallet is actually cleared.
  const handleSwitchWallet = async () => {
    await disconnectAsync();
    openConnectModal();
  };

  if (!connected) {
    return (
      <button
        type="button"
        onClick={openConnectModal}
        className={TRIGGER_CLASSES}
        data-tour={TOUR_TARGETS.walletCenter}
        aria-label="Connect wallet"
        title="Connect wallet"
      >
        <Wallet size={18} className="sm:hidden" />
        <Wallet size={20} className="hidden sm:block" />
      </button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={TRIGGER_CLASSES}
          data-tour={TOUR_TARGETS.walletCenter}
          aria-label="Manage wallet"
          title="Manage wallet"
        >
          <Wallet size={18} className="sm:hidden" />
          <Wallet size={20} className="hidden sm:block" />
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-brand-green ring-2 ring-dashboard-bg sm:top-2 sm:right-2" />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        className="w-64 border border-white/10 bg-[#18191d] p-2 font-utsaha shadow-2xl backdrop-blur-md"
      >
        <div className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] text-gray-400">Connected Wallet</p>
            <p className="truncate font-mono text-xs font-semibold text-white">
              {address ? truncateAddress(address, 6, 4) : "Connected"}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyAddress}
            className="ml-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 text-gray-400 transition-colors hover:bg-white/10 hover:text-white"
            title={copyLabel}
            aria-label={copyLabel}
          >
            {copyStatus === "copied" ? (
              <Check className="h-3.5 w-3.5 text-brand-green" />
            ) : copyStatus === "error" ? (
              <AlertCircle className="h-3.5 w-3.5 text-red-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
          <span className="sr-only" role="status" aria-live="polite">
            {copyAnnouncement}
          </span>
        </div>

        <DropdownMenuSeparator className="my-1.5 bg-white/10" />

        <DropdownMenuItem onClick={handleSwitchWallet} className={ITEM_CLASSES}>
          <Wallet className="h-4 w-4 text-gray-400" />
          <span>Switch Wallet</span>
        </DropdownMenuItem>

        <DropdownMenuSeparator className="my-1.5 bg-white/10" />

        <p className="px-2.5 py-1 text-[11px] text-gray-500">Switch Network</p>
        {chains.map((candidate) => (
          <DropdownMenuItem
            key={candidate.id}
            onClick={() => switchChain({ chainId: candidate.id })}
            className={ITEM_CLASSES}
          >
            <Globe className="h-4 w-4 text-gray-400" />
            <span>{candidate.name}</span>
            {chain?.id === candidate.id && (
              <Check className="ml-auto h-4 w-4 text-brand-green" />
            )}
          </DropdownMenuItem>
        ))}

        {address && (
          <DropdownMenuItem
            onClick={() =>
              window.open(getEtherscanAddressUrl(address), "_blank")
            }
            className={ITEM_CLASSES}
          >
            <ExternalLink className="h-4 w-4 text-gray-400" />
            <span>View on Explorer</span>
          </DropdownMenuItem>
        )}

        <DropdownMenuSeparator className="my-1.5 bg-white/10" />

        <DropdownMenuItem
          onClick={() => disconnect()}
          className="cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-sm text-red-400 transition-colors hover:bg-red-500/10 hover:text-red-300 focus:bg-red-500/10 focus:text-red-300"
        >
          <LogOut className="h-4 w-4 text-red-400" />
          <span>Disconnect</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default WalletCenter;
