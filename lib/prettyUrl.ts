import { isAddress } from "viem";
import { normalizeUsernameInput } from "./claim";
import { parseTokenId, tokenTypeOf } from "./tokenId";
import { TOKEN_TYPE } from "./types";
import { validateUsername } from "./validation";

const KNOWN_ROUTES = [
  "/",
  "/claim",
  "/dev-fee",
  "/home",
  "/dashboard",
  "/discover",
  "/profile",
  "/wallet",
];

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

function withQuery(route: string, u: string, search: string, hash: string) {
  const params = new URLSearchParams(search);

  params.set("u", u);
  return `${route}?${params.toString()}${hash}`;
}

export function resolveTarget(
  pathname: string,
  search: string,
  hash: string
): string | null {
  const rooted =
    BASE_PATH && pathname.startsWith(BASE_PATH)
      ? pathname.slice(BASE_PATH.length)
      : pathname;

  const normalized = rooted.replace(/\/$/, "") || "/";
  if (KNOWN_ROUTES.includes(normalized)) return null;

  const segments = normalized.split("/").filter(Boolean);
  if (segments.length !== 1) return null;

  const segment = segments[0];
  if (isAddress(segment, { strict: false })) {
    return withQuery("/wallet", segment, search, hash);
  }

  // pf- ids open the profile; tk- and id- ids open Discover's search
  const tokenId = parseTokenId(segment);
  if (tokenId !== undefined) {
    return tokenTypeOf(tokenId) === TOKEN_TYPE.PROFILE
      ? withQuery("/profile", segment, search, hash)
      : `/discover?q=${segment}`;
  }

  const username = normalizeUsernameInput(segment);
  if (validateUsername(username).status === "valid") {
    return withQuery("/profile", username, search, hash);
  }

  // Checked after usernames, which may start with "0x" too. What is left is a
  // mistyped address, and the wallet page says so.
  if (/^0x/i.test(segment)) {
    return withQuery("/wallet", segment, search, hash);
  }

  return null;
}
