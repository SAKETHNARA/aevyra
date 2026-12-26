import type {RealtimeChannel} from '@supabase/supabase-js';
import {supabase, supabaseConfigured} from './client';
import type {
  ActivityComment,
  CollaborationRole,
  MemberTravelPreferences,
  PendingItineraryChange,
  PollTopic,
  SharedTripPrivacySettings,
  SuggestionStatus,
  TripChangeHistoryItem,
  TripCollaborator,
  TripInvitation,
  TripPoll,
  TripSuggestion,
} from '../../types';

export interface CloudCollaborationData {
  cloudTripId: string;
  members: TripCollaborator[];
  invitations: TripInvitation[];
  suggestions: TripSuggestion[];
  polls: TripPoll[];
  comments: ActivityComment[];
  pendingChanges: PendingItineraryChange[];
  history: TripChangeHistoryItem[];
  privacy: SharedTripPrivacySettings;
  warnings?: string[];
}
export interface AuthorizedCloudTrip {id: string; trip: import('../../types').TripItinerary}
export async function listAuthorizedCloudTrips(): Promise<CloudResult<AuthorizedCloudTrip[]>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const {data, error} = await supabase.from('trips').select('id,data,local_id,updated_at').order('updated_at', {ascending: false});
  if (error) return fail(error);
  return {ok: true, data: (data ?? []).map((row) => ({id: String(row.id), trip: row.data as import('../../types').TripItinerary}))};
}
export async function loadCloudTripData(localTripId: string): Promise<CloudResult<import('../../types').TripItinerary>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const {data, error} = await supabase.from('trips').select('data').eq('local_id', localTripId).limit(1).maybeSingle();
  return error || !data ? fail(error ?? new Error('Cloud trip is not available to this account.')) : {ok: true, data: data.data as import('../../types').TripItinerary};
}

export interface CloudResult<T> {ok: boolean; data?: T; error?: string}
const fail = <T>(error: unknown): CloudResult<T> => ({ok: false, error: error instanceof Error ? error.message : 'Cloud collaboration request failed.'});
const unavailable = <T>(): CloudResult<T> => ({ok: false, error: 'Supabase collaboration is unavailable.'});
const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'AE';
const role = (value: string): CollaborationRole => value === 'owner' || value === 'editor' ? value : 'viewer';
const defaultPreferences = (memberId: string): MemberTravelPreferences => ({memberId, interests: [], budgetComfortInr: 0, foodPreference: 'No preference', travelPace: 'Balanced', mustVisitAttractions: [], accessibilityNeeds: '', shareBudgetWithGroup: true, shareAccessibilityWithGroup: false});
const defaultPrivacy: SharedTripPrivacySettings = {visibility: 'private', editPolicy: 'owner_only', shareLinkActive: false, shareTokenVersion: 1, viewerCanVote: false, viewerCanSuggest: false, publicPreviewFields: {includeItineraryStops: false, includeHighlights: true, includeSelectedPublicMedia: false}};

function member(row: Record<string, unknown>, tripId: string): TripCollaborator {
  const name = String(row.display_name ?? 'Explorer');
  return {id: String(row.id), tripId, name, contactLabel: typeof row.user_id === 'string' ? row.user_id : (typeof row.email === 'string' ? row.email : undefined), avatarInitials: initials(name), avatarToneIndex: name.length % 5, role: role(String(row.role)), invitationStatus: row.status === 'active' ? 'accepted' : 'pending', participationStatus: row.status === 'active' ? 'active_contributor' : 'invited', joinedAtIso: typeof row.joined_at === 'string' ? row.joined_at : undefined, preferences: defaultPreferences(String(row.id))};
}

export async function loadCloudCollaboration(localTripId: string, userId: string): Promise<CloudResult<CloudCollaborationData>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  try {
    const {data: trip, error: tripError} = await supabase.from('trips').select('id,data').eq('local_id', localTripId).limit(1).maybeSingle();
    if (tripError) return fail(tripError);
    if (!trip) return {ok: false, error: 'This trip is not available to the authenticated account.'};
    const cloudTripId = String(trip.id);
    const [{data: memberRows, error: memberError}, {data: invitationRows, error: invitationError}, {data: suggestionRows, error: suggestionError}, {data: pollRows, error: pollError}, {data: historyRows, error: historyError}, {data: profile, error: profileError}] = await Promise.all([
      supabase.from('trip_members').select('*').eq('trip_id', cloudTripId).eq('status', 'active'),
      supabase.from('trip_invitations').select('*').eq('trip_id', cloudTripId).order('created_at', {ascending: false}),
      supabase.from('trip_suggestions').select('*').eq('trip_id', cloudTripId),
      supabase.from('trip_polls').select('*').eq('trip_id', cloudTripId),
      supabase.from('trip_history').select('*').eq('trip_id', cloudTripId).order('created_at', {ascending: false}),
      supabase.from('profiles').select('display_name').eq('id', userId).maybeSingle(),
    ]);
    const firstError = memberError ?? invitationError ?? historyError ?? profileError;
    if (firstError) return fail(firstError);
    const pollIds = (pollRows ?? []).map((row) => String(row.id));
    const {data: optionRows, error: optionError} = pollIds.length
      ? await supabase.from('trip_poll_options').select('*').eq('trip_id', cloudTripId).in('poll_id', pollIds)
      : {data: [], error: null};
    const warnings = [
      suggestionError ? `Suggestions unavailable: ${suggestionError.message}` : '',
      pollError ? `Polls unavailable: ${pollError.message}` : '',
      optionError ? `Poll options unavailable: ${optionError.message}` : '',
    ].filter(Boolean);
    const profileName = typeof profile?.display_name === 'string' && profile.display_name.trim() ? profile.display_name.trim() : null;
    const members = (memberRows ?? []).map((row) => {
      const mapped = member(row as Record<string, unknown>, cloudTripId);
      return profileName && row.user_id === userId ? {...mapped, name: profileName, avatarInitials: initials(profileName)} : mapped;
    });
    const suggestions = (suggestionRows ?? []).map((row) => ({...(row.data as TripSuggestion), id: String(row.id), tripId: cloudTripId, suggestedByMemberId: String(row.created_by_member_id), status: row.status as SuggestionStatus}));
    const polls = (pollRows ?? []).map((row) => {
      const data = (row.data ?? {}) as Partial<TripPoll>;
      const options = (optionRows ?? []).filter((option) => String(option.poll_id) === String(row.id)).map((option) => ({id: String(option.id), label: String(option.label), subtitle: undefined, voterMemberIds: [], estimatedExpenseInr: undefined}));
      return {...data, id: String(row.id), tripId: cloudTripId, topic: (data.topic ?? 'destination') as PollTopic, question: String(row.question), mode: row.mode === 'multi' ? 'multiple' : 'single', status: row.status as 'open' | 'closed', createdByMemberId: String(row.created_by_member_id), createdAtIso: String(row.created_at), options} as TripPoll;
    });
    const invitations = (invitationRows ?? []).map((row) => ({id: String(row.id), tripId: cloudTripId, email: String(row.email ?? ''), role: role(String(row.role)), status: row.status === 'revoked' || row.status === 'expired' ? 'cancelled' : row.status as 'pending' | 'accepted' | 'cancelled', createdAtIso: String(row.created_at), lastSentAtIso: String(row.created_at), resentCount: 0, prototypeCode: 'secure token link'} as TripInvitation));
    const history = (historyRows ?? []).map((row) => ({...(row.data as TripChangeHistoryItem), id: String(row.id), tripId: cloudTripId, actorMemberId: String(row.actor_member_id), actorName: members.find((m) => m.id === String(row.actor_member_id))?.name ?? 'Trip member', section: row.section as TripChangeHistoryItem['section'], summary: String(row.summary), createdAtIso: String(row.created_at)}));
    const storedPrivacy = (trip.data as {privacy?: SharedTripPrivacySettings} | null)?.privacy;
    return {ok: true, data: {cloudTripId, members, invitations, suggestions, polls, comments: [], pendingChanges: [], history, privacy: {...defaultPrivacy, ...storedPrivacy}, warnings}};
  } catch (error) { return fail(error); }
}

export async function createCloudInvitation(tripId: string, email: string, invitedRole: Exclude<CollaborationRole, 'owner'>): Promise<CloudResult<{id: string; token: string; expiresAt: string}>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll('-', '');
  const {data, error} = await supabase.rpc('create_trip_invitation', {target_trip: tripId, target_user: null, target_email: email.trim().toLowerCase(), raw_token: token, invited_role: invitedRole});
  return error || !data ? fail(error ?? new Error('Invitation was not created.')) : {ok: true, data: {id: String(data), token, expiresAt: new Date(Date.now() + 7 * 86400000).toISOString()}};
}

export async function acceptCloudInvitation(token: string): Promise<CloudResult<string>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const {data, error} = await supabase.rpc('accept_trip_invitation', {raw_token: token});
  return error || !data ? fail(error ?? new Error('Invitation was not accepted.')) : {ok: true, data: String(data)};
}

export async function revokeCloudInvitation(invitationId: string): Promise<CloudResult<null>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const {error} = await supabase.rpc('revoke_trip_invitation', {target_id: invitationId});
  return error ? fail(error) : {ok: true, data: null};
}

export async function changeCloudMemberRole(memberId: string, nextRole: Exclude<CollaborationRole, 'owner'>): Promise<CloudResult<null>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const {error} = await supabase.from('trip_members').update({role: nextRole}).eq('id', memberId);
  return error ? fail(error) : {ok: true, data: null};
}

export async function removeCloudMember(memberId: string): Promise<CloudResult<null>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const {error} = await supabase.from('trip_members').update({status: 'removed', removed_at: new Date().toISOString()}).eq('id', memberId);
  return error ? fail(error) : {ok: true, data: null};
}

export async function createCloudSuggestion(tripId: string, memberId: string, suggestion: TripSuggestion): Promise<CloudResult<string>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const {data, error} = await supabase.from('trip_suggestions').insert({trip_id: tripId, local_id: suggestion.id, created_by_member_id: memberId, status: suggestion.status, data: suggestion}).select('id').single();
  return error || !data ? fail(error ?? new Error('Suggestion was not created.')) : {ok: true, data: String(data.id)};
}

export async function updateCloudSuggestion(suggestionId: string, status: SuggestionStatus, data: TripSuggestion): Promise<CloudResult<null>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const {error} = await supabase.from('trip_suggestions').update({status, data}).eq('id', suggestionId);
  return error ? fail(error) : {ok: true, data: null};
}

export async function createCloudPoll(tripId: string, memberId: string, poll: TripPoll): Promise<CloudResult<string>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const {data, error} = await supabase.from('trip_polls').insert({trip_id: tripId, local_id: poll.id, created_by_member_id: memberId, question: poll.question, mode: poll.mode === 'multiple' ? 'multi' : 'single', status: poll.status, data: poll}).select('id').single();
  if (error || !data) return fail(error ?? new Error('Poll was not created.'));
  const options = poll.options.map((option) => ({trip_id: tripId, poll_id: data.id, local_id: option.id, label: option.label}));
  if (options.length) { const optionResult = await supabase.from('trip_poll_options').insert(options); if (optionResult.error) return fail(optionResult.error); }
  return {ok: true, data: String(data.id)};
}

export async function castCloudVote(tripId: string, pollId: string, optionId: string, memberId: string): Promise<CloudResult<null>> {
  if (!supabaseConfigured || !supabase) return unavailable();
  const {error} = await supabase.rpc('cast_poll_vote', {target_poll: pollId, target_option: optionId, target_member: memberId});
  return error ? fail(error) : {ok: true, data: null};
}

export function subscribeToCloudCollaboration(tripId: string, onChange: () => void): (() => void) | null {
  if (!supabaseConfigured || !supabase) return null;
  const tables = ['trip_members', 'trip_invitations', 'trip_activities', 'trip_days', 'trip_suggestions', 'trip_polls', 'trip_poll_options', 'trip_poll_votes', 'trip_history', 'trip_budgets', 'expenses', 'expense_splits', 'trip_settlements', 'memories'];
  const channel: RealtimeChannel = tables.reduce((current, table) => current.on('postgres_changes', {event: '*', schema: 'public', table, filter: `trip_id=eq.${tripId}`}, onChange), supabase.channel(`authenticated-collaboration:${tripId}`));
  void channel.subscribe();
  return () => { void supabase?.removeChannel(channel); };
}
