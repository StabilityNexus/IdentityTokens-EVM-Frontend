// Value for <input type="date"> from the user's local calendar date.
export function toLocalDateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// Unix seconds at the end (23:59:59) of a "YYYY-MM-DD" date in the user's local timezone.
export function endOfLocalDayTimestamp(value: string): bigint {
  const [y, m, d] = value.split("-").map(Number);
  const end = new Date(y, m - 1, d, 23, 59, 59);
  return BigInt(Math.floor(end.getTime() / 1000));
}
