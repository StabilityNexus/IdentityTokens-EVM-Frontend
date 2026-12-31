export interface TokenFlag {
  label: string;
  auto: boolean;
}

/** A token's public flags as a badge, or null when it has none. */
export function tokenFlag(
  isFlagged: boolean,
  flagCount: bigint
): TokenFlag | null {
  // Auto-flagging also adds 1 to flagCount, so the count is not all people.
  if (isFlagged) return { label: "Auto-flagged", auto: true };
  if (flagCount === 0n) return null;
  return {
    label: `${flagCount} ${flagCount === 1n ? "flag" : "flags"}`,
    auto: false,
  };
}
