/** Calendar day in IST (Asia/Kolkata, UTC+5:30, no DST) for a UTC instant. */
export function istDay(d: Date): { yyyy: number; mm: number; dd: number } {
  const ist = new Date(d.getTime() + 330 * 60 * 1000);
  return { yyyy: ist.getUTCFullYear(), mm: ist.getUTCMonth() + 1, dd: ist.getUTCDate() };
}

export function minutesBetween(a: Date | null, b: Date | null): number | null {
  if (!a || !b) return null;
  return Math.round((b.getTime() - a.getTime()) / 60000);
}
