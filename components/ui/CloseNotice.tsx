/** The notice `useGuardedClose` shows when a modal is closed during a transaction. */
export function CloseNotice({
  notice,
  className = "",
}: {
  notice: string | null;
  className?: string;
}) {
  if (!notice) return null;
  return (
    <p
      role="alert"
      className={`font-utsaha text-xs text-amber-400 ${className}`}
    >
      {notice}
    </p>
  );
}
