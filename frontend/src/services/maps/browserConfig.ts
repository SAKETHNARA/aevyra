const configuredId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim();
const configuredKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';
const localMapsDisabled = import.meta.env.VITE_ENABLE_LIVE_MAPS === 'false';
const localGoogleMapsEnabled = import.meta.env.DEV && Boolean(configuredKey) && !localMapsDisabled;

// Google Maps is opt-in for local development only. Production stays on the zero-cost vector map.
export const browserMapKey = localGoogleMapsEnabled ? configuredKey : '';
export const isGoogleMapsAvailable = Boolean(browserMapKey);
export const browserMapId = configuredId || (import.meta.env.DEV ? 'DEMO_MAP_ID' : undefined);
