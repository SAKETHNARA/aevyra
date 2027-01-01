import {useCallback, useEffect, useRef, useState} from 'react';
import {AlertTriangle, LocateFixed, Loader2, Maximize2, Minus, Plus, RotateCcw, Search, X} from 'lucide-react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type {MapMarker, SelectedMapPin} from '../../services/maps/mapProvider';
import type {DestinationSearchResult} from '../../../../shared/geocodingContracts';
import type {NearbyAnchor} from '../../types';
import {useTheme} from '../../store/themeStore';
import {THEME_PALETTES} from '../../themes/palettes';
import {useMotionTier} from '../../motion';

const OPEN_FREE_MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const MAX_MAP_RETRIES = 2;
maplibregl.setWorkerUrl(maplibreWorkerUrl);
const INDIA_CENTER: [number, number] = [78.9629, 22.5937];
const INDIA_ZOOM = 4.6;

function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'));
  } catch {
    return false;
  }
}

export interface MapLibreExploreViewProps {
  markers: MapMarker[];
  selectedId?: string | null;
  onSelectMarker?: (id: string) => void;
  searchValue: string;
  onSearchValueChange: (value: string) => void;
  onSearchSubmit: (value: string) => boolean | void | Promise<boolean | void>;
  searchResults?: DestinationSearchResult[];
  selectedSearchId?: string | null;
  onSelectSearchResult?: (result: DestinationSearchResult) => void;
  searchFeedback?: {
    state: 'idle' | 'loading' | 'no-results' | 'error' | 'unavailable';
    message?: string | null;
  };
  focusMarkerId?: string | null;
  nearbyAnchor?: NearbyAnchor | null;
  selectedPin?: SelectedMapPin | null;
  userGpsLocation?: {lat: number; lng: number; accuracyMeters?: number} | null;
  onMapClick?: (lat: number, lng: number) => void;
  nearbyCount?: number;
  nearbyRadiusKm?: number;
  nearbyLabel?: string;
  autoDiscover?: boolean;
  onToggleAutoDiscover?: () => void;
  showInternalSearchBar?: boolean;
  onFallbackToVector: () => void;
  heightClass?: string;
}

type MapVisualMode = 'map' | 'satellite' | 'terrain';

type MapState = 'loading' | 'ready' | 'unsupported' | 'error';

function markerButton(marker: MapMarker, selected: boolean, onSelect: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = [
    'aevyra-maplibre-marker',
    'min-w-[28px]',
    'min-h-[28px]',
    'rounded-full',
    'border-2',
    'border-white',
    marker.kind === 'nearby' ? 'bg-[var(--accent-text)]' : 'bg-[var(--primary)]',
    'shadow-[0_5px_18px_rgba(13,33,29,0.42)]',
    'transition-transform',
    'duration-200',
    'focus-visible:outline-none',
    'focus-visible:ring-2',
    'focus-visible:ring-[var(--accent-text)]',
    'cursor-pointer',
  ].join(' ');
  button.setAttribute('aria-label', `Select ${marker.label}`);
  button.setAttribute('aria-pressed', String(selected));
  button.title = marker.subtitle ? `${marker.label} · ${marker.subtitle}` : marker.label;
  if (marker.stepNumber !== undefined) {
    button.textContent = String(marker.stepNumber);
    button.classList.add('text-[11px]', 'font-bold', 'text-slate-950', 'flex', 'items-center', 'justify-center', 'font-mono-tabular');
  }
  button.style.transform = selected ? 'scale(1.18)' : 'scale(1)';
  button.addEventListener('click', onSelect);
  return button;
}

function createCurrentLocationElement(
  dotColor: string,
  haloColor: string,
  borderColor: string,
): HTMLDivElement {
  const container = document.createElement('div');
  container.className = 'relative flex h-9 w-9 items-center justify-center rounded-full pointer-events-none';
  container.setAttribute('aria-label', 'Your current location');
  container.setAttribute('data-testid', 'maplibre-current-location-indicator');
  container.setAttribute('role', 'img');

  const halo = document.createElement('span');
  halo.className = 'absolute inset-0 rounded-full';
  halo.dataset.role = 'gps-halo';
  halo.style.backgroundColor = haloColor;
  halo.style.opacity = '0.24';

  const dot = document.createElement('span');
  dot.className = 'relative h-3.5 w-3.5 rounded-full border-2 shadow-sm';
  dot.dataset.role = 'gps-dot';
  dot.style.backgroundColor = dotColor;
  dot.style.borderColor = borderColor;

  container.appendChild(halo);
  container.appendChild(dot);
  return container;
}

function updateCurrentLocationElement(
  element: HTMLElement,
  dotColor: string,
  haloColor: string,
  borderColor: string,
): void {
  const halo = element.querySelector('[data-role="gps-halo"]') as HTMLElement | null;
  const dot = element.querySelector('[data-role="gps-dot"]') as HTMLElement | null;
  if (halo) halo.style.backgroundColor = haloColor;
  if (dot) {
    dot.style.backgroundColor = dotColor;
    dot.style.borderColor = borderColor;
  }
}

function createActiveAnchorElement(): HTMLDivElement {
  const container = document.createElement('div');
  container.className = 'relative flex h-14 w-14 items-center justify-center rounded-full pointer-events-none';
  container.setAttribute('aria-label', 'Selected map area');
  container.setAttribute('data-testid', 'maplibre-active-anchor-marker');
  container.setAttribute('role', 'img');

  const halo = document.createElement('span');
  halo.className = 'absolute inset-0 rounded-full border-2 border-amber-400/70 bg-amber-400/18';

  const innerRing = document.createElement('span');
  innerRing.className = 'relative h-4 w-4 rounded-full bg-amber-500 border-2 border-white shadow-md';

  container.appendChild(halo);
  container.appendChild(innerRing);
  return container;
}

function createSelectedPinElement(label: string): HTMLDivElement {
  const container = document.createElement('div');
  container.className = 'relative flex h-10 w-10 items-center justify-center rounded-full pointer-events-none';
  container.setAttribute('aria-label', label);
  container.setAttribute('data-testid', 'maplibre-selected-pin-marker');
  container.setAttribute('role', 'img');

  const ring = document.createElement('span');
  ring.className = 'absolute inset-0 rounded-full border-2 border-amber-300/90 bg-amber-400/20';

  const pin = document.createElement('span');
  pin.className = 'relative h-4 w-4 rounded-full bg-rose-500 border-2 border-white shadow-[0_4px_14px_rgba(0,0,0,0.45)]';

  container.appendChild(ring);
  container.appendChild(pin);
  return container;
}

export function MapLibreExploreView({
  markers,
  selectedId,
  onSelectMarker,
  searchValue,
  onSearchValueChange,
  onSearchSubmit,
  searchResults,
  selectedSearchId,
  onSelectSearchResult,
  searchFeedback,
  focusMarkerId,
  nearbyAnchor,
  selectedPin = null,
  userGpsLocation,
  onMapClick,
  nearbyCount,
  nearbyRadiusKm = 25,
  nearbyLabel,
  autoDiscover = true,
  onToggleAutoDiscover,
  showInternalSearchBar = true,
  onFallbackToVector,
  heightClass = 'h-[340px] sm:h-[380px] lg:h-[390px]',
}: MapLibreExploreViewProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRefs = useRef<Map<string, maplibregl.Marker>>(new Map());
  const gpsMarkerRef = useRef<maplibregl.Marker | null>(null);
  const activeAnchorMarkerRef = useRef<maplibregl.Marker | null>(null);
  const selectedPinMarkerRef = useRef<maplibregl.Marker | null>(null);
  const lastSelectedPinCameraKeyRef = useRef<string | null>(null);
  const lastAnchorCameraKeyRef = useRef<string | null>(null);
  const lastGpsCameraKeyRef = useRef<string | null>(null);
  const onSelectMarkerRef = useRef(onSelectMarker);
  const onFallbackRef = useRef(onFallbackToVector);
  const onMapClickRef = useRef(onMapClick);
  const hasLoadedRef = useRef(false);
  const lastSearchCameraKeyRef = useRef<string | null>(null);
  const lastFocusCameraKeyRef = useRef<string | null>(null);
  const {prefs, resolvedDark} = useTheme();
  const {isReduced} = useMotionTier();
  const [mapState, setMapState] = useState<MapState>('loading');
  const [visualMode, setVisualMode] = useState<MapVisualMode>('map');
  const [retryNonce, setRetryNonce] = useState(0);
  const [retryCount, setRetryCount] = useState(0);
  const [mapMessage, setMapMessage] = useState<string | null>(null);
  const [searchState, setSearchState] = useState<'idle' | 'loading' | 'no-results' | 'error'>('idle');
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  const [localGpsCoords, setLocalGpsCoords] = useState<{lat: number; lng: number; accuracyMeters?: number} | null>(null);

  const paletteDef = THEME_PALETTES[prefs.palette] ?? THEME_PALETTES.sandstone;
  const paletteVars = resolvedDark ? paletteDef.dark : paletteDef.light;
  const currentLocationDot = resolvedDark ? paletteVars['--primary-light'] : paletteVars['--primary'];
  const currentLocationHalo = resolvedDark ? paletteVars['--primary-light'] : paletteVars['--primary'];
  const currentLocationBorder = paletteVars['--text-on-gold'];
  const activeGpsCoords =
    userGpsLocation ??
    (nearbyAnchor?.source === 'gps'
      ? {lat: nearbyAnchor.lat, lng: nearbyAnchor.lng}
      : localGpsCoords);

  useEffect(() => {
    onSelectMarkerRef.current = onSelectMarker;
  }, [onSelectMarker]);

  useEffect(() => {
    onFallbackRef.current = onFallbackToVector;
  }, [onFallbackToVector]);

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    if (!isWebGLAvailable()) {
      setMapState('unsupported');
      setMapMessage('This browser does not support the interactive map.');
      return;
    }

    let map: maplibregl.Map;
    let initializationTimeout: number | undefined;
    let resizeObserver: ResizeObserver | undefined;
    let resizeRaf: number | undefined;
    const markReady = () => {
      if (hasLoadedRef.current || mapRef.current !== map) return;
      hasLoadedRef.current = true;
      if (initializationTimeout !== undefined) {
        window.clearTimeout(initializationTimeout);
        initializationTimeout = undefined;
      }
      setMapState('ready');
      setMapMessage(null);
      resizeRaf = window.requestAnimationFrame(() => {
        if (mapRef.current === map) map.resize();
      });
    };

    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: OPEN_FREE_MAP_STYLE,
        center: INDIA_CENTER,
        zoom: INDIA_ZOOM,
        maxBounds: [
          [67.5, 5.5],
          [98.5, 38.5],
        ],
        attributionControl: false,
      });
      mapRef.current = map;
      map.addControl(new maplibregl.NavigationControl({showCompass: false}), 'top-right');
      map.addControl(new maplibregl.FullscreenControl(), 'top-right');
      map.addControl(
        new maplibregl.AttributionControl({
          compact: false,
          customAttribution: '© OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors',
        }),
        'bottom-right',
      );

      map.on('style.load', markReady);
      map.on('load', markReady);

      map.on('click', (event) => {
        if (!onMapClickRef.current) return;
        const originalTarget = event.originalEvent?.target as HTMLElement | null;
        if (originalTarget?.closest('.aevyra-maplibre-marker, .maplibregl-ctrl')) return;
        const {lat, lng} = event.lngLat;
        if (lat < 6.0 || lat > 37.5 || lng < 67.8 || lng > 97.8) return;
        onMapClickRef.current(lat, lng);
      });

      if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
        resizeObserver = new ResizeObserver(() => {
          if (mapRef.current === map) map.resize();
        });
        resizeObserver.observe(containerRef.current);
      }

      initializationTimeout = window.setTimeout(() => {
        if (!hasLoadedRef.current && mapRef.current === map) {
          setMapState('error');
          setMapMessage('The interactive map did not finish loading.');
        }
      }, 18000);

      map.on('error', (event: maplibregl.ErrorEvent) => {
        const detail = event.error instanceof Error ? event.error.message : '';
        if (detail) {
          console.warn('[maplibre] map error:', detail);
        }
        if (!hasLoadedRef.current) {
          setMapMessage(
            detail
              ? `Map resources are loading… (${detail.slice(0, 120)})`
              : 'Map resources are still loading…',
          );
          return;
        }
        setMapMessage('Some map tiles could not be loaded. The map will continue with available tiles.');
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : '';
      console.warn('[maplibre] initialization failed:', detail);
      setMapState('error');
      setMapMessage(detail ? `The interactive map could not be initialized: ${detail}` : 'The interactive map could not be initialized.');
      mapRef.current = null;
    }

    return () => {
      markerRefs.current.forEach((marker) => marker.remove());
      markerRefs.current.clear();
      gpsMarkerRef.current?.remove();
      gpsMarkerRef.current = null;
      activeAnchorMarkerRef.current?.remove();
      activeAnchorMarkerRef.current = null;
      selectedPinMarkerRef.current?.remove();
      selectedPinMarkerRef.current = null;
      resizeObserver?.disconnect();
      if (resizeRaf !== undefined) window.cancelAnimationFrame(resizeRaf);
      if (initializationTimeout !== undefined) window.clearTimeout(initializationTimeout);
      map?.remove();
      mapRef.current = null;
      hasLoadedRef.current = false;
    };
  }, [retryNonce]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapState !== 'ready') return;

    const nextMarkerIds = new Set(markers.map((marker) => marker.id));
    markerRefs.current.forEach((marker, markerId) => {
      if (!nextMarkerIds.has(markerId)) {
        marker.remove();
        markerRefs.current.delete(markerId);
      }
    });

    for (const marker of markers) {
      const existingMarker = markerRefs.current.get(marker.id);
      if (existingMarker) {
        const element = existingMarker.getElement();
        element.classList.toggle('bg-[var(--accent-text)]', marker.kind === 'nearby');
        element.classList.toggle('bg-[var(--primary)]', marker.kind !== 'nearby');
        element.setAttribute('aria-label', `Select ${marker.label}`);
        element.setAttribute(
          'aria-pressed',
          String(marker.id === selectedId || Boolean(marker.isSelected)),
        );
        element.title = marker.subtitle ? `${marker.label} · ${marker.subtitle}` : marker.label;
        if (marker.stepNumber !== undefined) {
          element.textContent = String(marker.stepNumber);
        }
        element.style.transform =
          marker.id === selectedId || Boolean(marker.isSelected) ? 'scale(1.18)' : 'scale(1)';
        existingMarker.setLngLat([marker.lng, marker.lat]);
        continue;
      }

      const element = markerButton(marker, marker.id === selectedId || Boolean(marker.isSelected), () => {
        onSelectMarkerRef.current?.(marker.id);
        map.easeTo({
          center: [marker.lng, marker.lat],
          zoom: Math.max(map.getZoom(), 8),
          duration: isReduced ? 0 : 450,
        });
      });
      markerRefs.current.set(
        marker.id,
        new maplibregl.Marker({element, anchor: 'bottom'})
          .setLngLat([marker.lng, marker.lat])
          .addTo(map),
      );
    }
  }, [isReduced, mapState, markers, selectedId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapState !== 'ready') return;
    if (!activeGpsCoords) {
      gpsMarkerRef.current?.remove();
      gpsMarkerRef.current = null;
      return;
    }

    if (gpsMarkerRef.current) {
      gpsMarkerRef.current.setLngLat([activeGpsCoords.lng, activeGpsCoords.lat]);
      updateCurrentLocationElement(
        gpsMarkerRef.current.getElement(),
        currentLocationDot,
        currentLocationHalo,
        currentLocationBorder,
      );
      return;
    }

    const element = createCurrentLocationElement(
      currentLocationDot,
      currentLocationHalo,
      currentLocationBorder,
    );
    gpsMarkerRef.current = new maplibregl.Marker({element, anchor: 'center'})
      .setLngLat([activeGpsCoords.lng, activeGpsCoords.lat])
      .addTo(map);
  }, [activeGpsCoords, currentLocationBorder, currentLocationDot, currentLocationHalo, mapState]);

  // Render optional GPS accuracy circle as a GeoJSON polygon layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapState !== 'ready') return;
    const sourceId = 'aevyra-gps-accuracy-source';
    const fillLayerId = 'aevyra-gps-accuracy-fill';
    const lineLayerId = 'aevyra-gps-accuracy-line';

    const removeAccuracy = () => {
      if (map.getLayer(lineLayerId)) map.removeLayer(lineLayerId);
      if (map.getLayer(fillLayerId)) map.removeLayer(fillLayerId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    };

    const accuracyMeters = activeGpsCoords?.accuracyMeters;
    if (!activeGpsCoords || typeof accuracyMeters !== 'number' || !Number.isFinite(accuracyMeters) || accuracyMeters <= 0) {
      removeAccuracy();
      return;
    }

    const radiusKm = Math.min(25, Math.max(0.02, accuracyMeters / 1000));
    const points = 48;
    const latRad = (activeGpsCoords.lat * Math.PI) / 180;
    const ring: Array<[number, number]> = [];
    for (let i = 0; i <= points; i += 1) {
      const angle = (i / points) * Math.PI * 2;
      const dx = (radiusKm * Math.cos(angle)) / (111.32 * Math.max(0.1, Math.cos(latRad)));
      const dy = (radiusKm * Math.sin(angle)) / 111.32;
      ring.push([activeGpsCoords.lng + dx, activeGpsCoords.lat + dy]);
    }
    const geojson = {
      type: 'Feature' as const,
      properties: {},
      geometry: {type: 'Polygon' as const, coordinates: [ring]},
    };

    const existing = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
    if (existing && typeof existing.setData === 'function') {
      existing.setData(geojson);
    } else {
      map.addSource(sourceId, {type: 'geojson', data: geojson});
      map.addLayer({
        id: fillLayerId,
        type: 'fill',
        source: sourceId,
        paint: {'fill-color': currentLocationHalo, 'fill-opacity': 0.14},
      });
      map.addLayer({
        id: lineLayerId,
        type: 'line',
        source: sourceId,
        paint: {'line-color': currentLocationDot, 'line-opacity': 0.6, 'line-width': 1.5},
      });
    }
  }, [activeGpsCoords, currentLocationDot, currentLocationHalo, mapState]);

  // Move MapLibre camera to the user's GPS position when GPS anchor becomes active
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapState !== 'ready') return;
    if (!nearbyAnchor || nearbyAnchor.source !== 'gps') return;
    const key = `${nearbyAnchor.lat.toFixed(4)}:${nearbyAnchor.lng.toFixed(4)}`;
    if (lastGpsCameraKeyRef.current === key) return;
    lastGpsCameraKeyRef.current = key;
    map.flyTo({
      center: [nearbyAnchor.lng, nearbyAnchor.lat],
      zoom: Math.max(map.getZoom(), 12),
      duration: isReduced ? 0 : 700,
    });
  }, [isReduced, mapState, nearbyAnchor]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapState !== 'ready') return;
    if (!nearbyAnchor || (nearbyAnchor.source !== 'searched' && nearbyAnchor.source !== 'map_area')) {
      activeAnchorMarkerRef.current?.remove();
      activeAnchorMarkerRef.current = null;
      return;
    }

    if (activeAnchorMarkerRef.current) {
      activeAnchorMarkerRef.current.setLngLat([nearbyAnchor.lng, nearbyAnchor.lat]);
    } else {
      activeAnchorMarkerRef.current = new maplibregl.Marker({
        element: createActiveAnchorElement(),
        anchor: 'center',
      })
        .setLngLat([nearbyAnchor.lng, nearbyAnchor.lat])
        .addTo(map);
    }

    const cameraKey = `${nearbyAnchor.id}:${nearbyAnchor.lat.toFixed(4)}:${nearbyAnchor.lng.toFixed(4)}`;
    if (lastAnchorCameraKeyRef.current !== cameraKey) {
      lastAnchorCameraKeyRef.current = cameraKey;
      map.flyTo({
        center: [nearbyAnchor.lng, nearbyAnchor.lat],
        zoom: Math.max(map.getZoom(), 11),
        duration: isReduced ? 0 : 650,
      });
    }
  }, [isReduced, mapState, nearbyAnchor]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapState !== 'ready') return;
    if (!selectedPin || !Number.isFinite(selectedPin.lat) || !Number.isFinite(selectedPin.lng)) {
      selectedPinMarkerRef.current?.remove();
      selectedPinMarkerRef.current = null;
      lastSelectedPinCameraKeyRef.current = null;
      return;
    }

    const label = selectedPin.name
      ? `Selected location: ${selectedPin.name}`
      : `Selected coordinates: ${selectedPin.lat.toFixed(5)}, ${selectedPin.lng.toFixed(5)}`;

    if (selectedPinMarkerRef.current) {
      selectedPinMarkerRef.current.setLngLat([selectedPin.lng, selectedPin.lat]);
      selectedPinMarkerRef.current.getElement().setAttribute('aria-label', label);
    } else {
      selectedPinMarkerRef.current = new maplibregl.Marker({
        element: createSelectedPinElement(label),
        anchor: 'center',
      })
        .setLngLat([selectedPin.lng, selectedPin.lat])
        .addTo(map);
    }

    if (selectedPin.source === 'search') {
      const cameraKey = `${selectedPin.id}:${selectedPin.lat.toFixed(5)}:${selectedPin.lng.toFixed(5)}`;
      if (lastSelectedPinCameraKeyRef.current !== cameraKey) {
        lastSelectedPinCameraKeyRef.current = cameraKey;
        map.flyTo({
          center: [selectedPin.lng, selectedPin.lat],
          zoom: Math.max(map.getZoom(), 13),
          duration: isReduced ? 0 : 600,
        });
      }
    }
  }, [isReduced, mapState, selectedPin]);

  // Visible discovery radius circle around active searched / clicked / GPS anchor
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapState !== 'ready') return;
    const sourceId = 'aevyra-discovery-radius-source';
    const fillLayerId = 'aevyra-discovery-radius-fill';
    const lineLayerId = 'aevyra-discovery-radius-line';

    const removeRadius = () => {
      if (map.getLayer(lineLayerId)) map.removeLayer(lineLayerId);
      if (map.getLayer(fillLayerId)) map.removeLayer(fillLayerId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    };

    if (!nearbyAnchor || !Number.isFinite(nearbyAnchor.lat) || !Number.isFinite(nearbyAnchor.lng) || !Number.isFinite(nearbyRadiusKm) || nearbyRadiusKm <= 0) {
      removeRadius();
      return;
    }

    const points = 64;
    const latRad = (nearbyAnchor.lat * Math.PI) / 180;
    const ring: Array<[number, number]> = [];
    for (let i = 0; i <= points; i += 1) {
      const angle = (i / points) * Math.PI * 2;
      const dx = (nearbyRadiusKm * Math.cos(angle)) / (111.32 * Math.max(0.1, Math.cos(latRad)));
      const dy = (nearbyRadiusKm * Math.sin(angle)) / 111.32;
      ring.push([nearbyAnchor.lng + dx, nearbyAnchor.lat + dy]);
    }
    const geojson = {
      type: 'Feature' as const,
      properties: {},
      geometry: {type: 'Polygon' as const, coordinates: [ring]},
    };

    const existing = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
    if (existing && typeof existing.setData === 'function') {
      existing.setData(geojson);
    } else {
      map.addSource(sourceId, {type: 'geojson', data: geojson});
      map.addLayer({
        id: fillLayerId,
        type: 'fill',
        source: sourceId,
        paint: {'fill-color': '#f59e0b', 'fill-opacity': 0.08},
      });
      map.addLayer({
        id: lineLayerId,
        type: 'line',
        source: sourceId,
        paint: {'line-color': '#f59e0b', 'line-opacity': 0.65, 'line-width': 2, 'line-dasharray': [2, 2]},
      });
    }
  }, [mapState, nearbyAnchor, nearbyRadiusKm]);

  useEffect(() => {
    const map = mapRef.current;
    const selected = searchResults?.find((result) => result.id === selectedSearchId);
    if (!map || mapState !== 'ready' || !selected) return;
    const cameraKey = `${selected.id}:${selected.lat.toFixed(5)}:${selected.lng.toFixed(5)}`;
    if (lastSearchCameraKeyRef.current === cameraKey) return;
    lastSearchCameraKeyRef.current = cameraKey;
    const box = selected.boundingBox;
    if (box) {
      map.fitBounds(
        [[box.west, box.south], [box.east, box.north]],
        {padding: 72, maxZoom: 12, duration: isReduced ? 0 : 550},
      );
      return;
    }
    const category = selected.category.toLowerCase();
    const zoom = /city|district|state|town|village/.test(category) ? 9 : 12;
    map.easeTo({center: [selected.lng, selected.lat], zoom, duration: isReduced ? 0 : 550});
  }, [isReduced, mapState, searchResults, selectedSearchId]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markers.find((item) => item.id === focusMarkerId);
    if (!map || mapState !== 'ready' || !marker) return;
    const cameraKey = `${marker.id}:${marker.lat.toFixed(5)}:${marker.lng.toFixed(5)}`;
    if (lastFocusCameraKeyRef.current === cameraKey) return;
    lastFocusCameraKeyRef.current = cameraKey;
    map.easeTo({center: [marker.lng, marker.lat], zoom: Math.max(map.getZoom(), 10), duration: isReduced ? 0 : 450});
  }, [focusMarkerId, isReduced, mapState, markers]);

  const resetMap = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      center: INDIA_CENTER,
      zoom: INDIA_ZOOM,
      bearing: 0,
      pitch: 0,
      duration: isReduced ? 0 : 500,
    });
    setLocationMessage(null);
  }, [isReduced]);

  const requestLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationMessage('Location services are not supported in this browser.');
      return;
    }
    setLocationMessage('Requesting your location…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const map = mapRef.current;
        if (!map) return;
        setLocalGpsCoords({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracyMeters:
            typeof position.coords.accuracy === 'number' && Number.isFinite(position.coords.accuracy) && position.coords.accuracy > 0
              ? Math.round(position.coords.accuracy)
              : undefined,
        });
        map.flyTo({
          center: [position.coords.longitude, position.coords.latitude],
          zoom: 11,
          duration: isReduced ? 0 : 700,
        });
        setLocationMessage('Map centered on your current location.');
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setLocationMessage('Location permission was declined. You can continue searching curated destinations.');
        } else if (error.code === error.TIMEOUT) {
          setLocationMessage('Location lookup timed out. Please try again.');
        } else {
          setLocationMessage('Unable to detect your current location right now.');
        }
      },
      {enableHighAccuracy: false, timeout: 10000, maximumAge: 60000},
    );
  }, [isReduced]);

  const submitSearch = useCallback(async () => {
    const value = searchValue.trim();
    if (!value) {
      setSearchState('idle');
      return;
    }
    setSearchState('loading');
    try {
      const result = await onSearchSubmit(value);
      setSearchState(result === false ? 'no-results' : 'idle');
    } catch {
      setSearchState('error');
    }
  }, [onSearchSubmit, searchValue]);

  const effectiveSearchState = searchFeedback?.state ?? searchState;
  const searchStatusMessage =
    searchFeedback?.message ??
    (effectiveSearchState === 'no-results'
      ? 'No Indian destinations matched that search.'
      : effectiveSearchState === 'error'
        ? 'Search could not be completed. Try again.'
        : effectiveSearchState === 'unavailable'
          ? 'Destination search is temporarily unavailable. Curated places remain available.'
          : null);

  const retryMap = () => {
    if (retryCount >= MAX_MAP_RETRIES) return;
    setRetryCount((count) => count + 1);
    setMapState('loading');
    setMapMessage(null);
    setRetryNonce((nonce) => nonce + 1);
  };

  const mapFilterClass =
    visualMode === 'satellite'
      ? 'contrast-125 saturate-150 brightness-90'
      : visualMode === 'terrain'
        ? 'sepia-[0.18] contrast-110 saturate-115'
        : '';

  const effectiveNearbyCount = nearbyCount ?? markers.length;

  const handleToggleFullscreen = useCallback(() => {
    const el = wrapperRef.current;
    if (!el || typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void el.requestFullscreen?.();
    }
  }, []);

  const handleZoomIn = useCallback(() => {
    mapRef.current?.zoomIn({duration: isReduced ? 0 : 250});
  }, [isReduced]);

  const handleZoomOut = useCallback(() => {
    mapRef.current?.zoomOut({duration: isReduced ? 0 : 250});
  }, [isReduced]);

  return (
    <div
      ref={wrapperRef}
      className={`relative w-full ${heightClass} rounded-[var(--radius-glass)] overflow-hidden border border-[var(--glass-border-strong)] aevyra-card-glow bg-[var(--bg-surface)]`}
      aria-label="Interactive India map"
    >
      <div
        ref={containerRef}
        className={`absolute inset-0 transition-all duration-300 ${mapFilterClass}`}
        style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}
      />

      {/* Top-Left Dynamic Nearby Badge */}
      <div
        data-testid="maplibre-nearby-badge"
        className="absolute top-3 left-3 z-10 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 px-3.5 py-2 text-white shadow-lg max-w-[min(65%,20rem)]"
      >
        <p className="text-xs font-semibold leading-tight truncate">
          {nearbyLabel || `Nearby · ${nearbyAnchor?.name || 'Selected Map Area'}`}
        </p>
        <p className="text-[11px] font-mono-tabular text-white/75 mt-0.5">
          {effectiveNearbyCount} {effectiveNearbyCount === 1 ? 'attraction' : 'attractions'} within {nearbyRadiusKm} km
        </p>
        <p className="text-[10px] text-amber-200/85 mt-0.5">
          Select anywhere in India to discover nearby attractions.
        </p>
      </div>

      {/* Top-Right Pill Controls: Map, Satellite, Terrain, Auto ON, Fullscreen */}
      <div
        role="group"
        aria-label="Map layer and display controls"
        className="absolute top-3 right-3 z-10 flex flex-wrap items-center justify-end gap-1.5"
      >
        <div className="inline-flex items-center rounded-full bg-slate-950/75 backdrop-blur-md border border-white/15 p-1 shadow-lg">
          {(['map', 'satellite', 'terrain'] as const).map((mode) => {
            const active = visualMode === mode;
            const label = mode === 'map' ? 'Map' : mode === 'satellite' ? 'Satellite' : 'Terrain';
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                onClick={() => setVisualMode(mode)}
                className={`min-h-[34px] px-3 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                  active ? 'bg-amber-500 text-slate-950' : 'text-white/85 hover:text-white'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-pressed={autoDiscover}
          onClick={onToggleAutoDiscover}
          className={`min-h-[40px] px-3.5 rounded-full text-[11px] font-semibold backdrop-blur-md border shadow-lg cursor-pointer transition-colors ${
            autoDiscover
              ? 'bg-emerald-500/85 border-emerald-300/60 text-slate-950'
              : 'bg-slate-950/75 border-white/15 text-white/85'
          }`}
        >
          {autoDiscover ? 'Auto ON' : 'Auto OFF'}
        </button>

        <button
          type="button"
          onClick={handleToggleFullscreen}
          aria-label="Toggle fullscreen map"
          title="Fullscreen"
          className="min-w-[40px] min-h-[40px] rounded-full bg-slate-950/75 backdrop-blur-md border border-white/15 text-white flex items-center justify-center hover:text-amber-300 cursor-pointer shadow-lg"
        >
          <Maximize2 className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {showInternalSearchBar && (
        <div className="absolute top-16 left-3 right-14 z-10 max-w-2xl">
          <form
            role="search"
            aria-label="Search Indian destinations"
            onSubmit={(event) => {
              event.preventDefault();
              void submitSearch();
            }}
            className="flex items-center gap-2 rounded-2xl aevyra-glass-strong border border-[var(--glass-border-strong)] p-1.5 shadow-lg"
          >
            <div className="relative min-w-0 flex-1">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--accent-text)] pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchValue}
                onChange={(event) => {
                  onSearchValueChange(event.target.value);
                  if (!event.target.value.trim()) setSearchState('idle');
                }}
                placeholder="Search cities, places, attractions..."
                aria-label="Search cities, places, attractions"
                className="w-full min-h-[44px] pl-10 pr-10 rounded-xl bg-[var(--glass-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--border-focus)]"
              />
              {searchValue && (
                <button
                  type="button"
                  onClick={() => {
                    onSearchValueChange('');
                    setSearchState('idle');
                  }}
                  aria-label="Clear map search"
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={effectiveSearchState === 'loading'}
              className="min-h-[44px] px-4 rounded-xl aevyra-gold-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              {effectiveSearchState === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Search className="w-4 h-4" aria-hidden="true" />}
              <span className="hidden sm:inline">Search</span>
            </button>
          </form>
          {searchStatusMessage && (
            <p role="status" className="mt-2 rounded-xl aevyra-glass-strong px-3 py-2 text-xs text-[var(--text-secondary)] shadow-lg">
              {searchStatusMessage}
            </p>
          )}
          {searchResults && searchResults.length > 0 && (
            <div
              role="listbox"
              aria-label="Indian destination search results"
              className="mt-2 max-h-64 overflow-y-auto rounded-2xl aevyra-glass-strong border border-[var(--glass-border-strong)] p-1.5 shadow-xl"
            >
              {searchResults.map((result) => (
                <button
                  key={result.id}
                  type="button"
                  role="option"
                  aria-selected={result.id === selectedSearchId}
                  onClick={() => onSelectSearchResult?.(result)}
                  className={`w-full min-h-[58px] rounded-xl px-3 py-2 text-left hover:bg-[var(--glass-light)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${result.id === selectedSearchId ? 'bg-[var(--glass-light)]' : ''}`}
                >
                  <span className="block text-sm font-semibold text-[var(--text-primary)] truncate">{result.name}</span>
                  <span className="block text-[11px] text-[var(--text-secondary)] truncate">
                    {[result.city, result.district, result.state, result.country].filter(Boolean).join(' · ') || result.formattedAddress}
                  </span>
                  <span className="block text-[10px] text-[var(--accent-text)]">{result.category} · {result.attribution}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bottom-Right Overlay: +, -, Recenter GPS, Reset */}
      <div className="absolute bottom-10 right-3 z-10 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={handleZoomIn}
          aria-label="Zoom in"
          title="Zoom in"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-white flex items-center justify-center hover:text-amber-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] shadow-lg"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          aria-label="Zoom out"
          title="Zoom out"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-white flex items-center justify-center hover:text-amber-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] shadow-lg"
        >
          <Minus className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={requestLocation}
          aria-label="Recenter GPS"
          title="Recenter GPS"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-white flex items-center justify-center hover:text-amber-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] shadow-lg"
        >
          <LocateFixed className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={resetMap}
          aria-label="Reset map view"
          title="Reset map view"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-white flex items-center justify-center hover:text-amber-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] shadow-lg"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {(locationMessage || mapMessage) && (
        <div role="status" className="absolute bottom-3 left-3 z-10 max-w-[min(76%,28rem)] rounded-xl aevyra-glass-strong px-3 py-2 text-xs text-[var(--text-secondary)] shadow-lg">
          {locationMessage || mapMessage}
        </div>
      )}

      {mapState !== 'ready' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[var(--bg-surface)]/88 p-4 text-center">
          <div className="max-w-sm space-y-3">
            {mapState === 'loading' ? (
              <Loader2 className="mx-auto w-7 h-7 animate-spin text-[var(--accent-text)]" aria-hidden="true" />
            ) : (
              <AlertTriangle className="mx-auto w-7 h-7 text-[var(--accent-text)]" aria-hidden="true" />
            )}
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {mapState === 'loading' ? 'Loading interactive map…' : 'Interactive map unavailable'}
            </p>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {mapState === 'loading'
                ? 'Preparing the India map and curated destination markers.'
                : mapMessage || 'Your curated Vector Map is still available.'}
            </p>
            {mapState !== 'loading' && (
              <button
                type="button"
                onClick={retryCount < MAX_MAP_RETRIES ? retryMap : onFallbackToVector}
                className="min-h-[44px] px-4 rounded-full aevyra-gold-btn text-xs font-semibold"
              >
              {retryCount < MAX_MAP_RETRIES ? 'Retry interactive map' : 'Use Vector Map'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
