import { hexToString } from "viem";

/** The non-empty rows of a token's claim. Anyone can mint any text, so render as plain text only. */
export function tokenClaimRows(value: `0x${string}`, about: string) {
  return [
    { label: "Value", text: hexToString(value).trim() },
    { label: "About", text: about.trim() },
  ].filter((row) => row.text);
}
