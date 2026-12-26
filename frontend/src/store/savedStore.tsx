import {useWorkspaceScope} from './workspaceScope';
import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from 'react';
import type {PlaceIncorrectIssueCategory, PlaceIncorrectReport} from '../types';
import {readStorage, writeStorage} from './storage';

const SAVED_STORAGE_KEY = 'aevyra_saved_destinations_v1';
const REPORTS_STORAGE_KEY = 'aevyra_place_reports_v1';
const START_LOC_STORAGE_KEY = 'aevyra_start_location_v1';

export interface SavedPlaceSnapshot {
  id: string;
  name: string;
  location: string;
  category?: string;
  lat?: number;
  lng?: number;
  googleMapsUrl?: string;
}

interface SavedContextValue {
  savedIds: string[];
  visitedIds: string[];
  savedPlaceSnapshots: Record<string, SavedPlaceSnapshot>;
  preferredStartLocation: string;
  setPreferredStartLocation: (loc: string) => void;
  placeReports: PlaceIncorrectReport[];
  submitPlaceReport: (input: {
    placeId: string;
    placeName: string;
    category: PlaceIncorrectIssueCategory;
    details: string;
  }) => PlaceIncorrectReport;
  toggleSaved: (id: string, snapshot?: SavedPlaceSnapshot) => void;
  toggleVisited: (id: string, snapshot?: SavedPlaceSnapshot) => void;
  isSaved: (id: string) => boolean;
  isVisited: (id: string) => boolean;
}

const SavedContext = createContext<SavedContextValue | null>(null);

function sanitizeSnapshots(
  raw: Record<string, unknown> | undefined,
): Record<string, SavedPlaceSnapshot> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, SavedPlaceSnapshot> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!val || typeof val !== 'object') continue;
    const obj = val as Record<string, unknown>;
    if (typeof obj.id !== 'string' || typeof obj.name !== 'string') continue;
    result[key] = {
      id: obj.id,
      name: obj.name,
      location: typeof obj.location === 'string' ? obj.location : 'India',
      category: typeof obj.category === 'string' ? obj.category : undefined,
      lat: typeof obj.lat === 'number' && Number.isFinite(obj.lat) ? obj.lat : undefined,
      lng: typeof obj.lng === 'number' && Number.isFinite(obj.lng) ? obj.lng : undefined,
      googleMapsUrl:
        typeof obj.googleMapsUrl === 'string' ? obj.googleMapsUrl : undefined,
    };
  }
  return result;
}

function readStoredSavedData(prefix: string): {
  saved: string[];
  visited: string[];
  snapshots: Record<string, SavedPlaceSnapshot>;
} {
  if (typeof window === 'undefined') {
    return {saved: ['manali', 'ladakh'], visited: ['hyderabad', 'jaipur'], snapshots: {}};
  }
  try {
    const raw = readStorage(prefix + SAVED_STORAGE_KEY);
    if (!raw) {
      return {saved: ['manali', 'ladakh', 'munnar'], visited: ['hyderabad', 'jaipur'], snapshots: {}};
    }
    const parsed = JSON.parse(raw) as {
      saved?: string[];
      visited?: string[];
      snapshots?: Record<string, unknown>;
    };
    return {
      saved: Array.isArray(parsed.saved) ? parsed.saved : ['manali', 'ladakh'],
      visited: Array.isArray(parsed.visited) ? parsed.visited : ['hyderabad', 'jaipur'],
      snapshots: sanitizeSnapshots(parsed.snapshots),
    };
  } catch {
    return {saved: ['manali', 'ladakh'], visited: ['hyderabad', 'jaipur'], snapshots: {}};
  }
}

export function SavedProvider({children}: {children: React.ReactNode}) {
  const prefix = useWorkspaceScope();
  const initial = useMemo(() => readStoredSavedData(prefix), []);
  const [savedIds, setSavedIds] = useState<string[]>(initial.saved);
  const [visitedIds, setVisitedIds] = useState<string[]>(initial.visited);
  const [savedPlaceSnapshots, setSavedPlaceSnapshots] = useState<
    Record<string, SavedPlaceSnapshot>
  >(initial.snapshots);
  const [preferredStartLocation, setPreferredStartLocationState] = useState<string>(() => {
    if (typeof window === 'undefined') return 'Hyderabad';
    try {
      const stored = readStorage(prefix + START_LOC_STORAGE_KEY);
      return stored && stored.trim() ? stored.trim() : 'Hyderabad';
    } catch {
      return 'Hyderabad';
    }
  });
  const [placeReports, setPlaceReports] = useState<PlaceIncorrectReport[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = readStorage(prefix + REPORTS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? (parsed as PlaceIncorrectReport[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      writeStorage(
        prefix + SAVED_STORAGE_KEY,
        JSON.stringify({
          saved: savedIds,
          visited: visitedIds,
          snapshots: savedPlaceSnapshots,
        }),
      );
    } catch {
      // ignore
    }
  }, [savedIds, visitedIds, savedPlaceSnapshots]);

  useEffect(() => {
    try {
      writeStorage(prefix + START_LOC_STORAGE_KEY, preferredStartLocation);
    } catch {
      // ignore
    }
  }, [preferredStartLocation]);

  useEffect(() => {
    try {
      writeStorage(prefix + REPORTS_STORAGE_KEY, JSON.stringify(placeReports.slice(0, 50)));
    } catch {
      // ignore
    }
  }, [placeReports]);

  const setPreferredStartLocation = useCallback((loc: string) => {
    const trimmed = loc.trim();
    if (trimmed) {
      setPreferredStartLocationState(trimmed.slice(0, 80));
    }
  }, []);

  const submitPlaceReport = useCallback(
    (input: {
      placeId: string;
      placeName: string;
      category: PlaceIncorrectIssueCategory;
      details: string;
    }): PlaceIncorrectReport => {
      const report: PlaceIncorrectReport = {
        id: `rep_${Date.now()}`,
        placeId: input.placeId,
        placeName: input.placeName,
        category: input.category,
        details: input.details.trim().slice(0, 400),
        createdAt: new Date().toISOString(),
      };
      setPlaceReports((prev) => [report, ...prev].slice(0, 50));
      return report;
    },
    [],
  );

  const toggleSaved = useCallback((id: string, snapshot?: SavedPlaceSnapshot) => {
    setSavedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
    if (snapshot) {
      setSavedPlaceSnapshots((prev) => ({
        ...prev,
        [id]: {
          id: snapshot.id,
          name: snapshot.name,
          location: snapshot.location,
          category: snapshot.category,
          lat: snapshot.lat,
          lng: snapshot.lng,
          googleMapsUrl: snapshot.googleMapsUrl,
        },
      }));
    }
  }, []);

  const toggleVisited = useCallback((id: string, snapshot?: SavedPlaceSnapshot) => {
    setVisitedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
    if (snapshot) {
      setSavedPlaceSnapshots((prev) => ({
        ...prev,
        [id]: {
          id: snapshot.id,
          name: snapshot.name,
          location: snapshot.location,
          category: snapshot.category,
          lat: snapshot.lat,
          lng: snapshot.lng,
          googleMapsUrl: snapshot.googleMapsUrl,
        },
      }));
    }
  }, []);

  const value = useMemo<SavedContextValue>(
    () => ({
      savedIds,
      visitedIds,
      savedPlaceSnapshots,
      preferredStartLocation,
      setPreferredStartLocation,
      placeReports,
      submitPlaceReport,
      toggleSaved,
      toggleVisited,
      isSaved: (id) => savedIds.includes(id),
      isVisited: (id) => visitedIds.includes(id),
    }),
    [
      savedIds,
      visitedIds,
      savedPlaceSnapshots,
      preferredStartLocation,
      setPreferredStartLocation,
      placeReports,
      submitPlaceReport,
      toggleSaved,
      toggleVisited,
    ],
  );

  return <SavedContext.Provider value={value}>{children}</SavedContext.Provider>;
}

export function useSavedDestinations(): SavedContextValue {
  const ctx = useContext(SavedContext);
  if (!ctx) throw new Error('useSavedDestinations must be used within SavedProvider');
  return ctx;
}
