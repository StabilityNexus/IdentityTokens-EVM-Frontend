/** The Socials preset, also used to count and label Socials tokens. */
export const SOCIALS_TYPE = { value: "socials", label: "Socials" } as const;

/** Preset types in the mint form. `value` goes on-chain, `label` is shown. */
export const CREDENTIAL_TYPE_OPTIONS = [
  { value: "education", label: "Education Credential" },
  { value: "professional", label: "Professional Skill" },
  { value: "achievement", label: "Achievement" },
  { value: "membership", label: "Membership" },
  SOCIALS_TYPE,
] as const;

/** The label for a preset type; custom types come back unchanged. */
export function formatCredentialType(type: string): string {
  return (
    CREDENTIAL_TYPE_OPTIONS.find(({ value }) => value === type)?.label ?? type
  );
}
