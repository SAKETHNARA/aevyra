import {listCloudTrips} from '../services/supabase/cloudRepository';
import {useWorkspaceScope} from './workspaceScope';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {SAMPLE_DESTINATIONS} from '../data/destinations';
import {SAMPLE_TRIPS} from '../data/sampleAppData';
import {SAMPLE_ITINERARY_DAYS} from '../data/sampleItinerary';
import {readStorage, writeStorage} from './storage';
import {
  activityMatchesPlace,
  diffDaysInclusive,
  addDaysToIso,
  computeDepartureTime,
  parseTimeToMinutes,
} from '../services/itinerary/schedulingAssistant';
import {toLocalIsoDate} from '../utils/common';
import {useAuth} from './authStore';
import {getAuthGeneration, isCurrentAccountRequest} from './authRequestIdentity';
import type {
  ActivityKind,
  ActivityPriority,
  GuestSyncMetadata,
  ItineraryActivity,
  ItineraryDay,
  ItineraryPlaceCandidate,
  PlanningMode,
  TransportMode,
  TripEntrySource,
  TripItinerary,
  TripMemberRecord,
  TripStatus,
} from '../types';

const LEGACY_ITINERARY_STOPS_KEY = 'aevyra_itinerary_stops_v1';
const WORKSPACE_STORAGE_KEY = 'aevyra_trips_workspace_v2';
const GUEST_IDENTITY_STORAGE_KEY = 'aevyra_guest_identity_v1';

export interface ItineraryAddedStop {
  id: string;
  name: string;
  location: string;
  lat: number;
  lng: number;
  category: string;
  notes: string;
  googleMapsUrl?: string;
  addedAt: number;
}

export interface AddToItineraryInput {
  candidate: ItineraryPlaceCandidate;
  targetMode: 'draft' | 'existing' | 'new';
  existingTripId?: string;
  newTripTitle?: string;
  newTripStartLocation?: string;
  newTripStartDate?: string;
  newTripEndDate?: string;
  dayNumber: number;
  createNewDay?: boolean;
  newDayTitle?: string;
  arrivalTime: string;
  durationMinutes: number;
  notes: string;
  mandatory: boolean;
  estimatedExpenseInr?: number;
  duplicateResolution?: 'add_new' | 'move_existing' | 'confirm_repeat';
  moveActivityId?: string;
}

export interface ItineraryToastState {
  id: string;
  actionType: 'added' | 'moved' | 'created_trip';
  placeName: string;
  tripId: string;
  tripTitle: string;
  dayNumber: number;
  undoSnapshot: {
    trips: TripItinerary[];
    activeTripId: string;
  };
}

interface WorkspaceSnapshot {
  trips: TripItinerary[];
  activeTripId: string;
}

interface StoredWorkspacePayload {
  storageAccountId?: string;
  schemaVersion: number;
  activeTripId: string;
  guestMeta: GuestSyncMetadata;
  trips: TripItinerary[];
  lastSavedRevisionByTrip?: Record<string, number>;
}

export type ActivityUpdatePatch = Partial<
  Pick<
    ItineraryActivity,
    | 'title'
    | 'location'
    | 'arrivalTime'
    | 'departureTime'
    | 'durationMinutes'
    | 'estimatedExpenseInr'
    | 'category'
    | 'notes'
    | 'mandatory'
    | 'priority'
    | 'completed'
    | 'locked'
    | 'fixedTime'
    | 'transportMode'
    | 'activityKind'
    | 'travelFromPrevKm'
    | 'travelFromPrevMinutes'
    | 'travelDataSource'
    | 'coordinates'
    | 'placeId'
    | 'googleMapsUrl'
    | 'openingHours'
    | 'openNow'
  >
>;

interface ItineraryContextValue {
  trips: TripItinerary[];
  activeTripId: string;
  activeTrip: TripItinerary | undefined;
  guestMeta: GuestSyncMetadata;
  claimGuestWorkspace: (accountId: string) => void;
  modalCandidate: ItineraryPlaceCandidate | null;
  toastState: ItineraryToastState | null;
  canUndo: boolean;
  canRedo: boolean;
  hasUnsavedChanges: boolean;
  lastSavedAt: string | null;
  undo: () => void;
  redo: () => void;
  saveTripChanges: (tripId?: string) => 'local' | 'syncing' | 'failed';
  openAddToItineraryModal: (candidate: ItineraryPlaceCandidate) => void;
  closeAddToItineraryModal: () => void;
  dismissToast: () => void;
  undoLastItineraryAction: () => void;
  setActiveTripId: (tripId: string) => void;
  executeAddToItinerary: (input: AddToItineraryInput) => {
    tripId: string;
    dayNumber: number;
    activityId: string;
  };
  createBlankTrip: (opts?: {
    title?: string;
    startingLocation?: string;
    destinations?: string[];
    startDate?: string;
    endDate?: string;
    travellers?: number;
    budgetInr?: number;
    transportMode?: TransportMode;
    planningMode?: PlanningMode;
    preferences?: Pick<TripItinerary, 'dailyStartTime' | 'dailyEndTime' | 'foodPreference' | 'interests' | 'preserveStopOrder' | 'maxStopsPerDay'>;
    isCurrentDraft?: boolean;
  }) => TripItinerary;
  createTripFromDraft: (
    draft: Omit<TripItinerary, 'id' | 'createdAt' | 'updatedAt' | 'revision'>,
  ) => TripItinerary;
  hydrateCloudTrip: (trip: TripItinerary) => void;
  deleteLocalTrip: (tripId: string) => boolean;
  duplicateTrip: (tripId: string) => TripItinerary | null;
  archiveTrip: (tripId: string) => void;
  updateTripMeta: (
    tripId: string,
    patch: Partial<
      Pick<
        TripItinerary,
        | 'title'
        | 'startingLocation'
        | 'destinations'
        | 'startDate'
        | 'endDate'
        | 'status'
        | 'travellers'
        | 'budgetInr'
        | 'transportMode'
        | 'planningMode' | 'preserveStopOrder' | 'maxStopsPerDay'
        | 'dailyStartTime'
        | 'dailyEndTime'
        | 'interests'
        | 'foodPreference'
        | 'members'
      >
    >,
  ) => void;
  addDayToTrip: (tripId: string, title?: string, destinationName?: string) => ItineraryDay | null;
  removeDayFromTrip: (tripId: string, dayNumber: number) => void;
  updateDayMeta: (
    tripId: string,
    dayNumber: number,
    patch: Partial<Pick<ItineraryDay, 'title' | 'destinationName' | 'locked'>>,
  ) => void;
  toggleDayLock: (tripId: string, dayNumber: number) => void;
  reorderDaysInTrip: (tripId: string, fromIndex: number, toIndex: number) => void;
  addManualActivityToDay: (
    tripId: string,
    dayNumber: number,
    activity: Omit<ItineraryActivity, 'id'>,
  ) => ItineraryActivity | null;
  insertActivityAt: (
    tripId: string,
    dayNumber: number,
    activity: Omit<ItineraryActivity, 'id'>,
    insertIndex?: number,
  ) => ItineraryActivity | null;
  removeActivityFromDay: (tripId: string, dayNumber: number, activityId: string) => void;
  duplicateActivity: (tripId: string, dayNumber: number, activityId: string) => ItineraryActivity | null;
  replaceActivity: (
    tripId: string,
    dayNumber: number,
    activityId: string,
    replacement: Omit<ItineraryActivity, 'id'>,
  ) => void;
  updateActivityInDay: (
    tripId: string,
    dayNumber: number,
    activityId: string,
    patch: ActivityUpdatePatch,
  ) => void;
  reorderActivitiesInDay: (
    tripId: string,
    dayNumber: number,
    fromIndex: number,
    toIndex: number,
  ) => void;
  moveActivityBetweenDays: (
    tripId: string,
    fromDayNumber: number,
    activityId: string,
    toDayNumber: number,
    targetIndex?: number,
  ) => void;
  applyOptimizedDay: (
    tripId: string,
    dayNumber: number,
    nextActivities: ItineraryActivity[],
  ) => void;
  applyOptimizedTrip: (tripId: string, nextDays: ItineraryDay[]) => void;
  // Legacy-compatible selectors & actions
  addedStops: ItineraryAddedStop[];
  addStopToItinerary: (stop: Omit<ItineraryAddedStop, 'addedAt'>) => void;
  removeStopFromItinerary: (id: string) => void;
  clearAddedStops: () => void;
  isStopInItinerary: (id: string, name?: string) => boolean;
}

const ItineraryContext = createContext<ItineraryContextValue | null>(null);

function makeStableId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function getDefaultFutureDates(offsetStart = 7, offsetEnd = 10): {startDate: string; endDate: string} {
  const now = new Date();
  return {
    startDate: toLocalIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetStart)),
    endDate: toLocalIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetEnd)),
  };
}

function buildRouteLabel(startingLocation: string, destinations: string[], days: ItineraryDay[]): string {
  const parts: string[] = [];
  if (startingLocation.trim()) parts.push(startingLocation.trim());
  const seen = new Set(parts.map((p) => p.toLowerCase()));
  for (const d of destinations) {
    const t = d.trim();
    if (t && !seen.has(t.toLowerCase())) {
      parts.push(t);
      seen.add(t.toLowerCase());
    }
  }
  for (const day of days) {
    const dn = day.destinationName.trim();
    if (dn && !seen.has(dn.toLowerCase()) && parts.length < 4) {
      parts.push(dn);
      seen.add(dn.toLowerCase());
    }
  }
  return parts.length > 0 ? parts.join(' → ') : 'Custom India Route';
}

function sortActivitiesByTime(activities: ItineraryActivity[]): ItineraryActivity[] {
  return [...activities].sort((a, b) => {
    const aMin = parseTimeToMinutes(a.arrivalTime) ?? 9999;
    const bMin = parseTimeToMinutes(b.arrivalTime) ?? 9999;
    return aMin - bMin;
  });
}

function clearLegTravelMetrics(act: ItineraryActivity): ItineraryActivity {
  if (
    act.travelFromPrevKm === undefined &&
    act.travelFromPrevMinutes === undefined &&
    act.travelDataSource === undefined
  ) {
    return act;
  }
  return {
    ...act,
    travelFromPrevKm: undefined,
    travelFromPrevMinutes: undefined,
    travelDataSource: undefined,
  };
}

function clearTravelAtIndices(
  activities: ItineraryActivity[],
  indices: number[],
): ItineraryActivity[] {
  const indexSet = new Set(indices.filter((i) => i >= 0 && i < activities.length));
  if (indexSet.size === 0) return activities;
  return activities.map((act, idx) => (indexSet.has(idx) ? clearLegTravelMetrics(act) : act));
}

function isExternalSyncedSource(source?: TripEntrySource): boolean {
  return Boolean(source && source !== 'itinerary');
}

function getOrCreateGuestIdentity(prefix: string): GuestSyncMetadata {
  const nowIso = new Date().toISOString();
  if (typeof window === 'undefined') {
    return {
      guestId: 'guest_ssr_default',
      ownerAccountId: null,
      mergeStatus: 'local_only',
      schemaVersion: 2,
      lastModifiedAt: nowIso,
    };
  }
  try {
    const raw = readStorage(prefix + GUEST_IDENTITY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GuestSyncMetadata>;
      if (typeof parsed.guestId === 'string' && parsed.guestId.trim()) {
        return {
          guestId: parsed.guestId,
          ownerAccountId: typeof parsed.ownerAccountId === 'string' ? parsed.ownerAccountId : null,
          mergeStatus:
            parsed.mergeStatus === 'ready_for_merge' ? 'ready_for_merge' : 'local_only',
          schemaVersion: 2,
          lastModifiedAt:
            typeof parsed.lastModifiedAt === 'string' ? parsed.lastModifiedAt : nowIso,
        };
      }
    }
  } catch {
    // regenerate below
  }

  const created: GuestSyncMetadata = {
    guestId: makeStableId('guest'),
    ownerAccountId: null,
    mergeStatus: 'local_only',
    schemaVersion: 2,
    lastModifiedAt: nowIso,
  };
  try {
    writeStorage(prefix + GUEST_IDENTITY_STORAGE_KEY, JSON.stringify(created));
  } catch {
    // ignore storage errors
  }
  return created;
}

function buildSeededSampleDaysForTrip(tripId: string, startDate: string): ItineraryDay[] {
  if (tripId === 'trip-ladakh-circuit') {
    return [
      {
        id: `day_${tripId}_1`,
        dayNumber: 1,
        title: 'Leh Acclimatization & Shanti Stupa Walk',
        destinationName: 'Ladakh',
        dateIso: startDate,
        activities: [
          {
            id: `act_${tripId}_101`,
            placeId: 'dest:ladakh',
            title: 'Shanti Stupa Sunset Ridge',
            location: 'Leh, Ladakh',
            arrivalTime: '16:30',
            departureTime: '18:30',
            durationMinutes: 120,
            estimatedExpenseInr: 300,
            category: 'High-Altitude',
            notes: 'Gentle Day 1 elevation adjustment overlooking Leh valley.',
            coordinates: {lat: 34.1704, lng: 77.5754},
          },
        ],
      },
      {
        id: `day_${tripId}_2`,
        dayNumber: 2,
        title: 'Pangong Tso Shore Excursion',
        destinationName: 'Pangong Tso',
        dateIso: addDaysToIso(startDate, 1),
        activities: [
          {
            id: `act_${tripId}_201`,
            title: 'Pangong Tso Eastern Lakeshore',
            location: 'Spangmik, Ladakh',
            arrivalTime: '11:00',
            departureTime: '15:00',
            durationMinutes: 240,
            estimatedExpenseInr: 2200,
            category: 'Scenic Lake',
            notes: 'Inner Line Permit required along Chang La corridor.',
            coordinates: {lat: 33.7595, lng: 78.6674},
          },
        ],
      },
    ];
  }

  if (tripId === 'trip-jaipur-heritage') {
    return [
      {
        id: `day_${tripId}_1`,
        dayNumber: 1,
        title: 'Amber Fort & Old City Courtyards',
        destinationName: 'Jaipur',
        dateIso: startDate,
        activities: [
          {
            id: `act_${tripId}_101`,
            placeId: 'dest:jaipur',
            title: 'Amber Fort & Maota Lake Ascent',
            location: 'Amer, Jaipur',
            arrivalTime: '08:30',
            departureTime: '11:30',
            durationMinutes: 180,
            estimatedExpenseInr: 550,
            category: 'Heritage',
            notes: 'Early morning rampart walk before midday sandstone heat.',
            coordinates: {lat: 26.9855, lng: 75.8513},
          },
          {
            id: `act_${tripId}_102`,
            title: 'Nahargarh Sunset Bastion',
            location: 'Aravalli Ridge, Jaipur',
            arrivalTime: '17:00',
            departureTime: '19:00',
            durationMinutes: 120,
            estimatedExpenseInr: 350,
            category: 'Scenic Viewpoint',
            notes: 'Panoramic view over Pink City lights.',
            coordinates: {lat: 26.9373, lng: 75.8155},
          },
        ],
      },
    ];
  }

  if (tripId === 'trip-munnar-mist') {
    return [
      {
        id: `day_${tripId}_1`,
        dayNumber: 1,
        title: 'Eravikulam Shola Trails & Tea Ridge',
        destinationName: 'Munnar',
        dateIso: startDate,
        activities: [
          {
            id: `act_${tripId}_101`,
            placeId: 'dest:munnar',
            title: 'Eravikulam National Park & Rajamala',
            location: 'Munnar, Kerala',
            arrivalTime: '08:30',
            departureTime: '11:30',
            durationMinutes: 180,
            estimatedExpenseInr: 500,
            category: 'Tea & Hills',
            notes: 'Misty shola grasslands habitat of Nilgiri Tahr.',
            coordinates: {lat: 10.1973, lng: 77.049},
          },
        ],
      },
    ];
  }

  return SAMPLE_ITINERARY_DAYS.map((day, idx) => ({
    ...day,
    id: `day_${tripId}_${day.dayNumber}`,
    dateIso: addDaysToIso(startDate, idx),
    activities: day.activities.map((act) => ({
      ...act,
      id: `${tripId}_${act.id}`,
    })),
  }));
}

function buildSeededTrips(guestMeta: GuestSyncMetadata): TripItinerary[] {
  const {startDate, endDate} = getDefaultFutureDates(7, 10);
  const nowIso = new Date().toISOString();
  const ownerMember: TripMemberRecord = {
    id: guestMeta.guestId || 'mem_guest_owner',
    name: 'Guest Explorer',
    role: 'organizer',
  };

  const draftTrip: TripItinerary = {
    id: 'trip-current-draft',
    title: 'My India Trip Draft',
    startingLocation: 'Hyderabad',
    destinations: ['Manali', 'Ladakh'],
    routeLabel: 'Hyderabad → Manali → Ladakh',
    startDate,
    endDate,
    status: 'active',
    travellers: 2,
    budgetInr: 40000,
    planningMode: 'auto',
    dailyStartTime: '08:00',
    dailyEndTime: '20:30',
    interests: ['Mountains & Passes', 'Local Culinary'],
    foodPreference: 'Local Regional & Vegetarian',
    isCurrentDraft: true,
    isSampleDemo: false,
    imageUrl: SAMPLE_DESTINATIONS[0]?.imageUrl,
    members: [ownerMember],
    days: SAMPLE_ITINERARY_DAYS.map((day, idx) => ({
      ...day,
      id: `day-draft-${day.dayNumber}`,
      dateIso: addDaysToIso(startDate, idx),
      activities: day.activities.map((a) => ({...a})),
    })),
    createdAt: nowIso,
    updatedAt: nowIso,
    revision: 1,
  };

  const sampleTrips: TripItinerary[] = SAMPLE_TRIPS.map((s, idx) => {
    const sampleDates = getDefaultFutureDates(14 + idx * 7, 18 + idx * 7);
    const destMatches = SAMPLE_DESTINATIONS.filter((d) =>
      `${s.title} ${s.routeLabel}`.toLowerCase().includes(d.name.toLowerCase()),
    ).map((d) => d.name);

    return {
      id: s.id,
      title: s.title,
      startingLocation: s.routeLabel.split('→')[0]?.trim() || 'Delhi',
      destinations: destMatches.length > 0 ? destMatches : ['India'],
      routeLabel: s.routeLabel,
      startDate: sampleDates.startDate,
      endDate: sampleDates.endDate,
      status: s.status,
      travellers: s.travellers,
      budgetInr: s.budgetInr,
      planningMode: 'auto',
      dailyStartTime: '08:00',
      dailyEndTime: '20:00',
      interests: ['Heritage & Architecture', 'Mountains & Passes'],
      foodPreference: 'Local Regional & Vegetarian',
      isCurrentDraft: false,
      isSampleDemo: true,
      imageUrl: s.imageUrl,
      illustrationVariant: s.illustrationVariant,
      members: s.collaborators.map((name, cIdx) => ({
        id: `mem_${s.id}_${cIdx}`,
        name,
        role: cIdx === 0 ? 'organizer' : 'companion',
      })),
      days: buildSeededSampleDaysForTrip(s.id, sampleDates.startDate),
      createdAt: nowIso,
      updatedAt: nowIso,
      revision: 1,
    };
  });

  return [draftTrip, ...sampleTrips];
}

function sanitizeActivity(raw: unknown): ItineraryActivity | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : makeStableId('act');
  const rawTitle = typeof obj.title === 'string' ? obj.title.trim() : '';
  const title = rawTitle || (typeof obj.location === 'string' && obj.location.trim() ? obj.location.trim() : 'Untitled Stop');
  const coordsObj =
    obj.coordinates && typeof obj.coordinates === 'object'
      ? (obj.coordinates as Record<string, unknown>)
      : {};
  const lat = Number(coordsObj.lat);
  const lng = Number(coordsObj.lng);
  const validCoords =
    Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  const validSources: TripEntrySource[] = [
    'home',
    'explore',
    'search',
    'map-marker',
    'nearby',
    'place-panel',
    'saved',
    'itinerary',
    'assistant',
    'trips',
  ];
  const addedFrom = validSources.includes(obj.addedFrom as TripEntrySource)
    ? (obj.addedFrom as TripEntrySource)
    : undefined;

  const validPriorities: ActivityPriority[] = ['must_visit', 'high', 'normal', 'optional'];
  const priority = validPriorities.includes(obj.priority as ActivityPriority)
    ? (obj.priority as ActivityPriority)
    : undefined;
  const validKinds: ActivityKind[] = ['attraction', 'meal', 'rest', 'custom', 'transit'];
  const activityKind = validKinds.includes(obj.activityKind as ActivityKind)
    ? (obj.activityKind as ActivityKind)
    : undefined;
  const validTransports: TransportMode[] = ['Train', 'Flight', 'Car', 'Bike', 'Bus'];
  const transportMode = validTransports.includes(obj.transportMode as TransportMode)
    ? (obj.transportMode as TransportMode)
    : undefined;

  const durationMinutes =
    typeof obj.durationMinutes === 'number' && Number.isFinite(obj.durationMinutes)
      ? Math.max(15, Math.min(720, Math.round(obj.durationMinutes)))
      : 90;
  const arrivalTime =
    typeof obj.arrivalTime === 'string' && parseTimeToMinutes(obj.arrivalTime) !== null
      ? obj.arrivalTime.trim()
      : '10:00';
  const departureTime =
    typeof obj.departureTime === 'string' && parseTimeToMinutes(obj.departureTime) !== null
      ? obj.departureTime.trim()
      : computeDepartureTime(arrivalTime, durationMinutes);

  return {
    id,
    placeId: typeof obj.placeId === 'string' ? obj.placeId : undefined,
    title,
    location: typeof obj.location === 'string' ? obj.location : 'India',
    arrivalTime,
    departureTime,
    durationMinutes,
    estimatedExpenseInr:
      typeof obj.estimatedExpenseInr === 'number' && Number.isFinite(obj.estimatedExpenseInr)
        ? Math.max(0, obj.estimatedExpenseInr)
        : 0,
    category: typeof obj.category === 'string' ? obj.category : 'Stop',
    notes: typeof obj.notes === 'string' ? obj.notes : '',
    mandatory: typeof obj.mandatory === 'boolean' ? obj.mandatory : false,
    priority,
    completed: typeof obj.completed === 'boolean' ? obj.completed : false,
    locked: typeof obj.locked === 'boolean' ? obj.locked : false,
    fixedTime: typeof obj.fixedTime === 'boolean' ? obj.fixedTime : false,
    transportMode,
    activityKind,
    travelFromPrevKm:
      typeof obj.travelFromPrevKm === 'number' && Number.isFinite(obj.travelFromPrevKm)
        ? Math.max(0, obj.travelFromPrevKm)
        : undefined,
    travelFromPrevMinutes:
      typeof obj.travelFromPrevMinutes === 'number' && Number.isFinite(obj.travelFromPrevMinutes)
        ? Math.max(0, obj.travelFromPrevMinutes)
        : undefined,
    travelDataSource:
      obj.travelDataSource === 'verified_route' || obj.travelDataSource === 'unavailable'
        ? obj.travelDataSource
        : undefined,
    googleMapsUrl: typeof obj.googleMapsUrl === 'string' ? obj.googleMapsUrl : undefined,
    openingHours: Array.isArray(obj.openingHours)
      ? obj.openingHours.filter((l): l is string => typeof l === 'string').slice(0, 7)
      : undefined,
    openNow: typeof obj.openNow === 'boolean' ? obj.openNow : undefined,
    addedFrom,
    addedAt: typeof obj.addedAt === 'string' ? obj.addedAt : undefined,
    coordinates: {
      lat: validCoords ? lat : 20.5937,
      lng: validCoords ? lng : 78.9629,
    },
  };
}

function sanitizeDay(raw: unknown, fallbackIndex: number): ItineraryDay | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const dayNumber =
    typeof obj.dayNumber === 'number' && Number.isInteger(obj.dayNumber) && obj.dayNumber >= 1
      ? obj.dayNumber
      : fallbackIndex + 1;
  const activities = Array.isArray(obj.activities)
    ? obj.activities.map(sanitizeActivity).filter((a): a is ItineraryActivity => a !== null)
    : [];

  return {
    id: typeof obj.id === 'string' ? obj.id : makeStableId('day'),
    dayNumber,
    title: typeof obj.title === 'string' && obj.title.trim() ? obj.title : `Day ${dayNumber} Plan`,
    destinationName:
      typeof obj.destinationName === 'string' && obj.destinationName.trim()
        ? obj.destinationName
        : 'India',
    dateIso: typeof obj.dateIso === 'string' ? obj.dateIso : undefined,
    locked: typeof obj.locked === 'boolean' ? obj.locked : false,
    activities,
  };
}

function sanitizeTrip(raw: unknown): TripItinerary | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
  const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : '';
  if (!id || !title) return null;

  const defaults = getDefaultFutureDates(7, 10);
  const startDate =
    typeof obj.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.startDate)
      ? obj.startDate
      : defaults.startDate;
  const endDate =
    typeof obj.endDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(obj.endDate) &&
    obj.endDate >= startDate
      ? obj.endDate
      : startDate;
  const rawDays = Array.isArray(obj.days)
    ? obj.days.map((d, idx) => sanitizeDay(d, idx)).filter((d): d is ItineraryDay => d !== null)
    : [];
  const days = rawDays.map((d, idx) => ({
    ...d,
    dayNumber: idx + 1,
    dateIso:
      d.dateIso && /^\d{4}-\d{2}-\d{2}$/.test(d.dateIso)
        ? d.dateIso
        : addDaysToIso(startDate, idx),
  }));
  const validStatuses: TripStatus[] = ['upcoming', 'active', 'completed', 'shared'];
  const status = validStatuses.includes(obj.status as TripStatus)
    ? (obj.status as TripStatus)
    : 'active';
  const validTransports: TransportMode[] = ['Train', 'Flight', 'Car', 'Bike', 'Bus'];
  const transportMode = validTransports.includes(obj.transportMode as TransportMode)
    ? (obj.transportMode as TransportMode)
    : undefined;

  const members: TripMemberRecord[] = Array.isArray(obj.members)
    ? obj.members
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
        .map((m, idx) => ({
          id: typeof m.id === 'string' ? m.id : `mem_${idx}`,
          name: typeof m.name === 'string' ? m.name : 'Traveller',
          role: m.role === 'organizer' ? 'organizer' : 'companion',
        }))
    : [{id: 'mem_guest_owner', name: 'Guest Explorer', role: 'organizer'}];

  return {
    id,
    cloudOwnerId: typeof obj.cloudOwnerId === 'string' && obj.cloudOwnerId.trim() ? obj.cloudOwnerId.trim() : undefined,
    title,
    startingLocation: typeof obj.startingLocation === 'string' ? obj.startingLocation : 'Hyderabad',
    destinations: Array.isArray(obj.destinations)
      ? obj.destinations.filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
      : [],
    routeLabel:
      typeof obj.routeLabel === 'string' && obj.routeLabel.trim()
        ? obj.routeLabel
        : 'Custom India Route',
    startDate,
    endDate,
    status,
    travellers:
      typeof obj.travellers === 'number' && Number.isFinite(obj.travellers)
        ? Math.max(1, Math.min(30, Math.round(obj.travellers)))
        : 2,
    budgetInr:
      typeof obj.budgetInr === 'number' && Number.isFinite(obj.budgetInr)
        ? Math.max(0, obj.budgetInr)
        : 30000,
    transportMode,
    planningMode: obj.planningMode === 'manual' ? 'manual' : 'auto',
    dailyStartTime:
      typeof obj.dailyStartTime === 'string' && parseTimeToMinutes(obj.dailyStartTime) !== null
        ? obj.dailyStartTime
        : '08:00',
    dailyEndTime:
      typeof obj.dailyEndTime === 'string' && parseTimeToMinutes(obj.dailyEndTime) !== null
        ? obj.dailyEndTime
        : '20:30',
    interests: Array.isArray(obj.interests)
      ? obj.interests.filter((i): i is string => typeof i === 'string')
      : [],
    foodPreference:
      typeof obj.foodPreference === 'string' ? obj.foodPreference : 'Local Regional & Vegetarian',
    preserveStopOrder: obj.preserveStopOrder === true,
    maxStopsPerDay: typeof obj.maxStopsPerDay === 'number' && Number.isInteger(obj.maxStopsPerDay) && obj.maxStopsPerDay > 0 ? obj.maxStopsPerDay : undefined,
    isCurrentDraft: Boolean(obj.isCurrentDraft),
    isArchived: obj.isArchived === true,
    isSampleDemo: Boolean(obj.isSampleDemo),
    imageUrl: typeof obj.imageUrl === 'string' ? obj.imageUrl : undefined,
    illustrationVariant:
      obj.illustrationVariant === 'hyderabad' || obj.illustrationVariant === 'coorg'
        ? obj.illustrationVariant
        : undefined,
    members,
    days,
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    revision: typeof obj.revision === 'number' && Number.isFinite(obj.revision) ? obj.revision : 1,
  };
}

export function resolveInitialWorkspaceFromRaw(
  rawV2: string | null,
  guestMeta: GuestSyncMetadata,
  isAuthenticated: boolean,
): StoredWorkspacePayload | null {
  if (!rawV2) return null;
  try {
    const parsed = JSON.parse(rawV2) as Partial<StoredWorkspacePayload>;
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.trips)) {
      const sanitizedTrips = parsed.trips
        .map(sanitizeTrip)
        .filter((t): t is TripItinerary => t !== null)
        .filter((t) => !(isAuthenticated && t.isSampleDemo));
      const activeExists = sanitizedTrips.some((t) => t.id === parsed.activeTripId);
      return {
        schemaVersion: 2,
        activeTripId: activeExists ? (parsed.activeTripId as string) : (sanitizedTrips[0]?.id ?? ''),
        guestMeta: parsed.guestMeta?.guestId ? parsed.guestMeta : guestMeta,
        trips: sanitizedTrips,
        lastSavedRevisionByTrip:
          parsed.lastSavedRevisionByTrip && typeof parsed.lastSavedRevisionByTrip === 'object'
            ? parsed.lastSavedRevisionByTrip
            : undefined,
      };
    }
  } catch {
    // fall through to unseeded/legacy path
  }
  return null;
}

function readInitialWorkspace(prefix: string, isAuthenticated: boolean): StoredWorkspacePayload {
  const guestMeta = getOrCreateGuestIdentity(prefix);

  if (typeof window === 'undefined') {
    if (isAuthenticated) {
      return {schemaVersion: 2, activeTripId: '', guestMeta, trips: []};
    }
    const fallbackTrips = buildSeededTrips(guestMeta);
    return {
      schemaVersion: 2,
      activeTripId: fallbackTrips[0].id,
      guestMeta,
      trips: fallbackTrips,
    };
  }

  const fromV2 = resolveInitialWorkspaceFromRaw(
    readStorage(prefix + WORKSPACE_STORAGE_KEY),
    guestMeta,
    isAuthenticated,
  );
  if (fromV2) return fromV2;

  // Never seed default/starter demo trips for authenticated users when their trip list is empty.
  if (isAuthenticated) {
    return {
      schemaVersion: 2,
      activeTripId: '',
      guestMeta,
      trips: [],
    };
  }

  const fallbackTrips = buildSeededTrips(guestMeta);

  // One-time read-only migration of legacy v1 added stops into current draft
  try {
    const rawV1 = readStorage(prefix + LEGACY_ITINERARY_STOPS_KEY);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1) as unknown;
      if (Array.isArray(parsedV1) && parsedV1.length > 0) {
        const migratedStops: ItineraryActivity[] = parsedV1
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item, idx) => ({
            id: typeof item.id === 'string' && item.id ? item.id : makeStableId('act'),
            placeId: typeof item.id === 'string' ? item.id : undefined,
            title: String(item.name ?? ''),
            location: String(item.location ?? 'India'),
            arrivalTime: `${String(Math.min(19, 9 + idx * 2)).padStart(2, '0')}:00`,
            departureTime: `${String(Math.min(21, 11 + idx * 2)).padStart(2, '0')}:00`,
            durationMinutes: 90,
            estimatedExpenseInr: 0,
            category: String(item.category ?? 'Stop'),
            notes: String(item.notes ?? ''),
            googleMapsUrl:
              typeof item.googleMapsUrl === 'string' ? item.googleMapsUrl : undefined,
            addedFrom: 'explore' as TripEntrySource,
            addedAt:
              typeof item.addedAt === 'number'
                ? new Date(item.addedAt).toISOString()
                : new Date().toISOString(),
            coordinates: {
              lat: Number(item.lat ?? 20.5937),
              lng: Number(item.lng ?? 78.9629),
            },
          }))
          .filter((a) => a.title.trim().length > 0);

        if (migratedStops.length > 0) {
          fallbackTrips[0] = {
            ...fallbackTrips[0],
            days: fallbackTrips[0].days.map((d, dIdx) =>
              dIdx === 0 ? {...d, activities: [...migratedStops, ...d.activities]} : d,
            ),
          };
        }
      }
    }
  } catch {
    // ignore corrupt legacy storage
  }

  return {
    schemaVersion: 2,
    activeTripId: fallbackTrips[0].id,
    guestMeta,
    trips: fallbackTrips,
  };
}

/**
 * Future Phase 2 auth helper: merges local guest workspace trips cleanly into an
 * authenticated account's trip list without overwriting or duplicating records.
 */
export function mergeGuestWorkspaceIntoAccount(
  guestTrips: TripItinerary[],
  accountTrips: TripItinerary[],
  accountId: string,
): {trips: TripItinerary[]; guestMeta: GuestSyncMetadata} {
  const byId = new Map<string, TripItinerary>();
  for (const trip of accountTrips) {
    byId.set(trip.id, trip);
  }
  for (const gTrip of guestTrips) {
    if (gTrip.isSampleDemo && byId.has(gTrip.id)) continue;
    if (!byId.has(gTrip.id)) {
      byId.set(gTrip.id, {
        ...gTrip,
        updatedAt: new Date().toISOString(),
        revision: gTrip.revision + 1,
      });
    } else {
      const existing = byId.get(gTrip.id)!;
      const mergedDays = [...existing.days];
      for (const gDay of gTrip.days) {
        const targetDay = mergedDays.find((d) => d.dayNumber === gDay.dayNumber);
        if (!targetDay) {
          mergedDays.push(gDay);
        } else {
          for (const gAct of gDay.activities) {
            const duplicate = targetDay.activities.some(
              (a) =>
                activityMatchesPlace(a, gAct.placeId || gAct.id, gAct.title) &&
                a.arrivalTime === gAct.arrivalTime,
            );
            if (!duplicate) {
              targetDay.activities.push(gAct);
            }
          }
          targetDay.activities = sortActivitiesByTime(targetDay.activities);
        }
      }
      byId.set(existing.id, {
        ...existing,
        days: mergedDays,
        updatedAt: new Date().toISOString(),
        revision: Math.max(existing.revision, gTrip.revision) + 1,
      });
    }
  }

  return {
    trips: Array.from(byId.values()),
    guestMeta: {
      ...getOrCreateGuestIdentity(''),
      ownerAccountId: accountId,
      mergeStatus: 'ready_for_merge',
      lastModifiedAt: new Date().toISOString(),
    },
  };
}

function cloneTrips(list: TripItinerary[]): TripItinerary[] {
  return list.map((t) => ({
    ...t,
    destinations: [...t.destinations],
    interests: [...t.interests],
    members: t.members.map((m) => ({...m})),
    days: t.days.map((d) => ({
      ...d,
      activities: d.activities.map((a) => ({...a, coordinates: {...a.coordinates}})),
    })),
  }));
}

export function ItineraryProvider({children}: {children: React.ReactNode}) {
  const prefix = useWorkspaceScope();
  const {user, displayName} = useAuth();
  const isAuthenticatedWorkspace = Boolean(user) || prefix.startsWith('account:');
  const initial = useMemo(
    () => readInitialWorkspace(prefix, isAuthenticatedWorkspace),
    [prefix, isAuthenticatedWorkspace],
  );
  const [trips, setTrips] = useState<TripItinerary[]>(initial.trips);
  const [activeTripId, setActiveTripIdState] = useState<string>(initial.activeTripId);
  const [guestMeta, setGuestMeta] = useState<GuestSyncMetadata>(initial.guestMeta);
  const claimGuestWorkspace = useCallback((accountId: string) => {
    setGuestMeta((previous) => ({
      ...previous,
      ownerAccountId: accountId,
      mergeStatus: 'ready_for_merge',
      lastModifiedAt: new Date().toISOString(),
    }));
  }, []);
  const [modalCandidate, setModalCandidate] = useState<ItineraryPlaceCandidate | null>(null);
  const [toastState, setToastState] = useState<ItineraryToastState | null>(null);

  const [pastHistory, setPastHistory] = useState<WorkspaceSnapshot[]>([]);
  const [futureHistory, setFutureHistory] = useState<WorkspaceSnapshot[]>([]);
  const [lastSavedRevisionByTrip, setLastSavedRevisionByTrip] = useState<Record<string, number>>(
    () => {
      if (initial.lastSavedRevisionByTrip) return initial.lastSavedRevisionByTrip;
      const map: Record<string, number> = {};
      for (const t of initial.trips) {
        map[t.id] = t.revision;
      }
      return map;
    },
  );
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const latestTripsRef = useRef<TripItinerary[]>(trips);
  latestTripsRef.current = trips;
  const latestActiveIdRef = useRef<string>(activeTripId);
  latestActiveIdRef.current = activeTripId;

  // Restore owner snapshots only. Never replace a local edit or bring back a
  // trip deleted while a remote read was in flight.
  const deletedThisSession = useRef(new Set<string>());
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const requestGeneration = getAuthGeneration();
    const requestUserId = user.id;
    const refresh = async () => {
      const result = await listCloudTrips(requestUserId).catch(() => null);
      if (cancelled || !isCurrentAccountRequest(requestUserId, requestGeneration)) return;
      if (!result?.ok || !result.data) {
        window.dispatchEvent(new Event('aevyra-cloud-read-failed'));
        return;
      }
      const current = latestTripsRef.current;
      const additions: TripItinerary[] = [];
      for (const raw of result.data) {
        if (raw.cloudOwnerId !== requestUserId || deletedThisSession.current.has(raw.id)) continue;
        const local = current.find(t => t.id === raw.id);
        if (local && !(local.id === 'trip-current-draft' && local.revision === 1 && !local.cloudOwnerId)) continue;
        const trip = sanitizeTrip(raw);
        if (trip && !trip.isSampleDemo) additions.push(trip);
      }
      if (!additions.length) return;
      // A read must not cause the normalized snapshot to be written back.
      for (const trip of additions) {
        writeStorage(prefix + 'aevyra_read_revision:' + trip.id, String(trip.revision));
      }
      const ids = new Set(additions.map(t => t.id));
      const merge = (items: TripItinerary[]) => [...additions, ...items.filter(t => !ids.has(t.id))];
      latestTripsRef.current = merge(current);
      setTrips(latestTripsRef.current);
      setLastSavedRevisionByTrip(prev => ({...prev, ...Object.fromEntries(additions.map(t => [t.id, t.revision]))}));
      setPastHistory(prev => prev.map(s => ({...s, trips: merge(s.trips)})));
      setFutureHistory(prev => prev.map(s => ({...s, trips: merge(s.trips)})));
      setToastState(null);
    };
    void refresh();
    window.addEventListener('aevyra-refresh-owned-trips', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener('aevyra-refresh-owned-trips', refresh);
    };
  }, [prefix, user?.id]);

  const applyWorkspaceMutation = useCallback(
    (mutator: (prevTrips: TripItinerary[]) => TripItinerary[], nextActiveId?: string) => {
      const currentTrips = latestTripsRef.current;
      const currentActiveId = latestActiveIdRef.current;
      const nextTrips = mutator(currentTrips);
      if (nextTrips === currentTrips) return;

      setPastHistory((prev) => [
        ...prev.slice(-29),
        {trips: cloneTrips(currentTrips), activeTripId: currentActiveId},
      ]);
      setFutureHistory([]);
      latestTripsRef.current = nextTrips;
      setTrips(nextTrips);

      if (nextActiveId) {
        latestActiveIdRef.current = nextActiveId;
        setActiveTripIdState(nextActiveId);
      }
    },
    [],
  );

  const persistWorkspace = useCallback((items: TripItinerary[], selected: string, revisions: Record<string, number>) => {
    const payload: StoredWorkspacePayload = {
      schemaVersion: 2, activeTripId: selected, storageAccountId: user?.id,
      guestMeta: {...guestMeta, lastModifiedAt: new Date().toISOString()},
      trips: items, lastSavedRevisionByTrip: revisions,
    };
    try { return writeStorage(prefix + WORKSPACE_STORAGE_KEY, JSON.stringify(payload)); }
    catch { return false; }
  }, [prefix, guestMeta, user?.id]);

  useEffect(() => {
    persistWorkspace(trips, activeTripId, lastSavedRevisionByTrip);
  }, [persistWorkspace, trips, activeTripId, lastSavedRevisionByTrip]);

  useEffect(() => {
    if (!toastState) return;
    const timer = window.setTimeout(() => {
      setToastState((curr) => (curr?.id === toastState.id ? null : curr));
    }, 8500);
    return () => window.clearTimeout(timer);
  }, [toastState]);

  const activeTrip = useMemo(
    () => trips.find((t) => t.id === activeTripId) ?? trips.find((t) => t.isCurrentDraft) ?? trips[0],
    [trips, activeTripId],
  );

  const canUndo = pastHistory.length > 0;
  const canRedo = futureHistory.length > 0;

  const hasUnsavedChanges = useMemo(() => {
    if (!activeTrip) return false;
    const savedRev = lastSavedRevisionByTrip[activeTrip.id];
    return savedRev === undefined || savedRev !== activeTrip.revision;
  }, [activeTrip, lastSavedRevisionByTrip]);

  const undo = useCallback(() => {
    if (pastHistory.length === 0) return;
    const previous = pastHistory[pastHistory.length - 1];
    const currentTrips = latestTripsRef.current;
    const currentActiveId = latestActiveIdRef.current;
    setPastHistory((prev) => prev.slice(0, -1));
    setFutureHistory((prev) => [
      ...prev.slice(-29),
      {trips: cloneTrips(currentTrips), activeTripId: currentActiveId},
    ]);
    latestTripsRef.current = previous.trips;
    latestActiveIdRef.current = previous.activeTripId;
    setTrips(previous.trips);
    setActiveTripIdState(previous.activeTripId);
  }, [pastHistory]);

  const redo = useCallback(() => {
    if (futureHistory.length === 0) return;
    const next = futureHistory[futureHistory.length - 1];
    const currentTrips = latestTripsRef.current;
    const currentActiveId = latestActiveIdRef.current;
    setFutureHistory((prev) => prev.slice(0, -1));
    setPastHistory((prev) => [
      ...prev.slice(-29),
      {trips: cloneTrips(currentTrips), activeTripId: currentActiveId},
    ]);
    latestTripsRef.current = next.trips;
    latestActiveIdRef.current = next.activeTripId;
    setTrips(next.trips);
    setActiveTripIdState(next.activeTripId);
  }, [futureHistory]);

  const saveTripChanges = useCallback(
    (tripId?: string) => {
      const currentTrips = latestTripsRef.current;
      const targetId = tripId ?? activeTrip?.id;
      if (!targetId) return 'failed' as const;
      const nowIso = new Date().toISOString();
      const target = currentTrips.find((trip) => trip.id === targetId);
      const promoteDraft = Boolean(user && target && !target.cloudOwnerId && (target.id === 'trip-current-draft' || target.isCurrentDraft));
      const promotedId = promoteDraft ? makeStableId('trip') : targetId;
      const updated = currentTrips.map((t) => {
        if (t.id !== targetId) return t;
        if (!promoteDraft) return t;
        return {
          ...t,
          id: promotedId,
          cloudOwnerId: user!.id,
          isCurrentDraft: false,
          updatedAt: nowIso,
          revision: t.revision + 1,
          members: t.members.map((member, index) => index === 0 && member.role === 'organizer'
            ? {...member, name: displayName ?? member.name}
            : member),
        };
      });
      latestTripsRef.current = updated;
      setTrips(updated);
      if (promoteDraft) {
        latestActiveIdRef.current = promotedId;
        setActiveTripIdState(promotedId);
      }
      const targetTrip = updated.find(t => t.id === promotedId);
      if (!targetTrip) return 'failed' as const;
      const revisions = {...lastSavedRevisionByTrip};
      delete revisions[targetId];
      revisions[promotedId] = targetTrip.revision;
      if (!persistWorkspace(updated, latestActiveIdRef.current, revisions)) return 'failed' as const;
      setLastSavedRevisionByTrip(revisions);
      setLastSavedAt(nowIso);
      return user && targetTrip.cloudOwnerId === user.id ? 'syncing' as const : 'local' as const;
    },
    [activeTrip?.id, displayName, user, lastSavedRevisionByTrip, persistWorkspace],
  );

  const openAddToItineraryModal = useCallback((candidate: ItineraryPlaceCandidate) => {
    setModalCandidate(candidate);
  }, []);

  const closeAddToItineraryModal = useCallback(() => {
    setModalCandidate(null);
  }, []);

  const dismissToast = useCallback(() => {
    setToastState(null);
  }, []);

  const undoLastItineraryAction = useCallback(() => {
    if (!toastState) return;
    latestTripsRef.current = toastState.undoSnapshot.trips;
    latestActiveIdRef.current = toastState.undoSnapshot.activeTripId;
    setTrips(toastState.undoSnapshot.trips);
    setActiveTripIdState(toastState.undoSnapshot.activeTripId);
    setToastState(null);
  }, [toastState]);

  const setActiveTripId = useCallback(
    (tripId: string) => {
      if (latestTripsRef.current.some((t) => t.id === tripId)) {
        latestActiveIdRef.current = tripId;
        setActiveTripIdState(tripId);
      }
    },
    [],
  );

  const createBlankTrip = useCallback(
    (opts?: {
      title?: string;
      startingLocation?: string;
      destinations?: string[];
      startDate?: string;
      endDate?: string;
      travellers?: number;
      budgetInr?: number;
      transportMode?: TransportMode;
      planningMode?: PlanningMode;
      preferences?: Pick<TripItinerary, 'dailyStartTime' | 'dailyEndTime' | 'foodPreference' | 'interests' | 'preserveStopOrder' | 'maxStopsPerDay'>;
      isCurrentDraft?: boolean;
    }): TripItinerary => {
      const defaults = getDefaultFutureDates(7, 10);
      const startDate =
        opts?.startDate && /^\d{4}-\d{2}-\d{2}$/.test(opts.startDate)
          ? opts.startDate
          : defaults.startDate;
      const endDate =
        opts?.endDate && /^\d{4}-\d{2}-\d{2}$/.test(opts.endDate) && opts.endDate >= startDate
          ? opts.endDate
          : startDate > defaults.endDate
            ? startDate
            : defaults.endDate;
      const startingLocation = opts?.startingLocation?.trim() || 'Hyderabad';
      const destinations = opts?.destinations?.map((d) => d.trim()).filter(Boolean) || [];
      const firstDest = destinations[0] || 'India';
      const nowIso = new Date().toISOString();
      const safeTravellers =
        typeof opts?.travellers === 'number' && Number.isFinite(opts.travellers)
          ? Math.max(1, Math.min(30, Math.round(opts.travellers)))
          : 2;
      const safeBudget =
        typeof opts?.budgetInr === 'number' && Number.isFinite(opts.budgetInr)
          ? Math.max(0, Math.round(opts.budgetInr))
          : 30000;

      const matchedDestObj = SAMPLE_DESTINATIONS.find(
        (d) => d.name.toLowerCase() === firstDest.toLowerCase(),
      );

      const count = Math.max(1, Math.min(60, diffDaysInclusive(startDate, endDate)));
      const days: ItineraryDay[] = Array.from({length: count}, (_, index) => {
        const destination = destinations[Math.floor(index * destinations.length / count)] || firstDest;
        return {
          id: makeStableId('day'), dayNumber: index + 1, title: destination + ' Day ' + (index + 1),
          destinationName: destination, dateIso: addDaysToIso(startDate, index), activities: [],
        };
      });

      const created: TripItinerary = {
        id: makeStableId('trip'),
        cloudOwnerId: user?.id,
        title: opts?.title?.trim() || `${firstDest} Custom Journey`,
        startingLocation,
        destinations,
        routeLabel: buildRouteLabel(startingLocation, destinations, days),
        startDate,
        endDate,
        status: 'upcoming',
        travellers: safeTravellers,
        budgetInr: safeBudget,
        transportMode: opts?.transportMode,
        planningMode: opts?.planningMode ?? 'manual',
        dailyStartTime: '08:00',
        dailyEndTime: '20:30',
        interests: [],
        foodPreference: 'Local Regional & Vegetarian',
        isCurrentDraft: Boolean(opts?.isCurrentDraft),
        isSampleDemo: false,
        imageUrl: matchedDestObj?.imageUrl,
        members: [
          {
            id: guestMeta.guestId || 'mem_guest_owner',
            name: displayName ?? 'Guest Explorer',
            role: 'organizer',
          },
        ],
        ...opts?.preferences,
        days,
        createdAt: nowIso,
        updatedAt: nowIso,
        revision: 1,
      };

      applyWorkspaceMutation((prev) => [created, ...prev], created.id);
      return created;
    },
    [applyWorkspaceMutation, displayName, guestMeta.guestId, user?.id],
  );

  const createTripFromDraft = useCallback(
    (
      draft: Omit<TripItinerary, 'id' | 'createdAt' | 'updatedAt' | 'revision'>,
    ): TripItinerary => {
      const nowIso = new Date().toISOString();
      const created: TripItinerary = {
        ...draft,
        id: makeStableId('trip'),
        cloudOwnerId: user?.id,
        createdAt: nowIso,
        updatedAt: nowIso,
        revision: 1,
      };
      const next = [created, ...latestTripsRef.current];
      latestTripsRef.current = next;
      latestActiveIdRef.current = created.id;
      setTrips(next);
      setActiveTripIdState(created.id);
      return created;
    },
    [user?.id],
  );

  const hydrateCloudTrip = useCallback((trip: TripItinerary) => {
    setTrips((current) => {
      if (current.some((item) => item.id === trip.id)) return current;
      const next = [...current, trip];
      latestTripsRef.current = next;
      return next;
    });
    setActiveTripIdState(trip.id);
  }, []);

  const deleteLocalTrip = useCallback((tripId: string): boolean => {
    const current = latestTripsRef.current;
    if (!current.some((trip) => trip.id === tripId)) return false;
    const remaining = current.filter((trip) => trip.id !== tripId);
    deletedThisSession.current.add(tripId);
    // A permanent deletion must not survive in undo, redo or toast snapshots.
    setToastState(null);
    const prune = (history: WorkspaceSnapshot[]) => history.map(snapshot => ({
      trips: snapshot.trips.filter(t => t.id !== tripId),
      activeTripId: snapshot.activeTripId === tripId
        ? snapshot.trips.find(t => t.id !== tripId)?.id ?? '' : snapshot.activeTripId,
    })).filter(snapshot => snapshot.trips.length > 0);
    setPastHistory(prune);
    setFutureHistory(prune);
    const nextActiveId = latestActiveIdRef.current === tripId ? (remaining[0]?.id ?? '') : latestActiveIdRef.current;
    latestTripsRef.current = remaining;
    latestActiveIdRef.current = nextActiveId;
    setTrips(remaining);
    setActiveTripIdState(nextActiveId);
    const nextRevisions = {...lastSavedRevisionByTrip};
    delete nextRevisions[tripId];
    setLastSavedRevisionByTrip(nextRevisions);
    persistWorkspace(remaining, nextActiveId, nextRevisions);
    return true;
  }, [lastSavedRevisionByTrip, persistWorkspace]);

  const duplicateTrip = useCallback((tripId: string): TripItinerary | null => {
    const source = latestTripsRef.current.find((trip) => trip.id === tripId);
    if (!source) return null;
    const now = new Date().toISOString();
    const duplicate: TripItinerary = {
      ...source, id: makeStableId('trip'), title: source.title + ' Copy', cloudOwnerId: user?.id,
      status: 'upcoming', isCurrentDraft: true, isArchived: false, isSampleDemo: false,
      members: [{id: makeStableId('member'), name: displayName || 'Organizer', role: 'organizer'}],
      createdAt: now, updatedAt: now, revision: 1,
      days: source.days.map(day => ({
        ...day, id: makeStableId('day'),
        activities: day.activities.map(activity => ({
          ...activity, id: makeStableId('activity'), completed: false, notes: '',
        })),
      })),
    };
    applyWorkspaceMutation((prev) => [duplicate, ...prev], duplicate.id);
    return duplicate;
  }, [applyWorkspaceMutation, user?.id, displayName]);

  const archiveTrip = useCallback((tripId: string) => {
    applyWorkspaceMutation((prev) => prev.map((trip) => trip.id === tripId ? {...trip, isArchived: !trip.isArchived, updatedAt: new Date().toISOString(), revision: trip.revision + 1} : trip));
  }, [applyWorkspaceMutation]);

  const executeAddToItinerary = useCallback(
    (input: AddToItineraryInput) => {
      const undoSnapshot = {
        trips: cloneTrips(latestTripsRef.current),
        activeTripId: latestActiveIdRef.current,
      };

      const nowIso = new Date().toISOString();
      const arrivalTime = input.arrivalTime || '10:00';
      const durationMinutes = Math.max(15, Math.round(input.durationMinutes || 90));
      const departureTime = computeDepartureTime(arrivalTime, durationMinutes);
      const activityId = makeStableId('act');

      const newActivity: ItineraryActivity = {
        id: activityId,
        placeId: input.candidate.placeId,
        title: input.candidate.name,
        location: input.candidate.location,
        arrivalTime,
        departureTime,
        durationMinutes,
        estimatedExpenseInr: Math.max(0, Number(input.estimatedExpenseInr ?? input.candidate.estimatedExpenseInr ?? 0)),
        category: input.candidate.category || 'Attraction',
        notes: input.notes.trim() || input.candidate.notes || input.candidate.location,
        mandatory: input.mandatory,
        googleMapsUrl: input.candidate.googleMapsUrl,
        openingHours: input.candidate.openingHours,
        openNow: input.candidate.openNow,
        addedFrom: input.candidate.sourceSurface ?? 'explore',
        addedAt: nowIso,
        coordinates: {
          lat: input.candidate.lat,
          lng: input.candidate.lng,
        },
      };

      let resolvedTripId = '';
      let resolvedTripTitle = '';
      let resolvedDayNumber = input.dayNumber;
      let actionType: ItineraryToastState['actionType'] = 'added';

      if (input.targetMode === 'new') {
        const defaults = getDefaultFutureDates(7, 10);
        const startDate = input.newTripStartDate || defaults.startDate;
        const endDate =
          input.newTripEndDate && input.newTripEndDate >= startDate
            ? input.newTripEndDate
            : startDate;
        const startLoc = input.newTripStartLocation?.trim() || 'Hyderabad';
        const tripTitle =
          input.newTripTitle?.trim() || `${input.candidate.name} Journey`;
        const matchedDest = SAMPLE_DESTINATIONS.find((d) =>
          `${input.candidate.name} ${input.candidate.location}`
            .toLowerCase()
            .includes(d.name.toLowerCase()),
        );

        resolvedTripId = makeStableId('trip');
        resolvedTripTitle = tripTitle;
        resolvedDayNumber = 1;
        actionType = 'created_trip';

        const createdDay: ItineraryDay = {
          id: makeStableId('day'),
          dayNumber: 1,
          title: input.newDayTitle?.trim() || `${input.candidate.name} Highlights`,
          destinationName: input.candidate.name,
          dateIso: startDate,
          activities: [newActivity],
        };

        const createdTrip: TripItinerary = {
          id: resolvedTripId,
          title: tripTitle,
          startingLocation: startLoc,
          destinations: [input.candidate.name],
          routeLabel: buildRouteLabel(startLoc, [input.candidate.name], [createdDay]),
          startDate,
          endDate,
          status: 'active',
          travellers: 2,
          budgetInr: 30000,
          planningMode: 'manual',
          dailyStartTime: '08:00',
          dailyEndTime: '20:30',
          interests: [],
          foodPreference: 'Local Regional & Vegetarian',
          isCurrentDraft: false,
          isSampleDemo: false,
          imageUrl: matchedDest?.imageUrl,
          members: [
            {
              id: guestMeta.guestId || 'mem_guest_owner',
              name: 'Guest Explorer',
              role: 'organizer',
            },
          ],
          days: [createdDay],
          createdAt: nowIso,
          updatedAt: nowIso,
          revision: 1,
        };

        applyWorkspaceMutation((prev) => [createdTrip, ...prev], createdTrip.id);
      } else {
        const chosenTrip =
          input.targetMode === 'draft'
            ? latestTripsRef.current.find((t) => t.isCurrentDraft) ?? latestTripsRef.current[0]
            : latestTripsRef.current.find((t) => t.id === input.existingTripId) ?? activeTrip;

        if (!chosenTrip) {
          setModalCandidate(null);
          return {
            tripId: '',
            dayNumber: resolvedDayNumber,
            activityId,
          };
        }

        resolvedTripId = chosenTrip.id;
        resolvedTripTitle = chosenTrip.title;

        applyWorkspaceMutation(
          (prev) =>
            prev.map((trip) => {
              if (trip.id !== chosenTrip.id) return trip;

              let updatedDays = trip.days.map((d) => ({
                ...d,
                activities: [...d.activities],
              }));

              // Handle moving existing occurrence within this trip
              if (input.duplicateResolution === 'move_existing' && input.moveActivityId) {
                actionType = 'moved';
                updatedDays = updatedDays.map((d) => {
                  const removedIdx = d.activities.findIndex((a) => a.id === input.moveActivityId);
                  if (removedIdx < 0) return d;
                  const remaining = d.activities.filter((a) => a.id !== input.moveActivityId);
                  return {
                    ...d,
                    activities: clearTravelAtIndices(remaining, [removedIdx]),
                  };
                });
              }

              if (input.createNewDay || !updatedDays.some((d) => d.dayNumber === input.dayNumber)) {
                const nextDayNum =
                  updatedDays.length > 0
                    ? Math.max(...updatedDays.map((d) => d.dayNumber)) + 1
                    : 1;
                resolvedDayNumber = nextDayNum;
                updatedDays.push({
                  id: makeStableId('day'),
                  dayNumber: nextDayNum,
                  title: input.newDayTitle?.trim() || `${input.candidate.name} Exploration`,
                  destinationName: input.candidate.name,
                  dateIso: addDaysToIso(trip.startDate, nextDayNum - 1),
                  activities: [newActivity],
                });
              } else {
                resolvedDayNumber = input.dayNumber;
                updatedDays = updatedDays.map((d) => {
                  if (d.dayNumber !== input.dayNumber) return d;
                  const sorted = sortActivitiesByTime([...d.activities, newActivity]);
                  const insertedIdx = sorted.findIndex((a) => a.id === newActivity.id);
                  return {
                    ...d,
                    activities: clearTravelAtIndices(sorted, [insertedIdx, insertedIdx + 1]),
                  };
                });
              }

              const hasDest = trip.destinations.some(
                (destName) =>
                  destName.toLowerCase() === input.candidate.name.toLowerCase(),
              );
              const nextDestinations = hasDest
                ? trip.destinations
                : [...trip.destinations, input.candidate.name];

              return {
                ...trip,
                destinations: nextDestinations,
                routeLabel: buildRouteLabel(trip.startingLocation, nextDestinations, updatedDays),
                days: updatedDays,
                updatedAt: nowIso,
                revision: trip.revision + 1,
              };
            }),
          chosenTrip.id,
        );
      }

      setGuestMeta((prev) => ({
        ...prev,
        lastModifiedAt: nowIso,
      }));
      setModalCandidate(null);
      setToastState({
        id: makeStableId('toast'),
        actionType,
        placeName: input.candidate.name,
        tripId: resolvedTripId,
        tripTitle: resolvedTripTitle,
        dayNumber: resolvedDayNumber,
        undoSnapshot,
      });

      return {
        tripId: resolvedTripId,
        dayNumber: resolvedDayNumber,
        activityId,
      };
    },
    [activeTrip, guestMeta.guestId, applyWorkspaceMutation],
  );

  const updateTripMeta = useCallback(
    (
      tripId: string,
      patch: Partial<
        Pick<
          TripItinerary,
          | 'title'
          | 'startingLocation'
          | 'destinations'
          | 'startDate'
          | 'endDate'
          | 'status'
          | 'travellers'
          | 'budgetInr'
          | 'transportMode'
          | 'planningMode' | 'preserveStopOrder' | 'maxStopsPerDay'
          | 'dailyStartTime'
          | 'dailyEndTime'
          | 'interests'
          | 'foodPreference'
          | 'members'
        >
      >,
    ) => {
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          const nextStarting = patch.startingLocation ?? trip.startingLocation;
          const nextDests = patch.destinations ?? trip.destinations;
          const nextStart = patch.startDate ?? trip.startDate;
          const updatedDays = trip.days.map((d, idx) => ({
            ...d,
            dateIso: addDaysToIso(nextStart, idx),
          }));
          return {
            ...trip,
            ...patch,
            days: updatedDays,
            routeLabel: buildRouteLabel(nextStarting, nextDests, updatedDays),
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
    },
    [applyWorkspaceMutation],
  );

  const addDayToTrip = useCallback(
    (tripId: string, title?: string, destinationName?: string): ItineraryDay | null => {
      let created: ItineraryDay | null = null;
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          const nextNum =
            trip.days.length > 0 ? Math.max(...trip.days.map((d) => d.dayNumber)) + 1 : 1;
          const destLabel =
            destinationName?.trim() ||
            trip.destinations[(nextNum - 1) % Math.max(1, trip.destinations.length)] ||
            'India Exploration';
          const newDateIso = addDaysToIso(trip.startDate, nextNum - 1);
          created = {
            id: makeStableId('day'),
            dayNumber: nextNum,
            title: title?.trim() || `${destLabel} Custom Plan`,
            destinationName: destLabel,
            dateIso: newDateIso,
            activities: [],
          };
          const updatedDays = [...trip.days, created];
          const nextEndDate = newDateIso > trip.endDate ? newDateIso : trip.endDate;
          return {
            ...trip,
            endDate: nextEndDate,
            days: updatedDays,
            routeLabel: buildRouteLabel(trip.startingLocation, trip.destinations, updatedDays),
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
      return created;
    },
    [applyWorkspaceMutation],
  );

  const removeDayFromTrip = useCallback(
    (tripId: string, dayNumber: number) => {
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          const remaining = trip.days
            .filter((d) => d.dayNumber !== dayNumber)
            .map((d, idx) => ({
              ...d,
              dayNumber: idx + 1,
              dateIso: addDaysToIso(trip.startDate, idx),
            }));
          return {
            ...trip,
            days: remaining,
            routeLabel: buildRouteLabel(trip.startingLocation, trip.destinations, remaining),
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
    },
    [applyWorkspaceMutation],
  );

  const updateDayMeta = useCallback(
    (
      tripId: string,
      dayNumber: number,
      patch: Partial<Pick<ItineraryDay, 'title' | 'destinationName' | 'locked'>>,
    ) => {
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          const updatedDays = trip.days.map((d) =>
            d.dayNumber === dayNumber ? {...d, ...patch} : d,
          );
          return {
            ...trip,
            days: updatedDays,
            routeLabel: buildRouteLabel(trip.startingLocation, trip.destinations, updatedDays),
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
    },
    [applyWorkspaceMutation],
  );

  const toggleDayLock = useCallback(
    (tripId: string, dayNumber: number) => {
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          return {
            ...trip,
            days: trip.days.map((d) =>
              d.dayNumber === dayNumber ? {...d, locked: !d.locked} : d,
            ),
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
    },
    [applyWorkspaceMutation],
  );

  const reorderDaysInTrip = useCallback(
    (tripId: string, fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex) return;
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          if (
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= trip.days.length ||
            toIndex >= trip.days.length
          ) {
            return trip;
          }
          const copy = [...trip.days];
          const [moved] = copy.splice(fromIndex, 1);
          copy.splice(toIndex, 0, moved);
          const renumbered = copy.map((d, idx) => ({
            ...d,
            dayNumber: idx + 1,
            dateIso: addDaysToIso(trip.startDate, idx),
          }));
          return {
            ...trip,
            days: renumbered,
            routeLabel: buildRouteLabel(trip.startingLocation, trip.destinations, renumbered),
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
    },
    [applyWorkspaceMutation],
  );

  const addManualActivityToDay = useCallback(
    (
      tripId: string,
      dayNumber: number,
      activity: Omit<ItineraryActivity, 'id'>,
    ): ItineraryActivity | null => {
      const fullActivity: ItineraryActivity = {
        ...activity,
        id: makeStableId('act'),
        addedFrom: activity.addedFrom ?? 'itinerary',
        addedAt: activity.addedAt ?? new Date().toISOString(),
      };
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          const updatedDays = trip.days.map((day) =>
            day.dayNumber === dayNumber
              ? {...day, activities: sortActivitiesByTime([...day.activities, fullActivity])}
              : day,
          );
          return {
            ...trip,
            days: updatedDays,
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
      return fullActivity;
    },
    [applyWorkspaceMutation],
  );

  const insertActivityAt = useCallback(
    (
      tripId: string,
      dayNumber: number,
      activity: Omit<ItineraryActivity, 'id'>,
      insertIndex?: number,
    ): ItineraryActivity | null => {
      const fullActivity: ItineraryActivity = {
        ...activity,
        id: makeStableId('act'),
        travelFromPrevKm: undefined,
        travelFromPrevMinutes: undefined,
        travelDataSource: undefined,
        addedFrom: activity.addedFrom ?? 'itinerary',
        addedAt: activity.addedAt ?? new Date().toISOString(),
      };
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          const updatedDays = trip.days.map((day) => {
            if (day.dayNumber !== dayNumber) return day;
            const list = [...day.activities];
            if (typeof insertIndex === 'number' && insertIndex >= 0 && insertIndex <= list.length) {
              list.splice(insertIndex, 0, fullActivity);
              return {...day, activities: clearTravelAtIndices(list, [insertIndex, insertIndex + 1])};
            }
            return {...day, activities: [...list, fullActivity]};
          });
          return {
            ...trip,
            days: updatedDays,
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
      return fullActivity;
    },
    [applyWorkspaceMutation],
  );

  const removeActivityFromDay = useCallback(
    (tripId: string, dayNumber: number, activityId: string) => {
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          return {
            ...trip,
            days: trip.days.map((day) => {
              if (day.dayNumber !== dayNumber) return day;
              const removedIdx = day.activities.findIndex((a) => a.id === activityId);
              if (removedIdx < 0) return day;
              const remaining = day.activities.filter((a) => a.id !== activityId);
              return {...day, activities: clearTravelAtIndices(remaining, [removedIdx])};
            }),
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
    },
    [applyWorkspaceMutation],
  );

  const duplicateActivity = useCallback(
    (tripId: string, dayNumber: number, activityId: string): ItineraryActivity | null => {
      let cloned: ItineraryActivity | null = null;
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          return {
            ...trip,
            days: trip.days.map((day) => {
              if (day.dayNumber !== dayNumber) return day;
              const idx = day.activities.findIndex((a) => a.id === activityId);
              if (idx < 0) return day;
              const source = day.activities[idx];
              const depMin = parseTimeToMinutes(source.departureTime);
              const nextArrival =
                depMin !== null && depMin + 15 < 23 * 60
                  ? `${String(Math.floor((depMin + 15) / 60)).padStart(2, '0')}:${String((depMin + 15) % 60).padStart(2, '0')}`
                  : source.arrivalTime;
              const nextDeparture = computeDepartureTime(nextArrival, source.durationMinutes || 60);
              cloned = {
                ...source,
                id: makeStableId('act'),
                title: `${source.title} (Copy)`,
                arrivalTime: nextArrival,
                departureTime: nextDeparture,
                locked: false,
                fixedTime: false,
                completed: false,
                travelFromPrevKm: undefined,
                travelFromPrevMinutes: undefined,
                travelDataSource: undefined,
                addedAt: new Date().toISOString(),
              };
              const list = [...day.activities];
              list.splice(idx + 1, 0, cloned);
              return {...day, activities: clearTravelAtIndices(list, [idx + 1, idx + 2])};
            }),
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
      return cloned;
    },
    [applyWorkspaceMutation],
  );

  const replaceActivity = useCallback(
    (
      tripId: string,
      dayNumber: number,
      activityId: string,
      replacement: Omit<ItineraryActivity, 'id'>,
    ) => {
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          return {
            ...trip,
            days: trip.days.map((day) => {
              if (day.dayNumber !== dayNumber) return day;
              const targetIdx = day.activities.findIndex((a) => a.id === activityId);
              if (targetIdx < 0) return day;
              return {
                ...day,
                activities: day.activities.map((act, idx) => {
                  if (idx === targetIdx) {
                    return {
                      ...replacement,
                      id: act.id,
                      arrivalTime: replacement.arrivalTime || act.arrivalTime,
                      departureTime: replacement.departureTime || act.departureTime,
                      durationMinutes: replacement.durationMinutes || act.durationMinutes,
                      locked: act.locked,
                      fixedTime: act.fixedTime,
                      travelFromPrevKm: undefined,
                      travelFromPrevMinutes: undefined,
                      travelDataSource: undefined,
                    };
                  }
                  if (idx === targetIdx + 1) {
                    return {
                      ...act,
                      travelFromPrevKm: undefined,
                      travelFromPrevMinutes: undefined,
                      travelDataSource: undefined,
                    };
                  }
                  return act;
                }),
              };
            }),
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
    },
    [applyWorkspaceMutation],
  );

  const updateActivityInDay = useCallback(
    (tripId: string, dayNumber: number, activityId: string, patch: ActivityUpdatePatch) => {
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          return {
            ...trip,
            days: trip.days.map((day) =>
              day.dayNumber === dayNumber
                ? {
                    ...day,
                    activities: day.activities.map((act) => {
                      if (act.id !== activityId) return act;
                      const merged: ItineraryActivity = {...act, ...patch};

                      if (patch.estimatedExpenseInr !== undefined) {
                        merged.estimatedExpenseInr = Number.isFinite(patch.estimatedExpenseInr)
                          ? Math.max(0, Math.round(patch.estimatedExpenseInr))
                          : act.estimatedExpenseInr;
                      }

                      // Synchronize durationMinutes <-> arrivalTime / departureTime
                      if (
                        patch.durationMinutes !== undefined &&
                        patch.arrivalTime === undefined &&
                        patch.departureTime === undefined
                      ) {
                        const safeDur = Math.max(15, Math.min(720, Math.round(patch.durationMinutes)));
                        merged.durationMinutes = safeDur;
                        merged.departureTime = computeDepartureTime(merged.arrivalTime, safeDur);
                      } else if (patch.arrivalTime !== undefined && patch.departureTime !== undefined) {
                        const aMin = parseTimeToMinutes(patch.arrivalTime);
                        const dMin = parseTimeToMinutes(patch.departureTime);
                        if (aMin !== null && dMin !== null && dMin > aMin) {
                          merged.durationMinutes = dMin - aMin;
                        }
                      } else if (patch.arrivalTime !== undefined && patch.departureTime === undefined) {
                        const aMin = parseTimeToMinutes(patch.arrivalTime);
                        const dMin = parseTimeToMinutes(merged.departureTime);
                        if (aMin !== null && dMin !== null && dMin > aMin) {
                          merged.durationMinutes = dMin - aMin;
                        } else if (aMin !== null) {
                          merged.departureTime = computeDepartureTime(
                            patch.arrivalTime,
                            act.durationMinutes || 60,
                          );
                          merged.durationMinutes = act.durationMinutes || 60;
                        }
                      } else if (patch.departureTime !== undefined && patch.arrivalTime === undefined) {
                        const aMin = parseTimeToMinutes(merged.arrivalTime);
                        const dMin = parseTimeToMinutes(patch.departureTime);
                        if (aMin !== null && dMin !== null && dMin > aMin) {
                          merged.durationMinutes = dMin - aMin;
                        }
                      }

                      if (patch.priority === 'must_visit') {
                        merged.mandatory = true;
                      } else if (patch.priority !== undefined && patch.mandatory === undefined) {
                        merged.mandatory = false;
                      } else if (patch.mandatory === true && (!merged.priority || merged.priority === 'normal')) {
                        merged.priority = 'must_visit';
                      } else if (patch.mandatory === false && merged.priority === 'must_visit') {
                        merged.priority = 'normal';
                      }

                      return merged;
                    }),
                  }
                : day,
            ),
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
    },
    [applyWorkspaceMutation],
  );

  const reorderActivitiesInDay = useCallback(
    (tripId: string, dayNumber: number, fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex) return;
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          return {
            ...trip,
            days: trip.days.map((day) => {
              if (day.dayNumber !== dayNumber) return day;
              if (
                fromIndex < 0 ||
                toIndex < 0 ||
                fromIndex >= day.activities.length ||
                toIndex >= day.activities.length
              ) {
                return day;
              }
              const list = [...day.activities];
              const [moved] = list.splice(fromIndex, 1);
              list.splice(toIndex, 0, moved);
              return {
                ...day,
                activities: list.map((a) => clearLegTravelMetrics(a)),
              };
            }),
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
    },
    [applyWorkspaceMutation],
  );

  const moveActivityBetweenDays = useCallback(
    (
      tripId: string,
      fromDayNumber: number,
      activityId: string,
      toDayNumber: number,
      targetIndex?: number,
    ) => {
      if (fromDayNumber === toDayNumber) return;
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          if (!trip.days.some((d) => d.dayNumber === toDayNumber)) return trip;
          let movingAct: ItineraryActivity | null = null;
          const strippedDays = trip.days.map((day) => {
            if (day.dayNumber !== fromDayNumber) return day;
            const foundIdx = day.activities.findIndex((a) => a.id === activityId);
            if (foundIdx < 0) return day;
            movingAct = {...day.activities[foundIdx]};
            const remaining = day.activities.filter((a) => a.id !== activityId);
            return {
              ...day,
              activities: clearTravelAtIndices(remaining, [foundIdx]),
            };
          });
          if (!movingAct) return trip;
          const finalAct: ItineraryActivity = clearLegTravelMetrics(movingAct as ItineraryActivity);
          const updatedDays = strippedDays.map((day) => {
            if (day.dayNumber !== toDayNumber) return day;
            const list = [...day.activities];
            if (typeof targetIndex === 'number' && targetIndex >= 0 && targetIndex <= list.length) {
              list.splice(targetIndex, 0, finalAct);
              return {...day, activities: clearTravelAtIndices(list, [targetIndex, targetIndex + 1])};
            }
            return {...day, activities: [...list, finalAct]};
          });
          return {
            ...trip,
            days: updatedDays,
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
    },
    [applyWorkspaceMutation],
  );

  const applyOptimizedDay = useCallback(
    (tripId: string, dayNumber: number, nextActivities: ItineraryActivity[]) => {
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          return {
            ...trip,
            days: trip.days.map((day) =>
              day.dayNumber === dayNumber ? {...day, activities: nextActivities} : day,
            ),
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
    },
    [applyWorkspaceMutation],
  );

  const applyOptimizedTrip = useCallback(
    (tripId: string, nextDays: ItineraryDay[]) => {
      applyWorkspaceMutation((prev) =>
        prev.map((trip) => {
          if (trip.id !== tripId) return trip;
          return {
            ...trip,
            days: nextDays,
            routeLabel: buildRouteLabel(trip.startingLocation, trip.destinations, nextDays),
            updatedAt: new Date().toISOString(),
            revision: trip.revision + 1,
          };
        }),
      );
    },
    [applyWorkspaceMutation],
  );

  // Derived compatibility helpers (only stops synced from Explore / Search / Map / Place Panel — never manual itinerary stops)
  const addedStops = useMemo<ItineraryAddedStop[]>(() => {
    const seen = new Set<string>();
    const results: ItineraryAddedStop[] = [];
    for (const trip of trips) {
      for (const day of trip.days) {
        for (const act of day.activities) {
          if (!isExternalSyncedSource(act.addedFrom)) continue;
          const key = act.placeId || act.id;
          if (seen.has(key)) continue;
          seen.add(key);
          results.push({
            id: act.placeId || act.id,
            name: act.title,
            location: act.location,
            lat: act.coordinates.lat,
            lng: act.coordinates.lng,
            category: act.category,
            notes: act.notes,
            googleMapsUrl: act.googleMapsUrl,
            addedAt: act.addedAt ? Date.parse(act.addedAt) || Date.now() : Date.now(),
          });
        }
      }
    }
    return results;
  }, [trips]);

  const addStopToItinerary = useCallback(
    (stop: Omit<ItineraryAddedStop, 'addedAt'>) => {
      openAddToItineraryModal({
        placeId: stop.id,
        name: stop.name,
        location: stop.location,
        lat: stop.lat,
        lng: stop.lng,
        category: stop.category,
        notes: stop.notes,
        googleMapsUrl: stop.googleMapsUrl,
        sourceSurface: 'explore',
      });
    },
    [openAddToItineraryModal],
  );

  const removeStopFromItinerary = useCallback((id: string) => {
    applyWorkspaceMutation((prev) =>
      prev.map((trip) => {
        let changed = false;
        const nextDays = trip.days.map((day) => {
          const remaining = day.activities.filter((a) => a.id !== id && a.placeId !== id);
          if (remaining.length === day.activities.length) return day;
          changed = true;
          return {
            ...day,
            activities: remaining.map((a) => clearLegTravelMetrics(a)),
          };
        });
        if (!changed) return trip;
        return {
          ...trip,
          days: nextDays,
          updatedAt: new Date().toISOString(),
          revision: trip.revision + 1,
        };
      }),
    );
  }, [applyWorkspaceMutation]);

  const clearAddedStops = useCallback(() => {
    applyWorkspaceMutation((prev) =>
      prev.map((trip) => {
        let changed = false;
        const nextDays = trip.days.map((day) => {
          const remaining = day.activities.filter((a) => !isExternalSyncedSource(a.addedFrom));
          if (remaining.length === day.activities.length) return day;
          changed = true;
          return {
            ...day,
            activities: remaining.map((a) => clearLegTravelMetrics(a)),
          };
        });
        if (!changed) return trip;
        return {
          ...trip,
          days: nextDays,
          updatedAt: new Date().toISOString(),
          revision: trip.revision + 1,
        };
      }),
    );
  }, [applyWorkspaceMutation]);

  const isStopInItinerary = useCallback(
    (id: string, name?: string) => {
      for (const trip of trips) {
        for (const day of trip.days) {
          for (const act of day.activities) {
            if (activityMatchesPlace(act, id, name)) {
              return true;
            }
          }
        }
      }
      return false;
    },
    [trips],
  );

  const value = useMemo<ItineraryContextValue>(
    () => ({
      trips,
      activeTripId,
      activeTrip,
      guestMeta,
      claimGuestWorkspace,
      modalCandidate,
      toastState,
      canUndo,
      canRedo,
      hasUnsavedChanges,
      lastSavedAt,
      undo,
      redo,
      saveTripChanges,
      openAddToItineraryModal,
      closeAddToItineraryModal,
      dismissToast,
      undoLastItineraryAction,
      setActiveTripId,
      executeAddToItinerary,
      createBlankTrip,
      createTripFromDraft,
      hydrateCloudTrip,
      deleteLocalTrip,
      duplicateTrip,
      archiveTrip,
      updateTripMeta,
      addDayToTrip,
      removeDayFromTrip,
      updateDayMeta,
      toggleDayLock,
      reorderDaysInTrip,
      addManualActivityToDay,
      insertActivityAt,
      removeActivityFromDay,
      duplicateActivity,
      replaceActivity,
      updateActivityInDay,
      reorderActivitiesInDay,
      moveActivityBetweenDays,
      applyOptimizedDay,
      applyOptimizedTrip,
      addedStops,
      addStopToItinerary,
      removeStopFromItinerary,
      clearAddedStops,
      isStopInItinerary,
    }),
    [
      trips,
      activeTripId,
      activeTrip,
      guestMeta,
      claimGuestWorkspace,
      modalCandidate,
      toastState,
      canUndo,
      canRedo,
      hasUnsavedChanges,
      lastSavedAt,
      undo,
      redo,
      saveTripChanges,
      openAddToItineraryModal,
      closeAddToItineraryModal,
      dismissToast,
      undoLastItineraryAction,
      setActiveTripId,
      executeAddToItinerary,
      createBlankTrip,
      createTripFromDraft,
      hydrateCloudTrip,
      deleteLocalTrip,
      duplicateTrip,
      archiveTrip,
      updateTripMeta,
      addDayToTrip,
      removeDayFromTrip,
      updateDayMeta,
      toggleDayLock,
      reorderDaysInTrip,
      addManualActivityToDay,
      insertActivityAt,
      removeActivityFromDay,
      duplicateActivity,
      replaceActivity,
      updateActivityInDay,
      reorderActivitiesInDay,
      moveActivityBetweenDays,
      applyOptimizedDay,
      applyOptimizedTrip,
      addedStops,
      addStopToItinerary,
      removeStopFromItinerary,
      clearAddedStops,
      isStopInItinerary,
    ],
  );

  return <ItineraryContext.Provider value={value}>{children}</ItineraryContext.Provider>;
}

export function useItineraryStops(): ItineraryContextValue {
  const ctx = useContext(ItineraryContext);
  if (!ctx) throw new Error('useItineraryStops must be used within ItineraryProvider');
  return ctx;
}
