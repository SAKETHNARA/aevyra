export type LocationMatchTier = 'exact' | 'prefix' | 'substring' | 'fuzzy';

export interface LocationMatchScore {
  tier: LocationMatchTier;
  score: number;
  matchedAlias?: string;
}

export interface LocationSuggestionLike {
  id: string;
  name: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  city?: string;
  district?: string;
  state?: string;
  country?: string;
  category?: string;
  aliases?: string[];
  attribution?: string;
}

const TIER_BASE_SCORE: Record<LocationMatchTier, number> = {
  exact: 1000,
  prefix: 800,
  substring: 600,
  fuzzy: 300,
};

const ENTITY_TYPE_TOKENS = new Set([
  'fort',
  'gad',
  'qila',
  'temple',
  'mandir',
  'lake',
  'beach',
  'waterfall',
  'falls',
  'dam',
  'palace',
  'mahal',
  'cave',
  'caves',
  'hill',
  'peak',
  'park',
  'sanctuary',
  'station',
  'terminus',
  'museum',
  'mosque',
  'masjid',
  'church',
  'ghat',
  'road',
  'street',
  'bazaar',
  'market',
]);

export function normalizeLocationQuery(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function damerauLevenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (a === b) return 0;

  const dp: number[][] = Array.from({length: m + 1}, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

function maxAllowedEditDistance(queryLength: number): number {
  if (queryLength >= 6) return 2;
  if (queryLength >= 4) return 1;
  return 0;
}

const TIER_ORDER: Record<LocationMatchTier, number> = {
  exact: 0,
  prefix: 1,
  substring: 2,
  fuzzy: 3,
};

function scoreSingleLabel(query: string, label: string): LocationMatchScore | null {
  const name = normalizeLocationQuery(label);
  if (!name) return null;

  if (name === query) {
    return {tier: 'exact', score: TIER_BASE_SCORE.exact};
  }

  if (name.startsWith(query)) {
    const lengthBonus = Math.max(0, 80 - Math.min(80, name.length - query.length));
    return {tier: 'prefix', score: TIER_BASE_SCORE.prefix + lengthBonus};
  }

  const nameWords = name.split(' ').filter(Boolean);
  if (nameWords.some((word) => word.startsWith(query))) {
    return {tier: 'prefix', score: TIER_BASE_SCORE.prefix + 40};
  }

  if (name.includes(query)) {
    return {tier: 'substring', score: TIER_BASE_SCORE.substring + 60};
  }

  const maxDist = maxAllowedEditDistance(query.length);
  if (maxDist === 0) return null;

  let bestDistance = Infinity;
  const fullDist = damerauLevenshteinDistance(query, name);
  if (fullDist <= maxDist) {
    bestDistance = Math.min(bestDistance, fullDist);
  }

  for (const word of nameWords) {
    if (Math.abs(word.length - query.length) <= maxDist) {
      const dist = damerauLevenshteinDistance(query, word);
      if (dist <= maxDist) {
        bestDistance = Math.min(bestDistance, dist);
      }
    }
    if (word.length > query.length) {
      const prefixSlice = word.slice(0, query.length);
      const sliceDist = damerauLevenshteinDistance(query, prefixSlice);
      if (sliceDist <= maxDist) {
        bestDistance = Math.min(bestDistance, sliceDist + 0.25);
      }
    }
  }

  if (Number.isFinite(bestDistance)) {
    return {
      tier: 'fuzzy',
      score: Math.round(TIER_BASE_SCORE.fuzzy + (maxDist + 1 - bestDistance) * 50),
    };
  }

  return null;
}

export function scoreLocationMatch(
  rawQuery: string,
  rawName: string,
  rawContext = '',
  aliases: string[] = [],
  category = '',
): LocationMatchScore | null {
  const query = normalizeLocationQuery(rawQuery);
  if (query.length < 3) return null;

  const primary = scoreSingleLabel(query, rawName);
  let best: LocationMatchScore | null = primary;

  for (const alias of aliases) {
    const aliasMatch = scoreSingleLabel(query, alias);
    if (!aliasMatch) continue;
    const isBetter =
      !best ||
      TIER_ORDER[aliasMatch.tier] < TIER_ORDER[best.tier] ||
      (TIER_ORDER[aliasMatch.tier] === TIER_ORDER[best.tier] && aliasMatch.score > best.score);
    if (isBetter) {
      best = {
        tier: aliasMatch.tier,
        score: aliasMatch.score - 5, // slight preference for primary name over alias on exact ties
        matchedAlias: alias,
      };
    }
  }

  const context = normalizeLocationQuery(rawContext);
  const queryTokens = query.split(' ').filter((t) => t.length >= 2);
  const entityBlob = normalizeLocationQuery([rawName, ...aliases, category].join(' '));
  const fullBlob = normalizeLocationQuery([rawName, ...aliases, category, rawContext].join(' '));

  // If no direct label/alias match yet, allow substring match on context or multi-token match
  if (!best) {
    if (context && context.includes(query)) {
      best = {tier: 'substring', score: TIER_BASE_SCORE.substring + 20};
    } else if (queryTokens.length >= 2) {
      const nameWords = normalizeLocationQuery(rawName).split(' ').filter(Boolean);
      const matchedTokens = queryTokens.filter((token) =>
        fullBlob.split(' ').some((word) => word.startsWith(token) || (token.length >= 4 && damerauLevenshteinDistance(token, word) <= 1)),
      );
      const matchesPrimaryNameToken = queryTokens.some(
        (token) =>
          !ENTITY_TYPE_TOKENS.has(token) &&
          token.length >= 4 &&
          nameWords.some((word) => word === token || word.startsWith(token)),
      );
      if (matchedTokens.length >= 2 || matchedTokens.length === queryTokens.length) {
        best = {
          tier: matchedTokens.length === queryTokens.length ? 'prefix' : 'fuzzy',
          score: TIER_BASE_SCORE.substring + matchedTokens.length * 40,
        };
      } else if (matchesPrimaryNameToken) {
        // Keep similarly named places in other states as lower-ranked separate suggestions
        best = {
          tier: 'fuzzy',
          score: TIER_BASE_SCORE.fuzzy + 60,
        };
      }
    }
  }

  if (!best) return null;

  // Entity-type & geographic accuracy adjustments
  let adjustedScore = best.score;
  const fullWords = fullBlob.split(' ').filter(Boolean);
  const entityWords = entityBlob.split(' ').filter(Boolean);

  for (const token of queryTokens) {
    if (ENTITY_TYPE_TOKENS.has(token)) {
      const matchesType = entityWords.some(
        (word) => word === token || word.startsWith(token),
      );
      adjustedScore += matchesType ? 180 : -220;
    } else if (context && context.split(' ').includes(token)) {
      // Geographic qualifier match (district, city, or state)
      adjustedScore += 150;
    } else if (queryTokens.length >= 2) {
      const matchesAny = fullWords.some(
        (word) => word.startsWith(token) || (token.length >= 4 && damerauLevenshteinDistance(token, word) <= 1),
      );
      if (matchesAny) adjustedScore += 45;
    }
  }

  return {
    tier: best.tier,
    score: adjustedScore,
    matchedAlias: best.matchedAlias,
  };
}

function approxDistanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const dLat = (bLat - aLat) * 111.32;
  const avgLatRad = ((aLat + bLat) / 2) * (Math.PI / 180);
  const dLng = (bLng - aLng) * 111.32 * Math.max(0.1, Math.cos(avgLatRad));
  return Math.hypot(dLat, dLng);
}

export function deduplicateLocationSuggestions<T extends LocationSuggestionLike>(
  items: T[],
): T[] {
  const seenIds = new Set<string>();
  const kept: T[] = [];

  for (const item of items) {
    if (!item || !item.id || seenIds.has(item.id)) continue;
    const normName = normalizeLocationQuery(item.name);
    const normState = normalizeLocationQuery(item.state || '');
    const isDuplicate = kept.some((existing) => {
      if (normalizeLocationQuery(existing.name) !== normName) return false;
      const existingState = normalizeLocationQuery(existing.state || '');
      // Never merge places in different Indian states
      if (normState && existingState && normState !== existingState) return false;
      return approxDistanceKm(existing.lat, existing.lng, item.lat, item.lng) <= 0.5;
    });
    if (isDuplicate) continue;
    seenIds.add(item.id);
    kept.push(item);
  }

  return kept;
}

export function rankLocationSuggestions<T extends LocationSuggestionLike>(
  query: string,
  candidates: T[],
  limit = 8,
): T[] {
  const normalized = normalizeLocationQuery(query);
  if (normalized.length < 3) return [];

  const unique = deduplicateLocationSuggestions(candidates);
  const scored: Array<{item: T; match: LocationMatchScore}> = [];

  for (const item of unique) {
    const context = [item.city, item.district, item.state, item.country, item.formattedAddress]
      .filter(Boolean)
      .join(' ');
    const match = scoreLocationMatch(normalized, item.name, context, item.aliases, item.category);
    if (match) {
      scored.push({item, match});
    }
  }

  scored.sort((a, b) => {
    // Score takes precedence when entity-type / geographic disambiguation adjusts priorities
    if (Math.abs(b.match.score - a.match.score) >= 120) {
      return b.match.score - a.match.score;
    }
    const tierDiff = TIER_ORDER[a.match.tier] - TIER_ORDER[b.match.tier];
    if (tierDiff !== 0) return tierDiff;
    if (b.match.score !== a.match.score) return b.match.score - a.match.score;
    return a.item.name.length - b.item.name.length;
  });

  return scored.slice(0, limit).map((entry) => entry.item);
}
