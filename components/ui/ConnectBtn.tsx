"use client";

import React, { useState, useSyncExternalStore } from "react";
import { motion } from "framer-motion";
import { Check, Copy, ExternalLink, Globe, LogOut } from "lucide-react";
import { useBalance, useSwitchChain } from "wagmi";
import { useWalletLink } from "@stability-nexus/walletlink";
import { CONNECT_BTN_LABEL } from "@/lib/constants";
import { getEtherscanAddressUrl } from "@/lib/errors";
import { truncateAddress } from "@/lib/helpers";
import { useConnectModal } from "@/hooks/useConnectModal";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu";

const ITEM_CLASSES =
  "cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-sm text-gray-200 transition-colors hover:bg-white/10 hover:text-white focus:bg-white/10 focus:text-white";

const CHAIN_BUTTON_CLASSES =
  "flex items-center gap-1.5 rounded-xl bg-zinc-200 px-3 py-2 text-zinc-800 transition-colors duration-150 hover:bg-zinc-300 dark:bg-zinc-800 dark:text-white dark:hover:bg-zinc-700";

const emptySubscribe = () => () => {};

/**
 * Landing/claim navbar connect control. WalletLink has no chain UI, so the
 * chain selector and the wrong-network switch are built with wagmi hooks.
 */
function ConnectBtn() {
  const { address, isConnected, chain, disconnect } = useWalletLink();
  const { chains, switchChain } = useSwitchChain();
  const { openConnectModal } = useConnectModal();
  const { data: balance } = useBalance({
    address,
    query: { enabled: !!address },
  });
  const [copied, setCopied] = useState(false);
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const connected = mounted && isConnected;

  if (!connected) {
    return (
      <motion.button
        onClick={openConnectModal}
        whileHover={{ scale: 1.035 }}
        whileTap={{ scale: 0.98 }}
        className="rounded-xl bg-emerald-500 px-4 py-2 font-bold text-white shadow-md transition-shadow duration-200 hover:shadow-emerald-300/40 dark:bg-emerald-400 dark:text-black dark:hover:shadow-emerald-400/30"
      >
        {CONNECT_BTN_LABEL.connectWallet}
      </motion.button>
    );
  }

  // `chain` is undefined when the wallet sits on a chain this app did not configure.
  if (!chain) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <motion.button
            whileHover={{ scale: 1.035 }}
            whileTap={{ scale: 0.98 }}
            className="rounded-xl bg-red-500 px-4 py-2 font-bold text-white shadow-md transition-shadow duration-200 hover:shadow-red-300/40 dark:bg-red-500 dark:text-white"
          >
            {CONNECT_BTN_LABEL.wrongNetwork}
          </motion.button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-48 border border-white/10 bg-[#18191d] p-2 font-utsaha shadow-2xl"
        >
          {chains.map((candidate) => (
            <DropdownMenuItem
              key={candidate.id}
              onClick={() => switchChain({ chainId: candidate.id })}
              className={ITEM_CLASSES}
            >
              <Globe className="h-4 w-4 text-gray-400" />
              <span>{candidate.name}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  const balanceLabel = balance
    ? `${Number(balance.formatted).toLocaleString("en-US", {
        maximumFractionDigits: 4,
      })} ${balance.symbol}`
    : undefined;

  const copyAddress = () => {
    if (!address) return;
    navigator.clipboard?.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex items-center gap-2 font-bold">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <motion.button
            whileHover={{ scale: 1.035 }}
            whileTap={{ scale: 0.98 }}
            className={`${CHAIN_BUTTON_CLASSES} hidden sm:flex`}
            aria-label={`Switch network, current: ${chain.name}`}
          >
            <Globe size={18} className="shrink-0 opacity-80" />
            <span className="hidden md:inline">{chain.name}</span>
            <span className="opacity-70">▾</span>
          </motion.button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-48 border border-white/10 bg-[#18191d] p-2 font-utsaha shadow-2xl"
        >
          {chains.map((candidate) => (
            <DropdownMenuItem
              key={candidate.id}
              onClick={() => switchChain({ chainId: candidate.id })}
              className={ITEM_CLASSES}
            >
              <Globe className="h-4 w-4 text-gray-400" />
              <span>{candidate.name}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Compact chain control for phones */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <motion.button
            whileHover={{ scale: 1.035 }}
            whileTap={{ scale: 0.98 }}
            className={`${CHAIN_BUTTON_CLASSES} p-2 sm:hidden`}
            aria-label={`Switch network, current: ${chain.name}`}
          >
            <Globe size={18} className="shrink-0" />
          </motion.button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-48 border border-white/10 bg-[#18191d] p-2 font-utsaha shadow-2xl"
        >
          {chains.map((candidate) => (
            <DropdownMenuItem
              key={candidate.id}
              onClick={() => switchChain({ chainId: candidate.id })}
              className={ITEM_CLASSES}
            >
              <Globe className="h-4 w-4 text-gray-400" />
              <span>{candidate.name}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Account button */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <motion.button
            whileHover={{ scale: 1.035 }}
            whileTap={{ scale: 0.98 }}
            className="flex items-center gap-0 overflow-hidden rounded-xl bg-zinc-300 transition-colors duration-150 dark:border-zinc-700 dark:bg-zinc-800"
          >
            {balanceLabel && (
              <span className="hidden bg-zinc-200 px-3 py-2 text-zinc-800 sm:inline dark:bg-zinc-900 dark:text-zinc-400">
                {balanceLabel}
              </span>
            )}
            <span className="px-3 py-2 text-zinc-800 dark:text-white">
              {address ? truncateAddress(address) : "Connected"}
            </span>
            <span className="pr-2 text-black opacity-70 dark:text-white">
              ▾
            </span>
          </motion.button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-56 border border-white/10 bg-[#18191d] p-2 font-utsaha shadow-2xl"
        >
          <DropdownMenuItem onClick={copyAddress} className={ITEM_CLASSES}>
            {copied ? (
              <Check className="h-4 w-4 text-brand-green" />
            ) : (
              <Copy className="h-4 w-4 text-gray-400" />
            )}
            <span>{copied ? "Copied" : "Copy address"}</span>
          </DropdownMenuItem>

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
    </div>
  );
}

export default ConnectBtn;
