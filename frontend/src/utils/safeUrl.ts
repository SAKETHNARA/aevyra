/**
 * Validates external URLs before rendering them in anchor `href` attributes.
 * Strictly allows `https:` and `http:` schemes to block `javascript:` or `data:` URLs
 * from untrusted API fields or tampered local storage records.
 */
export function safeExternalHttpUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}
