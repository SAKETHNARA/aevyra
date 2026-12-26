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
import {SAMPLE_EXPENSES} from '../data/sampleAppData';
import {useItineraryStops} from './itineraryStore';
import {readStorage, writeStorage} from './storage';
import type {
  ExpenseEntry,
  JourneyActivityRuntime,
  JourneyActivityStatus,
  JourneyLocationReading,
  JourneyReminderSettings,
  JourneySession,
  JourneyState,
  MemoryItem,
} from '../types';

const JOURNEY_SESSIONS_KEY = 'aevyra_journey_sessions_v1';
const EXPENSES_STORAGE_KEY = 'aevyra_expenses_v1';
const MEMORIES_STORAGE_KEY = 'aevyra_memories_v1';

export type GpsPermissionStatus =
  | 'idle'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'unsupported'
  | 'error';

const DEFAULT_REMINDERS: JourneyReminderSettings = {
  enabled: true,
  upcomingActivity: true,
  upcomingLeadMinutes: 20,
  departureTime: true,
  plannedClosingTime: true,
  mealBreaks: true,
  scheduleDelays: true,
};

interface JourneyContextValue {
  sessions: Record<string, JourneySession>;
  activeJourneySession: JourneySession | null;
  getSessionForTrip: (tripId: string) => JourneySession | null;
  startJourney: (tripId: string, startDayNumber?: number) => JourneySession;
  pauseJourney: (tripId: string) => void;
  resumeJourney: (tripId: string) => void;
  completeJourney: (tripId: string) => void;
  cancelJourney: (tripId: string) => void;
  reopenJourneyAsUpcoming: (tripId: string) => void;
  setJourneyDay: (tripId: string, dayNumber: number) => void;
  markActivityStatus: (
    tripId: string,
    dayNumber: number,
    activityId: string,
    status: JourneyActivityStatus,
  ) => void;
  recordActivityDelay: (tripId: string, activityId: string, addedMinutes: number) => void;
  // Location & Privacy (Foreground only, single latest reading, never continuous history)
  liveGpsReading: JourneyLocationReading | null;
  gpsStatus: GpsPermissionStatus;
  gpsErrorMessage: string | null;
  enableGpsTracking: (tripId: string) => void;
  stopLocationTracking: (tripId?: string) => void;
  setManualLocation: (tripId: string, reading: JourneyLocationReading) => void;
  getEffectiveLocation: (tripId: string) => JourneyLocationReading | null;
  // Reminders & Browser Notifications
  notificationPermission: NotificationPermission | 'unsupported';
  requestBrowserNotificationPermission: () => Promise<NotificationPermission | 'unsupported'>;
  updateReminderSettings: (tripId: string, patch: Partial<JourneyReminderSettings>) => void;
  dismissReminder: (tripId: string, key: string) => void;
  // Shared persistent Expenses & Memories across Journey / ExpensesPage / MemoriesPage
  expenses: ExpenseEntry[];
  addExpense: (entry: Omit<ExpenseEntry, 'id' | 'createdAtIso'>) => ExpenseEntry;
  removeExpense: (id: string) => void;
  getExpensesForTrip: (tripId: string) => ExpenseEntry[];
  memories: MemoryItem[];
  addMemory: (entry: Omit<MemoryItem, 'id' | 'capturedAtIso'>) => MemoryItem;
  updateMemory: (id: string, patch: Partial<MemoryItem>) => void;
  removeMemory: (id: string) => void;
  getMemoriesForTrip: (tripId: string, tripTitle?: string) => MemoryItem[];
  removeTripData: (tripId: string) => void;
}

const JourneyContext = createContext<JourneyContextValue | null>(null);

function readStoredSessions(prefix: string): Record<string, JourneySession> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = readStorage(prefix + JOURNEY_SESSIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, JourneySession> = {};
    for (const [tripId, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const obj = val as Partial<JourneySession>;
      const validStates: JourneyState[] = ['upcoming', 'active', 'paused', 'completed', 'cancelled'];
      if (!obj.state || !validStates.includes(obj.state)) continue;
      out[tripId] = {
        id: typeof obj.id === 'string' ? obj.id : `jrn_${tripId}`,
        tripId,
        state: obj.state,
        currentDayNumber:
          typeof obj.currentDayNumber === 'number' && obj.currentDayNumber >= 1
            ? obj.currentDayNumber
            : 1,
        startedAt: typeof obj.startedAt === 'string' ? obj.startedAt : new Date().toISOString(),
        pausedAt: typeof obj.pausedAt === 'string' ? obj.pausedAt : undefined,
        endedAt: typeof obj.endedAt === 'string' ? obj.endedAt : undefined,
        accumulatedPausedMs:
          typeof obj.accumulatedPausedMs === 'number' && Number.isFinite(obj.accumulatedPausedMs)
            ? Math.max(0, obj.accumulatedPausedMs)
            : 0,
        activityStates:
          obj.activityStates && typeof obj.activityStates === 'object' ? obj.activityStates : {},
        // Privacy safeguard: always reset GPS mode to 'off' on cold reload so GPS never resumes silently without user consent
        locationMode: obj.locationMode === 'manual' ? 'manual' : 'off',
        manualLocation: obj.manualLocation ?? null,
        reminders: {
          ...DEFAULT_REMINDERS,
          ...(obj.reminders && typeof obj.reminders === 'object' ? obj.reminders : {}),
        },
        dismissedReminderKeys: Array.isArray(obj.dismissedReminderKeys)
          ? obj.dismissedReminderKeys.filter((k): k is string => typeof k === 'string')
          : [],
        updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
      };
    }
    return out;
  } catch {
    return {};
  }
}

function readStoredExpenses(prefix: string): ExpenseEntry[] {
  const seeded = SAMPLE_EXPENSES.map((e) => ({...e, isSampleDemo: true}));
  if (typeof window === 'undefined') return seeded;
  try {
    const raw = readStorage(prefix + EXPENSES_STORAGE_KEY);
    if (!raw) return seeded;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return seeded;
    return parsed
      .filter(
        (item): item is ExpenseEntry =>
          Boolean(item && typeof item === 'object' && typeof (item as ExpenseEntry).id === 'string'),
      )
      .map((item) => ({
        ...item,
        title: typeof item.title === 'string' && item.title.trim() ? item.title.trim() : 'Trip Expense',
        amountInr:
          typeof item.amountInr === 'number' && Number.isFinite(item.amountInr) && item.amountInr >= 0
            ? Math.round(item.amountInr * 100) / 100
            : 0,
        dayNumber:
          typeof item.dayNumber === 'number' && Number.isFinite(item.dayNumber)
            ? Math.max(1, Math.round(item.dayNumber))
            : 1,
      }));
  } catch {
    return seeded;
  }
}

function readStoredMemories(prefix: string): MemoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = readStorage(prefix + MEMORIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is MemoryItem =>
          Boolean(item && typeof item === 'object' && typeof (item as MemoryItem).id === 'string'),
      )
      .map((item) => ({
        ...item,
        dayNumber:
          typeof item.dayNumber === 'number' && Number.isFinite(item.dayNumber)
            ? Math.max(1, Math.round(item.dayNumber))
            : 1,
        location:
          typeof item.location === 'string' && item.location.trim()
            ? item.location.trim()
            : 'India',
        caption: typeof item.caption === 'string' ? item.caption : '',
      }));
  } catch {
    return [];
  }
}

function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return window.Notification.permission;
}

export function JourneyProvider({children}: {children: React.ReactNode}) {
  const prefix = useWorkspaceScope();
  const {trips, updateTripMeta, updateActivityInDay} = useItineraryStops();

  const [sessions, setSessions] = useState<Record<string, JourneySession>>(() =>
    readStoredSessions(prefix),
  );
  const [expenses, setExpenses] = useState<ExpenseEntry[]>(() => readStoredExpenses(prefix));
  const [memories, setMemories] = useState<MemoryItem[]>(() => readStoredMemories(prefix));

  // Volatile foreground-only GPS state (single latest reading, NEVER persisted to storage)
  const [liveGpsReading, setLiveGpsReading] = useState<JourneyLocationReading | null>(null);
  const [gpsStatus, setGpsStatus] = useState<GpsPermissionStatus>('idle');
  const [gpsErrorMessage, setGpsErrorMessage] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const gpsOwnerTripRef = useRef<string | null>(null);

  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getBrowserNotificationPermission());

  // Persist sessions (never includes continuous GPS history)
  useEffect(() => {
    try {
      writeStorage(prefix + JOURNEY_SESSIONS_KEY, JSON.stringify(sessions));
    } catch {
      // ignore storage quota errors
    }
  }, [sessions]);

  useEffect(() => {
    try {
      writeStorage(prefix + EXPENSES_STORAGE_KEY, JSON.stringify(expenses));
    } catch {
      // ignore storage quota errors
    }
  }, [expenses]);

  useEffect(() => {
    try {
      writeStorage(prefix + MEMORIES_STORAGE_KEY, JSON.stringify(memories));
    } catch {
      // ignore storage quota errors
    }
  }, [memories]);

  const clearGpsWatcherOnly = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    gpsOwnerTripRef.current = null;
    setLiveGpsReading(null);
    setGpsStatus('idle');
    setGpsErrorMessage(null);
  }, []);

  // Ensure GPS watch stops when component unmounts
  useEffect(() => {
    return () => {
      if (
        watchIdRef.current !== null &&
        typeof navigator !== 'undefined' &&
        'geolocation' in navigator
      ) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  const stopLocationTracking = useCallback(
    (tripId?: string) => {
      clearGpsWatcherOnly();
      if (tripId) {
        setSessions((prev) => {
          const existing = prev[tripId];
          if (!existing) return prev;
          return {
            ...prev,
            [tripId]: {
              ...existing,
              locationMode: 'off',
              updatedAt: new Date().toISOString(),
            },
          };
        });
      }
    },
    [clearGpsWatcherOnly],
  );

  const enableGpsTracking = useCallback(
    (tripId: string) => {
      const activeSess = sessions[tripId];
      if (!activeSess || activeSess.state !== 'active') {
        setGpsErrorMessage('Start or resume an active journey before enabling foreground GPS.');
        return;
      }
      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        setGpsStatus('unsupported');
        setGpsErrorMessage('Browser geolocation is unavailable on this device. Use manual location selection.');
        return;
      }

      clearGpsWatcherOnly();
      setGpsStatus('requesting');
      setGpsErrorMessage(null);
      gpsOwnerTripRef.current = tripId;

      setSessions((prev) => {
        const existing = prev[tripId];
        if (!existing) return prev;
        return {
          ...prev,
          [tripId]: {
            ...existing,
            locationMode: 'gps',
            updatedAt: new Date().toISOString(),
          },
        };
      });

      const id = navigator.geolocation.watchPosition(
        (pos) => {
          setGpsStatus('granted');
          setGpsErrorMessage(null);
          // Single volatile latest reading only (no history array stored)
          setLiveGpsReading({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyMeters: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined,
            label: 'Foreground GPS Position',
            source: 'gps',
            updatedAt: new Date().toISOString(),
          });
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            clearGpsWatcherOnly();
            setGpsStatus('denied');
            setGpsErrorMessage(
              'Location permission was denied. Select a manual location or confirm arrivals manually.',
            );
            setSessions((prev) => {
              const ex = prev[tripId];
              if (!ex) return prev;
              return {
                ...prev,
                [tripId]: {...ex, locationMode: 'off', updatedAt: new Date().toISOString()},
              };
            });
          } else if (err.code === err.TIMEOUT) {
            setGpsStatus('error');
            setGpsErrorMessage('GPS signal timed out. Try again outdoors or switch to manual location.');
          } else {
            setGpsStatus('error');
            setGpsErrorMessage('Current GPS position is temporarily unavailable.');
          }
        },
        {
          enableHighAccuracy: true,
          maximumAge: 15000,
          timeout: 12000,
        },
      );

      watchIdRef.current = id;
    },
    [clearGpsWatcherOnly, sessions],
  );

  const setManualLocation = useCallback(
    (tripId: string, reading: JourneyLocationReading) => {
      clearGpsWatcherOnly();
      setSessions((prev) => {
        const existing = prev[tripId];
        if (!existing) return prev;
        return {
          ...prev,
          [tripId]: {
            ...existing,
            locationMode: 'manual',
            manualLocation: reading,
            updatedAt: new Date().toISOString(),
          },
        };
      });
    },
    [clearGpsWatcherOnly],
  );

  const getEffectiveLocation = useCallback(
    (tripId: string): JourneyLocationReading | null => {
      const s = sessions[tripId];
      if (!s) return null;
      if (s.locationMode === 'gps' && gpsOwnerTripRef.current === tripId) {
        return liveGpsReading;
      }
      if (s.locationMode === 'manual') {
        return s.manualLocation ?? null;
      }
      return null;
    },
    [sessions, liveGpsReading],
  );

  const getSessionForTrip = useCallback(
    (tripId: string): JourneySession | null => sessions[tripId] ?? null,
    [sessions],
  );

  const activeJourneySession = useMemo(() => {
    const validTripIds = new Set(trips.map((t) => t.id));
    const list = Object.values(sessions).filter((s) => validTripIds.has(s.tripId));
    return (
      list.find((s) => s.state === 'active') ??
      list.find((s) => s.state === 'paused') ??
      null
    );
  }, [sessions, trips]);

  const startJourney = useCallback(
    (tripId: string, startDayNumber = 1): JourneySession => {
      // Stop any active GPS watcher belonging to a different journey before pausing it
      if (gpsOwnerTripRef.current && gpsOwnerTripRef.current !== tripId) {
        clearGpsWatcherOnly();
      }
      const nowIso = new Date().toISOString();
      const targetTrip = trips.find((t) => t.id === tripId);
      const existing = sessions[tripId];

      // Seed runtime states from existing itinerary completed flags if fresh start
      const initialActivityStates: Record<string, JourneyActivityRuntime> =
        existing && existing.state !== 'completed' && existing.state !== 'cancelled'
          ? {...existing.activityStates}
          : {};

      if (targetTrip) {
        for (const day of targetTrip.days) {
          for (const act of day.activities) {
            if (!initialActivityStates[act.id] && act.completed) {
              initialActivityStates[act.id] = {
                activityId: act.id,
                status: 'completed',
              };
            }
          }
        }
      }

      const nextSession: JourneySession = {
        id: existing?.id ?? `jrn_${Date.now().toString(36)}`,
        tripId,
        state: 'active',
        currentDayNumber:
          existing && (existing.state === 'active' || existing.state === 'paused')
            ? existing.currentDayNumber
            : Math.max(1, startDayNumber),
        startedAt:
          existing && (existing.state === 'active' || existing.state === 'paused')
            ? existing.startedAt
            : nowIso,
        pausedAt: undefined,
        endedAt: undefined,
        accumulatedPausedMs:
          existing && (existing.state === 'active' || existing.state === 'paused')
            ? existing.accumulatedPausedMs
            : 0,
        activityStates: initialActivityStates,
        locationMode: existing?.locationMode === 'manual' ? 'manual' : 'off',
        manualLocation: existing?.manualLocation ?? null,
        reminders: existing?.reminders ?? {...DEFAULT_REMINDERS},
        dismissedReminderKeys:
          existing && (existing.state === 'active' || existing.state === 'paused')
            ? existing.dismissedReminderKeys
            : [],
        updatedAt: nowIso,
      };

      setSessions((prev) => {
        // Pause any other currently active journey so only one runs actively at once
        const updated: Record<string, JourneySession> = {};
        for (const [key, sess] of Object.entries(prev)) {
          if (key !== tripId && sess.state === 'active') {
            updated[key] = {
              ...sess,
              state: 'paused',
              pausedAt: nowIso,
              locationMode: sess.locationMode === 'gps' ? 'off' : sess.locationMode,
              updatedAt: nowIso,
            };
          } else {
            updated[key] = sess;
          }
        }
        updated[tripId] = nextSession;
        return updated;
      });

      if (targetTrip && targetTrip.status !== 'active') {
        updateTripMeta(tripId, {status: 'active'});
      }

      return nextSession;
    },
    [clearGpsWatcherOnly, sessions, trips, updateTripMeta],
  );

  const pauseJourney = useCallback(
    (tripId: string) => {
      if (gpsOwnerTripRef.current === tripId) {
        clearGpsWatcherOnly();
      }
      const nowIso = new Date().toISOString();
      setSessions((prev) => {
        const ex = prev[tripId];
        if (!ex || ex.state !== 'active') return prev;
        return {
          ...prev,
          [tripId]: {
            ...ex,
            state: 'paused',
            pausedAt: nowIso,
            locationMode: ex.locationMode === 'gps' ? 'off' : ex.locationMode,
            updatedAt: nowIso,
          },
        };
      });
    },
    [clearGpsWatcherOnly],
  );

  const resumeJourney = useCallback(
    (tripId: string) => {
      // Stop any active GPS watcher belonging to a different journey before pausing it
      if (gpsOwnerTripRef.current && gpsOwnerTripRef.current !== tripId) {
        clearGpsWatcherOnly();
      }
      const nowIso = new Date().toISOString();
      const nowMs = Date.now();
      setSessions((prev) => {
        const ex = prev[tripId];
        if (!ex) return prev;
        const pausedDelta =
          ex.state === 'paused' && ex.pausedAt
            ? Math.max(0, nowMs - (Date.parse(ex.pausedAt) || nowMs))
            : 0;
        const updated: Record<string, JourneySession> = {};
        for (const [k, s] of Object.entries(prev)) {
          if (k !== tripId && s.state === 'active') {
            updated[k] = {
              ...s,
              state: 'paused',
              pausedAt: nowIso,
              locationMode: s.locationMode === 'gps' ? 'off' : s.locationMode,
              updatedAt: nowIso,
            };
          } else {
            updated[k] = s;
          }
        }
        updated[tripId] = {
          ...ex,
          state: 'active',
          pausedAt: undefined,
          endedAt: undefined,
          accumulatedPausedMs: (ex.accumulatedPausedMs || 0) + pausedDelta,
          updatedAt: nowIso,
        };
        return updated;
      });
    },
    [clearGpsWatcherOnly],
  );

  const completeJourney = useCallback(
    (tripId: string) => {
      // Privacy rule: automatically stop active location tracking when journey ends
      if (gpsOwnerTripRef.current === tripId) {
        clearGpsWatcherOnly();
      }
      const nowIso = new Date().toISOString();
      const nowMs = Date.now();
      setSessions((prev) => {
        const ex = prev[tripId];
        if (!ex) return prev;
        const pausedDelta =
          ex.state === 'paused' && ex.pausedAt
            ? Math.max(0, nowMs - (Date.parse(ex.pausedAt) || nowMs))
            : 0;
        return {
          ...prev,
          [tripId]: {
            ...ex,
            state: 'completed',
            pausedAt: undefined,
            endedAt: nowIso,
            accumulatedPausedMs: (ex.accumulatedPausedMs || 0) + pausedDelta,
            locationMode: 'off',
            updatedAt: nowIso,
          },
        };
      });
      updateTripMeta(tripId, {status: 'completed'});
    },
    [clearGpsWatcherOnly, updateTripMeta],
  );

  const cancelJourney = useCallback(
    (tripId: string) => {
      if (gpsOwnerTripRef.current === tripId) {
        clearGpsWatcherOnly();
      }
      const nowIso = new Date().toISOString();
      setSessions((prev) => {
        const ex = prev[tripId];
        if (!ex) return prev;
        return {
          ...prev,
          [tripId]: {
            ...ex,
            state: 'cancelled',
            pausedAt: undefined,
            endedAt: nowIso,
            locationMode: 'off',
            updatedAt: nowIso,
          },
        };
      });
      updateTripMeta(tripId, {status: 'upcoming'});
    },
    [clearGpsWatcherOnly, updateTripMeta],
  );

  const reopenJourneyAsUpcoming = useCallback(
    (tripId: string) => {
      if (gpsOwnerTripRef.current === tripId) {
        clearGpsWatcherOnly();
      }
      const nowIso = new Date().toISOString();
      setSessions((prev) => {
        const ex = prev[tripId];
        if (!ex) return prev;
        return {
          ...prev,
          [tripId]: {
            ...ex,
            state: 'upcoming',
            pausedAt: undefined,
            endedAt: undefined,
            locationMode: 'off',
            updatedAt: nowIso,
          },
        };
      });
      updateTripMeta(tripId, {status: 'upcoming'});
    },
    [clearGpsWatcherOnly, updateTripMeta],
  );

  const setJourneyDay = useCallback((tripId: string, dayNumber: number) => {
    setSessions((prev) => {
      const ex = prev[tripId];
      if (!ex) return prev;
      return {
        ...prev,
        [tripId]: {
          ...ex,
          currentDayNumber: Math.max(1, dayNumber),
          updatedAt: new Date().toISOString(),
        },
      };
    });
  }, []);

  const markActivityStatus = useCallback(
    (
      tripId: string,
      dayNumber: number,
      activityId: string,
      status: JourneyActivityStatus,
    ) => {
      const nowIso = new Date().toISOString();
      setSessions((prev) => {
        const ex = prev[tripId];
        if (!ex) return prev;
        const curr = ex.activityStates[activityId] ?? {activityId, status: 'pending'};
        const nextRuntime: JourneyActivityRuntime = {
          ...curr,
          status,
          arrivedAt: status === 'arrived' ? nowIso : curr.arrivedAt,
          completedAt: status === 'completed' ? nowIso : status === 'pending' ? undefined : curr.completedAt,
          skippedAt: status === 'skipped' ? nowIso : status === 'pending' ? undefined : curr.skippedAt,
        };
        return {
          ...prev,
          [tripId]: {
            ...ex,
            activityStates: {
              ...ex.activityStates,
              [activityId]: nextRuntime,
            },
            updatedAt: nowIso,
          },
        };
      });

      // Keep shared itinerary store completion flag synchronized
      updateActivityInDay(tripId, dayNumber, activityId, {
        completed: status === 'completed',
      });
    },
    [updateActivityInDay],
  );

  const recordActivityDelay = useCallback(
    (tripId: string, activityId: string, addedMinutes: number) => {
      const nowIso = new Date().toISOString();
      setSessions((prev) => {
        const ex = prev[tripId];
        if (!ex) return prev;
        const curr = ex.activityStates[activityId] ?? {activityId, status: 'pending'};
        return {
          ...prev,
          [tripId]: {
            ...ex,
            activityStates: {
              ...ex.activityStates,
              [activityId]: {
                ...curr,
                delayMinutes: Math.max(0, (curr.delayMinutes || 0) + addedMinutes),
              },
            },
            updatedAt: nowIso,
          },
        };
      });
    },
    [],
  );

  const requestBrowserNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      return 'unsupported' as const;
    }
    try {
      const res = await window.Notification.requestPermission();
      setNotificationPermission(res);
      return res;
    } catch {
      return window.Notification.permission;
    }
  }, []);

  const updateReminderSettings = useCallback(
    (tripId: string, patch: Partial<JourneyReminderSettings>) => {
      setSessions((prev) => {
        const ex = prev[tripId];
        if (!ex) return prev;
        return {
          ...prev,
          [tripId]: {
            ...ex,
            reminders: {...ex.reminders, ...patch},
            updatedAt: new Date().toISOString(),
          },
        };
      });
    },
    [],
  );

  const dismissReminder = useCallback((tripId: string, key: string) => {
    setSessions((prev) => {
      const ex = prev[tripId];
      if (!ex) return prev;
      const nextKeys = ex.dismissedReminderKeys.includes(key)
        ? ex.dismissedReminderKeys
        : [...ex.dismissedReminderKeys, key];
      return {
        ...prev,
        [tripId]: {
          ...ex,
          dismissedReminderKeys: nextKeys,
          updatedAt: new Date().toISOString(),
        },
      };
    });
  }, []);

  const addExpense = useCallback(
    (entry: Omit<ExpenseEntry, 'id' | 'createdAtIso'>): ExpenseEntry => {
      const created: ExpenseEntry = {
        ...entry,
        id: `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        createdAtIso: new Date().toISOString(),
        isSampleDemo: false,
      };
      setExpenses((prev) => [created, ...prev]);
      return created;
    },
    [],
  );

  const removeExpense = useCallback((id: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== id));
  }, []);

  const getExpensesForTrip = useCallback(
    (tripId: string): ExpenseEntry[] => expenses.filter((e) => e.tripId === tripId),
    [expenses],
  );

  const addMemory = useCallback(
    (entry: Omit<MemoryItem, 'id' | 'capturedAtIso'>): MemoryItem => {
      const created: MemoryItem = {
        ...entry,
        id: `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        capturedAtIso: new Date().toISOString(),
        isSampleDemo: false,
      };
      setMemories((prev) => [created, ...prev]);
      return created;
    },
    [],
  );

  const removeMemory = useCallback((id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const updateMemory = useCallback((id: string, patch: Partial<MemoryItem>) => {
    setMemories((prev) => prev.map((memory) => memory.id === id ? {...memory, ...patch} : memory));
  }, []);

  const removeTripData = useCallback((tripId: string) => {
    setSessions((prev) => { const next = {...prev}; delete next[tripId]; return next; });
    setExpenses((prev) => prev.filter((entry) => entry.tripId !== tripId));
    setMemories((prev) => prev.filter((entry) => entry.tripId !== tripId));
  }, []);

  const getMemoriesForTrip = useCallback(
    (tripId: string, tripTitle?: string): MemoryItem[] =>
      memories.filter(
        (m) =>
          m.tripId === tripId ||
          (tripTitle && !m.tripId && m.tripTitle.toLowerCase() === tripTitle.toLowerCase()),
      ),
    [memories],
  );

  const value = useMemo<JourneyContextValue>(
    () => ({
      sessions,
      activeJourneySession,
      getSessionForTrip,
      startJourney,
      pauseJourney,
      resumeJourney,
      completeJourney,
      cancelJourney,
      reopenJourneyAsUpcoming,
      setJourneyDay,
      markActivityStatus,
      recordActivityDelay,
      liveGpsReading,
      gpsStatus,
      gpsErrorMessage,
      enableGpsTracking,
      stopLocationTracking,
      setManualLocation,
      getEffectiveLocation,
      notificationPermission,
      requestBrowserNotificationPermission,
      updateReminderSettings,
      dismissReminder,
      expenses,
      addExpense,
      removeExpense,
      getExpensesForTrip,
      memories,
      addMemory,
      updateMemory,
      removeMemory,
      getMemoriesForTrip,
      removeTripData,
    }),
    [
      sessions,
      activeJourneySession,
      getSessionForTrip,
      startJourney,
      pauseJourney,
      resumeJourney,
      completeJourney,
      cancelJourney,
      reopenJourneyAsUpcoming,
      setJourneyDay,
      markActivityStatus,
      recordActivityDelay,
      liveGpsReading,
      gpsStatus,
      gpsErrorMessage,
      enableGpsTracking,
      stopLocationTracking,
      setManualLocation,
      getEffectiveLocation,
      notificationPermission,
      requestBrowserNotificationPermission,
      updateReminderSettings,
      dismissReminder,
      expenses,
      addExpense,
      removeExpense,
      getExpensesForTrip,
      memories,
      addMemory,
      updateMemory,
      removeMemory,
      getMemoriesForTrip,
      removeTripData,
    ],
  );

  return <JourneyContext.Provider value={value}>{children}</JourneyContext.Provider>;
}

export function useJourney(): JourneyContextValue {
  const ctx = useContext(JourneyContext);
  if (!ctx) throw new Error('useJourney must be used within JourneyProvider');
  return ctx;
}
