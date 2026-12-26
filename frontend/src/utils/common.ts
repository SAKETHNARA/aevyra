/**
 * Shared pure formatting & sanitization helpers deduplicated across Aevyra modules.
 */

export function toLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysIso(baseDate: Date, offsetDays: number): string {
  return toLocalIsoDate(
    new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + offsetDays),
  );
}

export function sanitizeHttpUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}
