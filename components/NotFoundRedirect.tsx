"use client";

import React, { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { resolveTarget } from "@/lib/prettyUrl";

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const HARD_NAV_FALLBACK_MS = 700;

/** The path is read once per render, so there is nothing to subscribe to. */
const NO_SUBSCRIPTION = () => () => {};

/**
 * Resolves the app's "pretty" single-segment URLs.
 *
 * A static export cannot pre-render a route per username, wallet or token, so
 * `/<username>`, `/<wallet_address>` and `/<pf-|tk-|id-…>` are all served the
 * 404 page by the host and re-pointed here at the route that can render them.
 *
 * Addresses are matched leniently (`strict: false`): the EVM treats an address
 * as case-insensitive and the checksum is only a typo guard, so a link that got
 * lowercased in transit must still reach the wallet view rather than fall
 * through to a username lookup that cannot possibly match.
 */
export function NotFoundRedirect({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  // `undefined` until the client can read the URL: the 404 shell is
  // prerendered without knowing which path it will be served for, and reading
  // that through a store keeps the hydration render matching the server's.
  const target = useSyncExternalStore<string | null | undefined>(
    NO_SUBSCRIPTION,
    () =>
      resolveTarget(
        window.location.pathname,
        window.location.search,
        window.location.hash
      ),
    () => undefined
  );

  useEffect(() => {
    if (!target) return;

    router.replace(target);

    // `next dev` renders this page outside the router's own tree, where
    // `router.replace` never commits. A navigation that does land unmounts
    // this component and clears the timer, so only the one that went nowhere
    // falls back to a reload.
    const fallback = setTimeout(() => {
      window.location.replace(`${BASE_PATH}${target}`);
    }, HARD_NAV_FALLBACK_MS);

    return () => clearTimeout(fallback);
  }, [router, target]);

  if (target !== null) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-landing-bg">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-blue border-t-transparent" />
      </div>
    );
  }

  return <>{children}</>;
}
