import {
  deduplicateLocationSuggestions,
  normalizeLocationQuery,
  rankLocationSuggestions,
  type LocationSuggestionLike,
} from './fuzzyLocationSearch';

export interface LocationSearchIndex<T extends LocationSuggestionLike = LocationSuggestionLike> {
  add: (items: T[]) => void;
  search: (query: string, limit?: number) => T[];
  size: () => number;
  clear: () => void;
}

const PREFIX_KEY_LENGTH = 3;

function extractTokens(item: LocationSuggestionLike): string[] {
  const raw = [
    item.name,
    ...(item.aliases ?? []),
    item.city ?? '',
    item.district ?? '',
    item.state ?? '',
    item.category ?? '',
  ].join(' ');
  const normalized = normalizeLocationQuery(raw);
  if (!normalized) return [];
  return Array.from(new Set(normalized.split(' ').filter((token) => token.length >= PREFIX_KEY_LENGTH)));
}

/**
 * Compact in-memory inverted prefix index for fast location lookups without
 * scanning the full dataset on every keystroke. Indexes primary names,
 * alternate names/aliases, city, district, state, and category using
 * 3-character prefix buckets, then delegates ranking and cross-state
 * disambiguation to `rankLocationSuggestions`.
 */
export function createLocationSearchIndex<T extends LocationSuggestionLike = LocationSuggestionLike>(
  initialItems: T[] = [],
): LocationSearchIndex<T> {
  const records = new Map<string, T>();
  const prefixBuckets = new Map<string, Set<string>>();

  const indexRecord = (item: T): void => {
    if (!item || !item.id || !item.name) return;
    if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng)) return;
    records.set(item.id, item);

    const tokens = extractTokens(item);
    for (const token of tokens) {
      const prefix = token.slice(0, PREFIX_KEY_LENGTH);
      let bucket = prefixBuckets.get(prefix);
      if (!bucket) {
        bucket = new Set<string>();
        prefixBuckets.set(prefix, bucket);
      }
      bucket.add(item.id);
    }
  };

  const add = (items: T[]): void => {
    for (const item of items) {
      indexRecord(item);
    }
  };

  if (initialItems.length > 0) {
    add(initialItems);
  }

  const search = (query: string, limit = 8): T[] => {
    const normalized = normalizeLocationQuery(query);
    if (normalized.length < PREFIX_KEY_LENGTH) return [];

    const queryTokens = normalized.split(' ').filter((token) => token.length >= PREFIX_KEY_LENGTH);
    const candidateIds = new Set<string>();

    // Narrow via 3-character prefix buckets first (O(bucket) instead of full scan)
    for (const token of queryTokens) {
      const bucket = prefixBuckets.get(token.slice(0, PREFIX_KEY_LENGTH));
      if (!bucket) continue;
      for (const id of bucket) {
        candidateIds.add(id);
      }
    }

    // If prefix buckets returned candidates, rank them first
    if (candidateIds.size > 0) {
      const pool: T[] = [];
      for (const id of candidateIds) {
        const record = records.get(id);
        if (record) pool.push(record);
      }
      const ranked = rankLocationSuggestions(normalized, pool, limit);
      if (ranked.length >= Math.min(3, limit)) return ranked;

      // Also include any typo matches whose first 3 characters differed (e.g. "hmp" / transposition)
      const fallback = rankLocationSuggestions(normalized, Array.from(records.values()), limit);
      return deduplicateLocationSuggestions([...ranked, ...fallback]).slice(0, limit);
    }

    // Last-resort fuzzy scan when the query's opening 3-char prefix had a typo
    return rankLocationSuggestions(normalized, Array.from(records.values()), limit);
  };

  return {
    add,
    search,
    size: () => records.size,
    clear: () => {
      records.clear();
      prefixBuckets.clear();
    },
  };
}
