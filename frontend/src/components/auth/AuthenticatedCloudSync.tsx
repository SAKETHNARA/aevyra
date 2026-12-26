import {useWorkspaceScope} from '../../store/workspaceScope';
import {readStorage} from '../../store/storage';
import {useEffect, useRef, useState} from 'react';
import {useAuth} from '../../store/authStore';
import {getAuthGeneration, isCurrentAccountRequest} from '../../store/authRequestIdentity';
import {useItineraryStops} from '../../store/itineraryStore';
import {useJourney} from '../../store/journeyStore';
import {subscribeToTrip, upsertExpense, upsertMemoryMetadata, upsertTripAggregate, type CloudOperationResult} from '../../services/supabase/cloudRepository';
import type {TripItinerary} from '../../types';

export async function persistAuthenticatedTrip(
  userId: string,
  trip: TripItinerary,
  persist: (ownerId: string, value: TripItinerary, guard?: () => boolean) => Promise<CloudOperationResult<{cloudTripId: string}>> = (ownerId, value, guard) => upsertTripAggregate(ownerId, value, false, guard),
  guard: () => boolean = () => true,
) {
  if (!guard()) throw new Error('Cloud synchronization was cancelled after the account changed.');
  const result = await persist(userId, trip, guard);
  if (!guard()) throw new Error('Cloud synchronization was cancelled after the account changed.');
  if (!result.ok || !result.data) {
    throw new Error(`trip aggregate save failed: ${result.error ?? 'Supabase did not confirm persistence.'}`);
  }
  return result.data;
}

/**
 * Cloud sync is opt-in after guest migration. It keeps the existing stores as
 * the UI-facing source of truth while Supabase confirms each authenticated save.
 */
export function AuthenticatedCloudSync() {
  const prefix = useWorkspaceScope();
  const {user} = useAuth();
  const {trips, guestMeta, activeTripId} = useItineraryStops();
  const {expenses, memories} = useJourney();
  const [cloudIds, setCloudIds] = useState<Record<string, string>>({});
  const generation = useRef(0);
  const blockedSyncKey = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const queuedRef = useRef(false);
  const [syncTick, setSyncTick] = useState(0);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');

  const [readError, setReadError] = useState(false);
  useEffect(() => {
    const warn = () => setReadError(true);
    const clear = () => setReadError(false);
    window.addEventListener('aevyra-cloud-read-failed', warn);
    window.addEventListener('aevyra-refresh-owned-trips', clear);
    return () => {
      window.removeEventListener('aevyra-cloud-read-failed', warn);
      window.removeEventListener('aevyra-refresh-owned-trips', clear);
    };
  }, []);
  useEffect(() => {
    if (!user) {
      generation.current += 1;
      setSyncError(null);
      setSyncState('idle');
      return;
    }
    const syncableTrips = trips.filter(trip => !trip.isSampleDemo &&
      (trip.cloudOwnerId === user.id || (!trip.cloudOwnerId && guestMeta.ownerAccountId === user.id && trip.id !== 'trip-current-draft')));
    if (syncableTrips.length === 0 && !memories.some(m => !m.tripId && !m.isSampleDemo)) {
      generation.current += 1;
      setSyncError(null);
      setSyncState('idle');
      window.dispatchEvent(new CustomEvent('aevyra-cloud-sync-idle'));
      return;
    }
    const syncKey = `${user.id}:${syncableTrips.map((trip) => `${trip.id}:${trip.revision}`).join('|')}`;
    if (blockedSyncKey.current === syncKey) return;
    if (inFlightRef.current) {
      queuedRef.current = true;
      return;
    }
    const currentGeneration = ++generation.current;
    const requestGeneration = getAuthGeneration();
    const requestUserId = user.id;
    let cancelled = false;
    inFlightRef.current = true;
    setSyncError(null);
    setSyncState('saving');
    window.dispatchEvent(new CustomEvent('aevyra-cloud-sync-start'));
    void (async () => {
      try {
        for (const trip of syncableTrips) {
          if (cancelled || currentGeneration !== generation.current || !isCurrentAccountRequest(requestUserId, requestGeneration)) return;
          const restored = Number(readStorage(prefix + 'aevyra_read_revision:' + trip.id)) === trip.revision;
          const tripResult = restored
            ? await persistAuthenticatedTrip(requestUserId, trip, (id, item, guard) => upsertTripAggregate(id, item, true, guard), () => isCurrentAccountRequest(requestUserId, requestGeneration))
            : await persistAuthenticatedTrip(requestUserId, trip, (id, item, guard) => upsertTripAggregate(id, item, false, guard), () => isCurrentAccountRequest(requestUserId, requestGeneration));
          if (cancelled || !isCurrentAccountRequest(requestUserId, requestGeneration)) return;
          setCloudIds(ids => ids[trip.id] === tripResult.cloudTripId ? ids : {...ids, [trip.id]: tripResult.cloudTripId});
          for (const expense of expenses.filter((entry) => !entry.isSampleDemo && entry.tripId === trip.id)) {
            if (cancelled || !isCurrentAccountRequest(requestUserId, requestGeneration)) return;
            const result = await upsertExpense(tripResult.cloudTripId, expense, () => isCurrentAccountRequest(requestUserId, requestGeneration));
            if (cancelled || !isCurrentAccountRequest(requestUserId, requestGeneration)) return;
            if (!result.ok) throw new Error(`expense sync failed: ${result.error ?? 'Supabase did not confirm persistence.'}`);
          }
          for (const memory of memories.filter((entry) => entry.tripId === trip.id && !entry.isSampleDemo)) {
            if (cancelled || !isCurrentAccountRequest(requestUserId, requestGeneration)) return;
            const result = await upsertMemoryMetadata(requestUserId, tripResult.cloudTripId, memory, () => isCurrentAccountRequest(requestUserId, requestGeneration));
            if (cancelled || !isCurrentAccountRequest(requestUserId, requestGeneration)) return;
            if (!result.ok) throw new Error(`memory sync failed: ${result.error ?? 'Supabase did not confirm persistence.'}`);
          }
        }
        for (const memory of memories.filter((entry) => !entry.tripId && !entry.isSampleDemo)) {
          if (cancelled || !isCurrentAccountRequest(requestUserId, requestGeneration)) return;
          const result = await upsertMemoryMetadata(requestUserId, null, memory, () => isCurrentAccountRequest(requestUserId, requestGeneration));
          if (cancelled || !isCurrentAccountRequest(requestUserId, requestGeneration)) return;
          if (!result.ok) throw new Error(`memory sync failed: ${result.error ?? 'Supabase did not confirm persistence.'}`);
        }
        if (!cancelled && currentGeneration === generation.current && isCurrentAccountRequest(requestUserId, requestGeneration)) {
          window.dispatchEvent(new CustomEvent('aevyra-cloud-sync-complete'));
          setSyncState('saved');
        }
      } catch (error) {
        if (!cancelled && currentGeneration === generation.current && isCurrentAccountRequest(requestUserId, requestGeneration)) {
          const message = error instanceof Error ? error.message : 'Cloud synchronization failed.';
          setSyncError(navigator.onLine ? 'Check your access and reload the latest trip before retrying.' : 'Offline. Reconnect and retry.');
          setSyncState('failed');
          if (message.includes('code=42501') || message.includes('status=403') || message.toLowerCase().includes('permission denied')) {
            blockedSyncKey.current = syncKey;
          }
          window.dispatchEvent(new CustomEvent('aevyra-cloud-sync-error', {detail: {message: 'Cloud save could not be confirmed.'}}));
        }
      } finally {
        inFlightRef.current = false;
        if (queuedRef.current) {
          queuedRef.current = false;
          setSyncTick((value) => value + 1);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [expenses, guestMeta.ownerAccountId, memories, prefix, syncTick, trips, user]);

  useEffect(() => {
    const cloudId = cloudIds[activeTripId];
    if (!user || !cloudId) return;
    const unsubscribe = subscribeToTrip(cloudId, () => {
      window.dispatchEvent(new CustomEvent('aevyra-cloud-trip-changed', {detail: {tripId: activeTripId}}));
    });
    return unsubscribe ?? undefined;
  }, [activeTripId, cloudIds, user]);

  return readError || syncState !== 'idle' ? (
    <div className={`fixed bottom-24 sm:bottom-4 left-4 sm:left-auto right-4 z-50 max-w-sm rounded-xl border px-4 py-3 text-xs text-[var(--text-primary)] shadow-xl ${syncState === 'failed' ? 'border-red-300/50 bg-red-500/10' : 'border-[var(--glass-gold-border)] bg-[var(--surface-elevated)]'}`} role={syncState === 'failed' ? 'alert' : 'status'}>
      {readError && <p>Cloud trips unavailable. Retry from My Trips.</p>}
      {syncState === 'saving' && 'Saving trip to cloud…'}
      {syncState === 'saved' && 'Trip details synced.'}
      {syncState === 'failed' && `Cloud save failed: ${syncError ?? 'Retry by saving again.'}`}
      {syncState === 'failed' && <button type="button" className="min-h-11 px-3 underline" onClick={() => {
        blockedSyncKey.current = null;
        setSyncTick(value => value + 1);
      }}>Retry save</button>}
    </div>
  ) : null;
}
