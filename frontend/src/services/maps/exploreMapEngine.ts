export type ExploreMapEngine = 'maplibre' | 'vector' | 'google';

const EXPLORE_MAP_ENGINES: ReadonlySet<ExploreMapEngine> = new Set([
  'maplibre',
  'vector',
  'google',
]);

export function parseExploreMapEngine(value: string | null): ExploreMapEngine | null {
  return value && EXPLORE_MAP_ENGINES.has(value as ExploreMapEngine)
    ? (value as ExploreMapEngine)
    : null;
}

export function resolveExploreMapEngine(
  requested: ExploreMapEngine | null,
  canUseGoogleMaps: boolean,
): ExploreMapEngine {
  if (requested === 'google') return canUseGoogleMaps ? 'google' : 'maplibre';
  return requested ?? 'maplibre';
}
