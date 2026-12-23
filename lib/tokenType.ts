/** Preset types in the mint form. `value` goes on-chain, `label` is shown. */
export const TOKEN_TYPE_OPTIONS = [
  { value: "education", label: "Education Credential" },
  { value: "professional", label: "Professional Skill" },
  { value: "achievement", label: "Achievement" },
  { value: "membership", label: "Membership" },
  { value: "socials", label: "Socials" },
] as const;

/** The label for a preset type; custom types come back unchanged. */
export function formatTokenType(type: string): string {
  return TOKEN_TYPE_OPTIONS.find(({ value }) => value === type)?.label ?? type;
}
