import type {RealtimeChannel, SupabaseClient} from '@supabase/supabase-js';
import {supabase, supabaseConfigured} from './client';
import type {ExpenseEntry, MemoryItem, TripItinerary} from '../../types';
import {acceptsExpectedRevision} from './cloudContracts';
export {acceptsExpectedRevision, validateExpenseSplitPayload} from './cloudContracts';

export interface CloudOperationResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  errorCode?: string;
  httpStatus?: number;
}

export interface GuestMigrationPayload {
  guestId: string;
  schemaVersion: number;
  trips: TripItinerary[];
  savedDestinations: unknown[];
  expenses: ExpenseEntry[];
  memories: MemoryItem[];
  journeySessions?: unknown[];
}

export type CloudRequestGuard = () => boolean;

function requestIsCurrent(guard?: CloudRequestGuard): boolean {
  return !guard || guard();
}

function cancelledByAccountSwitch<T>(): CloudOperationResult<T> {
  return {ok: false, error: 'Cloud operation cancelled because the signed-in account changed.', errorCode: 'ACCOUNT_CHANGED'};
}

export async function insertTripWithRetry(
  client: SupabaseClient,
  userId: string,
  trip: TripItinerary,
): Promise<CloudOperationResult<{cloudTripId: string; existingRevision?: number}>> {
  const payload = {
    owner_id: userId,
    local_id: trip.id,
    title: trip.title,
    status: trip.status,
    budget_paise: Math.round(Math.max(0, trip.budgetInr) * 100),
    revision: trip.revision,
    data: {...trip, imageUrl: undefined},
    updated_at: trip.updatedAt,
  };
  const {data: existing, error: existingError} = await client
    .from('trips')
    .select('id,revision')
    .eq('owner_id', userId)
    .eq('local_id', trip.id)
    .maybeSingle();
  if (existingError) return failure(existingError);
  if (existing) return {ok: true, data: {cloudTripId: existing.id as string, existingRevision: existing.revision as number}};

  // Do not chain select() onto INSERT. That becomes INSERT ... RETURNING,
  // which also evaluates the trips SELECT policy before this request can use
  // the AFTER INSERT owner-bootstrap membership trigger.
  const {error: insertError} = await client.from('trips').insert(payload);
  if (insertError && (insertError as {code?: string}).code !== '23505') return failure(insertError);

  const {data: saved, error: savedError} = await client
    .from('trips')
    .select('id,revision')
    .eq('owner_id', userId)
    .eq('local_id', trip.id)
    .maybeSingle();
  if (savedError || !saved) return failure(savedError ?? insertError ?? new Error('Cloud trip was not returned after insert.'));
  return {ok: true, data: {cloudTripId: saved.id as string, existingRevision: saved.revision as number}};
}

async function syncTripActivities(
  client: SupabaseClient,
  cloudTripId: string,
  trip: TripItinerary,
  dayIdByLocalId: Map<string, string>,
): Promise<CloudOperationResult<null>> {
  const {data: existingRows, error: existingError} = await client
    .from('trip_activities')
    .select('id,local_id,day_id,place_id,title,arrival_time,departure_time,data,revision')
    .eq('trip_id', cloudTripId);
  if (existingError) return failure(existingError);
  const existingByLocalId = new Map((existingRows ?? []).map((row) => [String(row.local_id), row as Record<string, unknown>]));

  for (const day of trip.days) {
    const dayId = dayIdByLocalId.get(day.id ?? `${trip.id}_day_${day.dayNumber}`);
    if (!dayId) continue;
    for (const activity of day.activities) {
      const previous = existingByLocalId.get(activity.id);
      const row = {
        trip_id: cloudTripId,
        day_id: dayId,
        local_id: activity.id,
        place_id: activity.placeId ?? null,
        title: activity.title,
        arrival_time: activity.arrivalTime,
        departure_time: activity.departureTime,
        data: activity,
      };
      if (!previous) {
        const {error} = await client.from('trip_activities').insert({...row, revision: 1});
        if (error) return failure(error);
        continue;
      }
      const unchanged = String(previous.day_id) === dayId &&
        (previous.place_id ?? null) === row.place_id &&
        previous.title === row.title &&
        previous.arrival_time === row.arrival_time &&
        previous.departure_time === row.departure_time &&
        JSON.stringify(previous.data) === JSON.stringify(row.data);
      if (unchanged) continue;
      const currentRevision = Number(previous.revision);
      const {data: updated, error} = await client
        .from('trip_activities')
        .update({...row, revision: currentRevision + 1})
        .eq('id', previous.id)
        .eq('revision', currentRevision)
        .select('id')
        .maybeSingle();
      if (error || !updated) return failure(error ?? new Error('Cloud activity revision conflict.'));
    }
  }
  return {ok: true, data: null};
}

function unavailable<T>(): CloudOperationResult<T> {
  return {ok: false, error: 'Supabase is not configured.'};
}

function failure<T>(error: unknown): CloudOperationResult<T> {
  if (error && typeof error === 'object') {
    const detail = error as {message?: unknown; code?: unknown; status?: unknown; statusCode?: unknown};
    const message = typeof detail.message === 'string' ? detail.message : 'Cloud operation failed.';
    const code = typeof detail.code === 'string' ? detail.code : undefined;
    const status = typeof detail.status === 'number' ? detail.status : typeof detail.statusCode === 'number' ? detail.statusCode : undefined;
    const suffix = [code ? `code=${code}` : '', status ? `status=${status}` : ''].filter(Boolean).join(', ');
    return {ok: false, error: suffix ? `${message} (${suffix})` : message, errorCode: code, httpStatus: status};
  }
  return {ok: false, error: error instanceof Error ? error.message : 'Cloud operation failed.'};
}

export async function listCloudTrips(userId: string): Promise<CloudOperationResult<TripItinerary[]>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const {data, error} = await supabase
    .from('trips')
    .select('id,owner_id,local_id,title,status,budget_paise,revision,data,created_at,updated_at')
    .eq('owner_id', userId)
    .order('updated_at', {ascending: false});
  if (error) return failure(error);
  return {ok: true, data: (data ?? []).filter(row => row.owner_id === userId && row.data?.id === row.local_id && Array.isArray(row.data.days))
    .map(row => ({...row.data, id: row.local_id, cloudOwnerId: userId, revision: row.revision,
      title: row.title, status: row.status, budgetInr: row.budget_paise / 100} as TripItinerary))};
}

export async function upsertTripAggregate(
  userId: string,
  trip: TripItinerary,
  restoredReadOnly = false,
  guard?: CloudRequestGuard,
): Promise<CloudOperationResult<{cloudTripId: string}>> {
  if (trip.cloudOwnerId && trip.cloudOwnerId !== userId) return failure(new Error('Trip owner mismatch.'));
  if (!supabaseConfigured || !supabase) return unavailable();
  if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
  try {
    const {data: existingTrip, error: existingTripError} = await supabase
      .from('trips')
      .select('id,revision,data')
      .eq('owner_id', userId)
      .eq('local_id', trip.id)
      .maybeSingle();
    if (existingTripError) return failure(existingTripError);
    if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
    if (restoredReadOnly) {
      if (!existingTrip || existingTrip.revision !== trip.revision || existingTrip.data?.updatedAt !== trip.updatedAt) {
        return failure(new Error('Cloud snapshot changed or was deleted.'));
      }
      return {ok: true, data: {cloudTripId: existingTrip.id}};
    }
    let tripRow: {id: string};
    if (existingTrip && (trip.revision < existingTrip.revision ||
        (trip.revision === existingTrip.revision && existingTrip.data?.updatedAt !== trip.updatedAt))) {
      return failure(new Error('Cloud trip changed. Review the latest version before saving.'));
    }
    if (existingTrip && trip.revision === (existingTrip.revision as number)) {
      // An equal revision is already represented by the authoritative JSON
      // snapshot. Do not issue child writes under that revision: repair work
      // belongs to the next revision-controlled transaction, not a replay.
      // The legacy update_trip_snapshot RPC remains the narrow snapshot-only
      // primitive for callers that do not submit normalized child payloads.
      return {ok: true, data: {cloudTripId: existingTrip.id as string}};
    } else if (existingTrip) {
      if (!acceptsExpectedRevision(existingTrip.revision as number, existingTrip.revision as number, trip.revision)) return failure(new Error('Cloud trip revision was stale or skipped.'));
      if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
      const {data: savedTrip, error: tripError} = await supabase.rpc('reconcile_trip_snapshot', {
        target_trip: existingTrip.id,
        expected_revision: existingTrip.revision,
        next_title: trip.title,
        next_status: trip.status,
        next_budget_paise: Math.round(Math.max(0, trip.budgetInr) * 100),
        next_data: {...trip, imageUrl: undefined},
        next_updated_at: trip.updatedAt,
        next_days: trip.days.map((day) => ({local_id: day.id ?? `${trip.id}_day_${day.dayNumber}`, day_number: day.dayNumber, date_iso: day.dateIso ?? null, title: day.title, destination_name: day.destinationName, locked: Boolean(day.locked)})),
        next_activities: trip.days.flatMap((day) => day.activities.map((activity) => ({local_id: activity.id, day_local_id: day.id ?? `${trip.id}_day_${day.dayNumber}`, place_id: activity.placeId ?? null, title: activity.title, arrival_time: activity.arrivalTime, departure_time: activity.departureTime, data: activity}))),
      });
      if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
      if (tripError || !savedTrip) return failure(tripError ?? new Error('Cloud trip revision was stale.'));
      tripRow = {id: savedTrip as string};
    } else {
      const inserted = await insertTripWithRetry(supabase, userId, trip);
      if (!inserted.ok || !inserted.data) return inserted;
      if (inserted.data.existingRevision !== undefined && trip.revision < inserted.data.existingRevision) {
        return failure(new Error('Newer cloud trip exists.'));
      }
      if (inserted.data.existingRevision !== undefined && trip.revision > inserted.data.existingRevision) {
        if (!acceptsExpectedRevision(inserted.data.existingRevision, inserted.data.existingRevision, trip.revision)) return failure(new Error('Cloud trip revision was stale or skipped.'));
        if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
        const {data: savedRetry, error: updateError} = await supabase.rpc('reconcile_trip_snapshot', {
          target_trip: inserted.data.cloudTripId,
          expected_revision: inserted.data.existingRevision,
          next_title: trip.title,
          next_status: trip.status,
          next_budget_paise: Math.round(Math.max(0, trip.budgetInr) * 100),
          next_data: {...trip, imageUrl: undefined},
          next_updated_at: trip.updatedAt,
          next_days: trip.days.map((day) => ({local_id: day.id ?? `${trip.id}_day_${day.dayNumber}`, day_number: day.dayNumber, date_iso: day.dateIso ?? null, title: day.title, destination_name: day.destinationName, locked: Boolean(day.locked)})),
          next_activities: trip.days.flatMap((day) => day.activities.map((activity) => ({local_id: activity.id, day_local_id: day.id ?? `${trip.id}_day_${day.dayNumber}`, place_id: activity.placeId ?? null, title: activity.title, arrival_time: activity.arrivalTime, departure_time: activity.departureTime, data: activity}))),
        });
        if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
        if (updateError || !savedRetry) return failure(updateError ?? new Error('Cloud trip revision was stale.'));
        tripRow = {id: savedRetry as string};
      } else {
        tripRow = {id: inserted.data.cloudTripId};
      }
    }

    const {data: ownerMembership, error: ownerMembershipError} = await supabase
      .from('trip_members')
      .select('id')
      .eq('trip_id', tripRow.id)
      .eq('user_id', userId)
      .eq('role', 'owner')
      .eq('status', 'active')
      .maybeSingle();
    if (ownerMembershipError || !ownerMembership) {
      return failure(ownerMembershipError ?? new Error('Cloud trip was saved without a canonical owner membership.'));
    }
    if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();

    const dayRows = trip.days.map((day) => ({
      trip_id: tripRow.id,
      local_id: day.id ?? `${trip.id}_day_${day.dayNumber}`,
      day_number: day.dayNumber,
      date_iso: day.dateIso ?? null,
      title: day.title,
      destination_name: day.destinationName,
      locked: Boolean(day.locked),
    }));
    if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
    if (dayRows.length > 0) {
      const {error: dayError} = await supabase.from('trip_days').upsert(dayRows, {onConflict: 'trip_id,local_id'});
      if (dayError) return failure(dayError);
    }

    const {data: cloudDays, error: daysError} = await supabase
      .from('trip_days')
      .select('id,local_id')
      .eq('trip_id', tripRow.id);
    if (daysError) return failure(daysError);
    if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
    const dayIdByLocalId = new Map((cloudDays ?? []).map((day) => [day.local_id as string, day.id as string]));
    const activityResult = await syncTripActivities(supabase, tripRow.id, trip, dayIdByLocalId);
    if (!activityResult.ok) return {ok: false, error: activityResult.error, errorCode: activityResult.errorCode, httpStatus: activityResult.httpStatus};
    if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();

    const memberRows = trip.members.filter((member) => member.role !== 'organizer').map((member) => ({
      trip_id: tripRow.id,
      local_id: member.id,
      user_id: member.role === 'organizer' ? userId : null,
      display_name: member.name,
      role: member.role === 'organizer' ? 'owner' : 'viewer',
      status: 'active',
    }));
    if (memberRows.length > 0) {
      const {error: memberError} = await supabase.from('trip_members').upsert(memberRows, {onConflict: 'trip_id,local_id', ignoreDuplicates: true});
      if (memberError) return failure(memberError);
    }
    return {ok: true, data: {cloudTripId: tripRow.id}};
  } catch (error) {
    return failure(error);
  }
}

export async function upsertExpense(
  cloudTripId: string,
  expense: ExpenseEntry,
  guard?: CloudRequestGuard,
): Promise<CloudOperationResult<{cloudExpenseId: string}>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
  let payerQuery = supabase
    .from('trip_members')
    .select('id')
    .eq('trip_id', cloudTripId);
  payerQuery = expense.paidByMemberId ? payerQuery.eq('local_id', expense.paidByMemberId) : payerQuery.eq('role', 'owner');
  const {data: payer, error: payerError} = await payerQuery.maybeSingle();
  if (payerError || !payer) return failure(payerError ?? new Error('Historical payer is not a cloud trip member.'));
  if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
  const amountPaise = Math.round(Math.max(0, expense.amountInr) * 100);
  const {data, error} = await supabase.rpc('replace_expense', {
    target_trip: cloudTripId,
    expense_local_id: expense.id,
    payer_member: payer.id,
    expense_amount: amountPaise,
    expense_data: expense,
    splits: [{member_id: payer.id, share_paise: amountPaise}],
  });
  if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
  return error || !data ? failure(error ?? new Error('Cloud expense was not returned after save.')) : {ok: true, data: {cloudExpenseId: data as string}};
}

export async function deleteCloudExpense(
  cloudTripId: string,
  cloudExpenseId: string,
): Promise<CloudOperationResult<null>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const {error} = await supabase.rpc('delete_expense', {target_trip: cloudTripId, target_expense: cloudExpenseId});
  return error ? failure(error) : {ok: true, data: null};
}

function isMissingRpcError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const detail = error as {code?: unknown; status?: unknown; statusCode?: unknown; message?: unknown};
  const code = typeof detail.code === 'string' ? detail.code : '';
  const status = typeof detail.status === 'number' ? detail.status : typeof detail.statusCode === 'number' ? detail.statusCode : undefined;
  const message = typeof detail.message === 'string' ? detail.message.toLowerCase() : '';
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    status === 404 ||
    (message.includes('delete_trip_by_local_id') && (message.includes('not found') || message.includes('does not exist')))
  );
}

export function isMissingCloudRpcResult(result: Pick<CloudOperationResult<unknown>, 'errorCode' | 'httpStatus' | 'error'>): boolean {
  if (result.errorCode === 'PGRST202' || result.errorCode === '42883' || result.httpStatus === 404) return true;
  const msg = (result.error ?? '').toLowerCase();
  return msg.includes('delete_trip_by_local_id') && (msg.includes('not found') || msg.includes('does not exist'));
}

export async function deleteCloudTripByLocalId(localTripId: string): Promise<CloudOperationResult<null>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const {error} = await supabase.rpc('delete_trip_by_local_id', {target_local_id: localTripId});
  if (!error) return {ok: true, data: null};
  if (isMissingRpcError(error)) {
    const {error: directError} = await supabase.from('trips').delete().eq('local_id', localTripId);
    if (!directError) return {ok: true, data: null};
  }
  return failure(error);
}

export async function leaveCloudTripByLocalId(localTripId: string): Promise<CloudOperationResult<null>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const {error} = await supabase.rpc('leave_trip_by_local_id', {target_local_id: localTripId});
  return error ? failure(error) : {ok: true, data: null};
}

export async function upsertMemoryMetadata(
  userId: string,
  cloudTripId: string | null,
  memory: MemoryItem,
  guard?: CloudRequestGuard,
): Promise<CloudOperationResult<{cloudMemoryId: string}>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
  let uploaderMemberId: string | null = null;
  if (cloudTripId) {
    const {data: uploader, error: uploaderError} = await supabase
      .from('trip_members')
      .select('id')
      .eq('trip_id', cloudTripId)
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle();
    if (uploaderError || !uploader) return failure(uploaderError ?? new Error('Authenticated uploader is not an active trip member.'));
    uploaderMemberId = uploader.id as string;
  }
  if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
  const {data, error} = await supabase
    .from('memories')
    .upsert(
      {
        trip_id: cloudTripId,
        owner_id: cloudTripId ? null : userId,
        local_id: memory.id,
        uploader_member_id: uploaderMemberId,
        media_type: memory.mediaType,
        media_reference: memory.imageUrl?.startsWith('data:') ? null : memory.imageUrl ?? null,
        data: {...memory, imageUrl: memory.imageUrl?.startsWith('data:') ? undefined : memory.imageUrl},
      },
      {onConflict: cloudTripId ? 'trip_id,local_id' : 'owner_id,local_id'},
    )
    .select('id')
    .single();
  if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
  return error || !data ? failure(error ?? new Error('Cloud memory was not returned after save.')) : {ok: true, data: {cloudMemoryId: data.id}};
}

export async function migrateGuestData(
  userId: string,
  payload: GuestMigrationPayload,
  guard?: CloudRequestGuard,
): Promise<CloudOperationResult<{migratedTripCount: number}>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
  const {data: existing, error: existingError} = await supabase
    .from('guest_migrations')
    .select('status')
    .eq('user_id', userId)
    .eq('guest_id', payload.guestId)
    .maybeSingle();
  if (existingError) return failure(existingError);
  if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
  if (existing?.status === 'completed') return {ok: true, data: {migratedTripCount: payload.trips.length}};

  const {error: migrationError} = await supabase.from('guest_migrations').upsert(
    {user_id: userId, guest_id: payload.guestId, schema_version: payload.schemaVersion, status: 'started'},
    {onConflict: 'user_id,guest_id'},
  );
  if (migrationError) return failure(migrationError);

  let migrated = 0;
  try {
    for (const trip of payload.trips) {
      if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
      const result = await upsertTripAggregate(userId, trip, false, guard);
      if (!result.ok) throw new Error(result.error);
      const cloudTripId = result.data?.cloudTripId;
      if (!cloudTripId) throw new Error('Migration did not return a cloud trip identifier.');
      for (const expense of payload.expenses.filter((entry) => !entry.isSampleDemo && entry.tripId === trip.id)) {
        const expenseResult = await upsertExpense(cloudTripId, expense, guard);
        if (!expenseResult.ok) throw new Error(expenseResult.error);
      }
      for (const memory of payload.memories.filter((entry) => entry.tripId === trip.id)) {
        const memoryResult = await upsertMemoryMetadata(userId, cloudTripId, memory, guard);
        if (!memoryResult.ok) throw new Error(memoryResult.error);
      }
      migrated += 1;
    }
    for (const memory of payload.memories.filter((entry) => !entry.tripId)) {
      const memoryResult = await upsertMemoryMetadata(userId, null, memory, guard);
      if (!memoryResult.ok) throw new Error(memoryResult.error);
    }
    if (payload.savedDestinations.length > 0) {
      if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
      const {error: savedError} = await supabase.from('saved_destinations').upsert(
        payload.savedDestinations.map((item) => ({user_id: userId, local_id: String((item as {id?: string}).id ?? crypto.randomUUID()), data: item})),
        {onConflict: 'user_id,local_id'},
      );
      if (savedError) throw savedError;
    }
    const {error: completeError} = await supabase
      .from('guest_migrations')
      .update({status: 'completed', completed_at: new Date().toISOString(), migrated_counts: {trips: migrated}})
      .eq('user_id', userId)
      .eq('guest_id', payload.guestId);
    if (!requestIsCurrent(guard)) return cancelledByAccountSwitch();
    if (completeError) return failure(completeError);
    return {ok: true, data: {migratedTripCount: migrated}};
  } catch (error) {
    await supabase
      .from('guest_migrations')
      .update({status: 'partial', migrated_counts: {trips: migrated}, error_message: error instanceof Error ? error.message : 'Migration failed.'})
      .eq('user_id', userId)
      .eq('guest_id', payload.guestId);
    return failure(error);
  }
}

export function subscribeToTrip(
  tripId: string,
  onChange: () => void,
): (() => void) | null {
  if (!supabaseConfigured || !supabase) return null;
  let channel: RealtimeChannel | null = supabase
    .channel(`trip:${tripId}`)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'trips', filter: `id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'trip_days', filter: `trip_id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'trip_activities', filter: `trip_id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'trip_members', filter: `trip_id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'trip_invitations', filter: `trip_id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'expenses', filter: `trip_id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'expense_splits', filter: `trip_id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'trip_budgets', filter: `trip_id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'trip_polls', filter: `trip_id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'trip_poll_options', filter: `trip_id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'trip_poll_votes', filter: `trip_id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'trip_suggestions', filter: `trip_id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'trip_history', filter: `trip_id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'journey_sessions', filter: `trip_id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'memories', filter: `trip_id=eq.${tripId}`}, onChange)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'trip_settlements', filter: `trip_id=eq.${tripId}`}, onChange)
    .subscribe();
  return () => {
    if (channel) void supabase?.removeChannel(channel);
    channel = null;
  };
}
