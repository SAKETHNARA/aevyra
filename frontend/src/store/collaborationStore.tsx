import {useWorkspaceScope} from './workspaceScope';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {useItineraryStops} from './itineraryStore';
import {readStorage, writeStorage} from './storage';
import {
  getRolePermissionMatrix,
} from '../services/supabase/collaborationContracts';
import {computeDepartureTime} from '../services/itinerary/schedulingAssistant';
import {useAuth} from './authStore';
import {castCloudVote, changeCloudMemberRole, createCloudInvitation, createCloudPoll, createCloudSuggestion, listAuthorizedCloudTrips, loadCloudCollaboration, removeCloudMember, revokeCloudInvitation, subscribeToCloudCollaboration} from '../services/supabase/cloudCollaborationRepository';
import type {
  ActivityComment,
  CollaborationRole,
  GuestSyncMetadata,
  HistorySection,
  MemberPermissionMatrix,
  MemberTravelPreferences,
  PendingChangeKind,
  PendingItineraryChange,
  PollTopic,
  SharedMemoryPermissionConfig,
  SharedTripPrivacySettings,
  SuggestionCategory,
  SuggestionStatus,
  TripChangeHistoryItem,
  TripCollaborator,
  TripCollaborationWorkspace,
  TripInvitation,
  TripMemberRecord,
  TripItinerary,
  TripPoll,
  TripSuggestion,
} from '../types';

const COLLAB_STORAGE_KEY = 'aevyra_collaboration_workspace_v1';

/**
 * Projects accepted collaboration members into the itinerary's active-member
 * contract without touching historical expense, vote or memory references.
 */
export function collaborationMembersToTripMembers(
  members: TripCollaborator[],
): TripMemberRecord[] {
  const seen = new Set<string>();
  return members
    .filter((member) => member.invitationStatus === 'accepted' && member.name.trim())
    .filter((member) => {
      if (seen.has(member.id)) return false;
      seen.add(member.id);
      return true;
    })
    .map((member) => ({
      id: member.id,
      name: member.name.trim(),
      role: member.role === 'owner' ? 'organizer' : 'companion',
    }));
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AE';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function makeCode(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash).toString(36).toUpperCase().slice(0, 8);
}

/**
 * Pure builder creating a clean, stable-ID local prototype collaboration workspace for any TripItinerary.
 */
export function buildInitialWorkspaceForTrip(
  trip: TripItinerary,
  guestMeta: GuestSyncMetadata,
): TripCollaborationWorkspace {
  const nowIso = new Date().toISOString();
  const baseMembers =
    trip.members && trip.members.length > 0
      ? trip.members
      : [{id: `${trip.id}_owner`, name: 'You (Trip Owner)', role: 'organizer' as const}];

  const defaultInterestsByIdx = [
    ['Heritage & Architecture', 'Mountains & Passes', 'Photography'],
    ['Local Culinary', 'Mountains & Passes', 'Slow Walks'],
    ['Photography', 'Lakes & Coastline', 'Local Culinary'],
    ['Tea & Coffee Estates', 'Slow Walks', 'Heritage & Architecture'],
  ];
  const defaultPaces: Array<'Relaxed' | 'Balanced' | 'Fast-paced'> = [
    'Balanced',
    'Relaxed',
    'Fast-paced',
    'Balanced',
  ];
  const defaultFoods = [
    'Local Regional & Vegetarian',
    'Vegetarian Only',
    'Regional Non-Veg & Street Food',
    'Balanced Regional',
  ];

  const firstActivity = trip.days[0]?.activities[0];
  const secondActivity = trip.days[0]?.activities[1] ?? trip.days[1]?.activities[0];

  const members: TripCollaborator[] = baseMembers.map((m, idx) => {
    const role: CollaborationRole =
      idx === 0 || m.role === 'organizer'
        ? 'owner'
        : idx === 1
          ? 'editor'
          : 'viewer';
    const stableId = m.id || `${trip.id}_mem_${idx + 1}`;
    const baseBudget = Math.max(8000, Math.round(trip.budgetInr / Math.max(1, trip.travellers)));
    const memberBudget =
      idx === 0 ? baseBudget : idx === 1 ? Math.round(baseBudget * 1.15) : Math.round(baseBudget * 0.85);

    return {
      id: stableId,
      tripId: trip.id,
      name: m.name,
      contactLabel: idx === 0 ? 'owner@prototype.local' : undefined,
      avatarInitials: getInitials(m.name),
      avatarToneIndex: idx % 5,
      role,
      invitationStatus: 'accepted',
      participationStatus: role === 'viewer' ? 'observing' : 'active_contributor',
      joinedAtIso: trip.createdAt || nowIso,
      preferences: {
        memberId: stableId,
        interests:
          idx === 0 && trip.interests.length > 0
            ? trip.interests
            : defaultInterestsByIdx[idx % defaultInterestsByIdx.length],
        budgetComfortInr: memberBudget,
        foodPreference: idx === 0 && trip.foodPreference ? trip.foodPreference : defaultFoods[idx % defaultFoods.length],
        travelPace: defaultPaces[idx % defaultPaces.length],
        mustVisitAttractions: firstActivity ? [firstActivity.title] : trip.destinations.slice(0, 1),
        accessibilityNeeds: idx === 2 ? 'Prefer minimal steep staircases' : 'None',
        shareBudgetWithGroup: idx !== 2,
        shareAccessibilityWithGroup: idx === 2,
      },
    };
  });

  // If a trip only has 1 member, add 1 invited demo companion so users can test group voting immediately
  if (members.length === 1 && trip.isSampleDemo) {
    const editorId = `${trip.id}_mem_editor_demo`;
    members.push({
      id: editorId,
      tripId: trip.id,
      name: 'Rohan Kulkarni',
      avatarInitials: 'RK',
      avatarToneIndex: 1,
      role: 'editor',
      invitationStatus: 'accepted',
      participationStatus: 'active_contributor',
      joinedAtIso: nowIso,
      preferences: {
        memberId: editorId,
        interests: ['Local Culinary', 'Photography', 'Mountains & Passes'],
        budgetComfortInr: Math.round(trip.budgetInr * 0.6),
        foodPreference: 'Local Street Food & Cafe Trails',
        travelPace: 'Relaxed',
        mustVisitAttractions: secondActivity ? [secondActivity.title] : [],
        accessibilityNeeds: 'None',
        shareBudgetWithGroup: true,
        shareAccessibilityWithGroup: false,
      },
    });
  }

  const owner = members[0];
  const editor = members.find((m) => m.role === 'editor') ?? owner;
  const primaryDest = trip.destinations[0] || trip.title;

  const invitations: TripInvitation[] = trip.isSampleDemo
    ? [
        {
          id: `${trip.id}_inv_demo_1`,
          tripId: trip.id,
          email: 'meera.iyer@example.com',
          role: 'viewer',
          status: 'pending',
          createdAtIso: nowIso,
          lastSentAtIso: nowIso,
          resentCount: 0,
          prototypeCode: makeCode(`${trip.id}:meera`),
        },
      ]
    : [];

  const suggestions: TripSuggestion[] = trip.isSampleDemo
    ? [
        {
          id: `${trip.id}_sug_1`,
          tripId: trip.id,
          category: 'restaurant',
          placeName: `Heritage Courtyard Dining · ${primaryDest}`,
          locationLabel: `${primaryDest}, India`,
          suggestedByMemberId: editor.id,
          reason: 'Great regional vegetarian thali and sunset seating close to Day 1 stops.',
          estimatedExpenseInr: 1400,
          preferredDayNumber: 1,
          status: 'pending',
          createdAtIso: nowIso,
        },
        {
          id: `${trip.id}_sug_2`,
          tripId: trip.id,
          category: 'attraction',
          placeName: `Golden Hour Ridge Viewpoint · ${primaryDest}`,
          locationLabel: `${primaryDest}, India`,
          suggestedByMemberId: owner.id,
          reason: 'Quiet scenic panorama with easy walking trail for photography.',
          estimatedExpenseInr: 300,
          preferredDayNumber: Math.min(2, Math.max(1, trip.days.length)),
          status: 'sent_to_poll',
          createdAtIso: nowIso,
          linkedPollId: `${trip.id}_poll_1`,
        },
      ]
    : [];

  const polls: TripPoll[] = trip.isSampleDemo
    ? [
        {
          id: `${trip.id}_poll_1`,
          tripId: trip.id,
          topic: 'hotel',
          question: 'Which stay style should we choose?',
          mode: 'single',
          status: 'open',
          createdByMemberId: owner.id,
          createdAtIso: nowIso,
          options: [
            {
              id: `${trip.id}_opt_1`,
              label: `Boutique Heritage Homestay (${primaryDest})`,
              subtitle: 'Quiet courtyard · Regional breakfast included (Demo estimate)',
              estimatedExpenseInr: 4200,
              voterMemberIds: [owner.id],
            },
            {
              id: `${trip.id}_opt_2`,
              label: `Scenic Valley View Resort (${primaryDest})`,
              subtitle: 'Panoramic balconies · Easy cab access (Demo estimate)',
              estimatedExpenseInr: 6500,
              voterMemberIds: editor.id !== owner.id ? [editor.id] : [],
            },
            {
              id: `${trip.id}_opt_3`,
              label: `Central Eco-Lodge (${primaryDest})`,
              subtitle: 'Budget-friendly · Walkable to markets (Demo estimate)',
              estimatedExpenseInr: 2600,
              voterMemberIds: [],
            },
          ],
        },
        {
          id: `${trip.id}_poll_2`,
          tripId: trip.id,
          topic: 'transport',
          question: 'Which transport option should we use?',
          mode: 'multiple',
          status: 'open',
          createdByMemberId: editor.id,
          createdAtIso: nowIso,
          options: [
            {
              id: `${trip.id}_topt_1`,
              label: 'Overnight Express Train + Local Cab',
              subtitle: 'Lower cost · Restful arrival',
              voterMemberIds: [owner.id],
            },
            {
              id: `${trip.id}_topt_2`,
              label: 'Shared Self-Drive SUV / Tempo Traveller',
              subtitle: 'Flexible scenic stops along the way',
              voterMemberIds: editor.id !== owner.id ? [editor.id] : [],
            },
          ],
        },
      ]
    : [];

  const comments: ActivityComment[] =
    trip.isSampleDemo && firstActivity
      ? [
          {
            id: `${trip.id}_cmt_1`,
            tripId: trip.id,
            activityId: firstActivity.id,
            authorMemberId: editor.id,
            body: 'Let us arrive 15 minutes early here for softer morning light and smaller queues.',
            createdAtIso: nowIso,
          },
        ]
      : [];

  const pendingChanges: PendingItineraryChange[] =
    trip.isSampleDemo && firstActivity
      ? [
          {
            id: `${trip.id}_chg_1`,
            tripId: trip.id,
            kind: 'update_time',
            title: `Shift ${firstActivity.title} to 08:30`,
            summary: 'Moving the opening stop earlier leaves an unhurried lunch window before afternoon transit.',
            proposedByMemberId: editor.id,
            targetDayNumber: 1,
            targetActivityId: firstActivity.id,
            proposedArrivalTime: '08:30',
            proposedDurationMinutes: firstActivity.durationMinutes,
            status: 'pending',
            createdAtIso: nowIso,
          },
        ]
      : [];

  const history: TripChangeHistoryItem[] = [
    {
      id: `${trip.id}_hist_1`,
      tripId: trip.id,
      actorMemberId: owner.id,
      actorName: owner.name,
      section: 'members',
      summary: `Initialized local collaboration workspace for ${trip.title} (Prototype Mode).`,
      createdAtIso: nowIso,
      revisionRef: trip.revision,
    },
  ];

  return {
    tripId: trip.id,
    activeSimulatedMemberId: owner.id,
    members,
    invitations,
    suggestions,
    polls,
    comments,
    pendingChanges,
    history,
    privacy: {
      visibility: 'private',
      editPolicy: 'editors_only',
      shareLinkActive: false,
      shareTokenVersion: 1,
      viewerCanVote: true,
      viewerCanSuggest: true,
      publicPreviewFields: {
        includeItineraryStops: true,
        includeHighlights: true,
        includeSelectedPublicMedia: false,
      },
    },
    memoryPermissions: {
      galleryAccess: 'invited_members_only',
      allowMemberContributions: true,
      uploaderCanDeleteOwn: true,
      ownerCanDeleteAny: true,
      publicMemoryIds: [],
      uploaderByMemoryId: {},
    },
    lastEditedByMemberId: owner.id,
    lastEditedAtIso: nowIso,
    guestMeta,
  };
}

function readStoredWorkspaces(prefix: string): Record<string, TripCollaborationWorkspace> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = readStorage(prefix + COLLAB_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, TripCollaborationWorkspace>;
  } catch {
    return {};
  }
}

export interface CollaborationActionFeedback {
  ok: boolean;
  message: string;
}

interface CollaborationContextValue {
  getWorkspace: (tripId: string) => TripCollaborationWorkspace;
  getSimulatedActor: (tripId: string) => TripCollaborator;
  getActorPermissions: (tripId: string) => MemberPermissionMatrix;
  setSimulatedActor: (tripId: string, memberId: string) => void;
  // Invitations & Members
  inviteMemberByEmail: (
    tripId: string,
    email: string,
    role: CollaborationRole,
  ) => CollaborationActionFeedback;
  resendInvitation: (tripId: string, invitationId: string) => CollaborationActionFeedback;
  cancelInvitation: (tripId: string, invitationId: string) => CollaborationActionFeedback;
  simulateAcceptInvitation: (tripId: string, invitationId: string) => CollaborationActionFeedback;
  updateMemberRole: (
    tripId: string,
    memberId: string,
    role: CollaborationRole,
  ) => CollaborationActionFeedback;
  removeMember: (tripId: string, memberId: string) => CollaborationActionFeedback;
  // Suggestions
  addSuggestion: (
    tripId: string,
    input: {
      category: SuggestionCategory;
      placeName: string;
      locationLabel: string;
      reason: string;
      estimatedExpenseInr: number;
      preferredDayNumber: number;
      targetActivityId?: string;
    },
  ) => CollaborationActionFeedback;
  reviewSuggestion: (
    tripId: string,
    suggestionId: string,
    decision: Exclude<SuggestionStatus, 'pending'>,
    opts?: {alsoAddToItinerary?: boolean},
  ) => CollaborationActionFeedback;
  // Polls & Voting
  createPoll: (
    tripId: string,
    input: {
      topic: PollTopic;
      question: string;
      mode: 'single' | 'multiple';
      deadlineIso?: string;
      options: Array<{label: string; subtitle?: string; estimatedExpenseInr?: number}>;
    },
  ) => CollaborationActionFeedback;
  castVote: (tripId: string, pollId: string, optionId: string) => CollaborationActionFeedback;
  togglePollStatus: (tripId: string, pollId: string) => CollaborationActionFeedback;
  resolvePollTie: (
    tripId: string,
    pollId: string,
    winningOptionId: string,
    note?: string,
  ) => CollaborationActionFeedback;
  // Collaborative Itinerary & Comments
  addActivityComment: (
    tripId: string,
    activityId: string,
    body: string,
  ) => CollaborationActionFeedback;
  deleteActivityComment: (tripId: string, commentId: string) => CollaborationActionFeedback;
  proposeItineraryChange: (
    tripId: string,
    input: {
      kind: PendingChangeKind;
      title: string;
      summary: string;
      targetDayNumber: number;
      targetActivityId?: string;
      proposedArrivalTime?: string;
      proposedDurationMinutes?: number;
      estimatedExpenseInr?: number;
    },
  ) => CollaborationActionFeedback;
  resolvePendingChange: (
    tripId: string,
    changeId: string,
    decision: 'approved' | 'rejected',
  ) => CollaborationActionFeedback;
  // Group Preferences
  updateMemberPreferences: (
    tripId: string,
    memberId: string,
    patch: Partial<MemberTravelPreferences>,
  ) => CollaborationActionFeedback;
  // Privacy & Shared Memories Permissions
  updatePrivacySettings: (
    tripId: string,
    patch: Partial<SharedTripPrivacySettings>,
  ) => CollaborationActionFeedback;
  revokeShareLink: (tripId: string) => CollaborationActionFeedback;
  regenerateShareLink: (tripId: string) => CollaborationActionFeedback;
  updateMemoryPermissions: (
    tripId: string,
    patch: Partial<SharedMemoryPermissionConfig>,
  ) => CollaborationActionFeedback;
  toggleMemoryPublicShare: (tripId: string, memoryId: string) => CollaborationActionFeedback;
  registerMemoryUploader: (tripId: string, memoryId: string, uploaderMemberId?: string) => void;
  canSimulatedActorDeleteMemory: (tripId: string, memoryId: string) => boolean;
  isAuthenticatedCloudTrip: (tripId: string) => boolean;
  cloudLoading: boolean;
  cloudError: string | null;
  cloudCatalogLoading: boolean;
  authorizedCloudTrips: TripItinerary[];
}

const CollaborationContext = createContext<CollaborationContextValue | null>(null);

export function CollaborationProvider({children}: {children: React.ReactNode}) {
  const prefix = useWorkspaceScope();
  const {trips, guestMeta, addManualActivityToDay, updateActivityInDay, updateTripMeta} =
    useItineraryStops();
  const {user} = useAuth();
  const [workspaces, setWorkspaces] = useState<Record<string, TripCollaborationWorkspace>>(() =>
    readStoredWorkspaces(prefix),
  );
  const [cloudWorkspaces, setCloudWorkspaces] = useState<Record<string, TripCollaborationWorkspace>>({});
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudCatalogLoading, setCloudCatalogLoading] = useState(false);
  const [authorizedCloudTrips, setAuthorizedCloudTrips] = useState<TripItinerary[]>([]);
  const [cloudRefreshVersion, setCloudRefreshVersion] = useState(0);

  useEffect(() => {
    const onSyncStart = () => setCloudLoading(true);
    const onSyncComplete = () => setCloudRefreshVersion((version) => version + 1);
    const onSyncError = () => setCloudLoading(false);
    window.addEventListener('aevyra-cloud-sync-start', onSyncStart);
    window.addEventListener('aevyra-cloud-sync-complete', onSyncComplete);
    window.addEventListener('aevyra-cloud-sync-error', onSyncError);
    return () => {
      window.removeEventListener('aevyra-cloud-sync-start', onSyncStart);
      window.removeEventListener('aevyra-cloud-sync-complete', onSyncComplete);
      window.removeEventListener('aevyra-cloud-sync-error', onSyncError);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setAuthorizedCloudTrips([]);
      setCloudCatalogLoading(false);
      return;
    }
    setCloudCatalogLoading(true);
    void listAuthorizedCloudTrips().then((result) => {
      if (result.ok && result.data) {
        setAuthorizedCloudTrips(result.data.map((entry) => entry.trip));
        setCloudError(null);
      } else {
        setCloudError(result.error ?? 'Authorized trips could not be loaded.');
      }
      setCloudCatalogLoading(false);
    });
  }, [cloudRefreshVersion, user]);

  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setCloudWorkspaces({});
      setCloudError(null);
      setCloudLoading(false);
      return;
    }
    setCloudLoading(true);
    setCloudError(null);
    const cloudInputs = Array.from(new Map([...trips, ...authorizedCloudTrips].map((trip) => [trip.id, trip])).values());
    const syncPending = cloudInputs.some((trip) => trip.cloudOwnerId === user.id || guestMeta.ownerAccountId === user.id);
    void Promise.all(cloudInputs.map(async (trip) => ({tripId: trip.id, result: await loadCloudCollaboration(trip.id, user.id)})))
      .then((results) => {
        if (cancelled) return;
        const next: Record<string, TripCollaborationWorkspace> = {};
        const errors: string[] = [];
        for (const entry of results) {
          if (entry.result.ok && entry.result.data) {
            const cloud = entry.result.data;
            next[entry.tripId] = {
              tripId: entry.tripId,
              activeSimulatedMemberId: cloud.members.find((member) => member.contactLabel === user.id)?.id ?? cloud.members.find((member) => member.role === 'owner')?.id ?? cloud.members[0]?.id ?? '',
              members: cloud.members,
              invitations: cloud.invitations,
              suggestions: cloud.suggestions,
              polls: cloud.polls,
              comments: cloud.comments,
              pendingChanges: cloud.pendingChanges,
              history: cloud.history,
              privacy: cloud.privacy,
              memoryPermissions: {galleryAccess: 'invited_members_only', allowMemberContributions: true, uploaderCanDeleteOwn: true, ownerCanDeleteAny: true, publicMemoryIds: [], uploaderByMemoryId: {}},
              lastEditedByMemberId: cloud.members[0]?.id ?? '',
              lastEditedAtIso: new Date().toISOString(),
              guestMeta,
              cloudWarnings: cloud.warnings,
            };
          } else if (entry.result.error && !entry.result.error.includes('not available')) errors.push(entry.result.error);
        }
        setCloudWorkspaces(next);
        setCloudError(errors[0] ?? null);
        setCloudLoading(syncPending && Object.keys(next).length === 0);
      })
      .catch((error: unknown) => { if (!cancelled) { setCloudError(error instanceof Error ? error.message : 'Cloud collaboration could not be loaded.'); setCloudLoading(false); } });
    return () => { cancelled = true; };
  }, [authorizedCloudTrips, cloudRefreshVersion, guestMeta, trips, user]);

  useEffect(() => {
    if (!user) return undefined;
    const unsubscribers = Object.values(cloudWorkspaces).map((workspace) => subscribeToCloudCollaboration(workspace.tripId, () => {
      const trip = [...trips, ...authorizedCloudTrips].find((item) => item.id === workspace.tripId);
      if (!trip) return;
      void loadCloudCollaboration(trip.id, user.id).then((result) => {
        if (!result.ok || !result.data) return;
        setCloudWorkspaces((current) => ({...current, [trip.id]: {...current[trip.id], members: result.data!.members, invitations: result.data!.invitations, suggestions: result.data!.suggestions, polls: result.data!.polls, history: result.data!.history, privacy: result.data!.privacy}}));
      });
    })).filter((unsubscriber): unsubscriber is () => void => Boolean(unsubscriber));
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [authorizedCloudTrips, cloudWorkspaces, trips, user]);

  // Persist to localStorage
  useEffect(() => {
    try {
      writeStorage(prefix + COLLAB_STORAGE_KEY, JSON.stringify(workspaces));
    } catch {
      // ignore storage quota errors
    }
  }, [workspaces]);

  // Keep the itinerary's active-member view aligned with persisted collaboration
  // membership. Historical expenses, votes and memories retain their own IDs.
  useEffect(() => {
    for (const [tripId, workspace] of Object.entries(workspaces)) {
      const trip = trips.find((candidate) => candidate.id === tripId);
      if (!trip) continue;
      const nextMembers = collaborationMembersToTripMembers(workspace.members);
      const currentSignature = trip.members
        .map((member) => `${member.id}:${member.name}:${member.role}`)
        .join('|');
      const nextSignature = nextMembers
        .map((member) => `${member.id}:${member.name}:${member.role}`)
        .join('|');
      if (currentSignature !== nextSignature) {
        updateTripMeta(tripId, {members: nextMembers});
      }
    }
  }, [trips, updateTripMeta, workspaces]);

  // Ensure every trip in itineraryStore has a hydrated workspace entry
  const getWorkspace = useCallback(
    (tripId: string): TripCollaborationWorkspace => {
      const cloudWorkspace = cloudWorkspaces[tripId];
      if (cloudWorkspace) return cloudWorkspace;
      const existing = workspaces[tripId];
      if (existing) return existing;
      const trip = trips.find((t) => t.id === tripId);
      if (trip) {
        return buildInitialWorkspaceForTrip(trip, guestMeta);
      }
      // Safe fallback if trips array is momentarily empty
      const nowIso = new Date().toISOString();
      const ownerId = 'owner_local';
      return {
        tripId,
        activeSimulatedMemberId: ownerId,
        members: [
          {
            id: ownerId,
            tripId,
            name: 'Guest Explorer',
            avatarInitials: 'GE',
            avatarToneIndex: 0,
            role: 'owner',
            invitationStatus: 'accepted',
            participationStatus: 'active_contributor',
            joinedAtIso: nowIso,
            preferences: {
              memberId: ownerId,
              interests: ['Mountains & Passes'],
              budgetComfortInr: 20000,
              foodPreference: 'Local Regional',
              travelPace: 'Balanced',
              mustVisitAttractions: [],
              accessibilityNeeds: 'None',
              shareBudgetWithGroup: true,
              shareAccessibilityWithGroup: false,
            },
          },
        ],
        invitations: [],
        suggestions: [],
        polls: [],
        comments: [],
        pendingChanges: [],
        history: [],
        privacy: {
          visibility: 'private',
          editPolicy: 'editors_only',
          shareLinkActive: false,
          shareTokenVersion: 1,
          viewerCanVote: true,
          viewerCanSuggest: true,
          publicPreviewFields: {
            includeItineraryStops: true,
            includeHighlights: true,
            includeSelectedPublicMedia: false,
          },
        },
        memoryPermissions: {
          galleryAccess: 'invited_members_only',
          allowMemberContributions: true,
          uploaderCanDeleteOwn: true,
          ownerCanDeleteAny: true,
          publicMemoryIds: [],
          uploaderByMemoryId: {},
        },
        lastEditedByMemberId: ownerId,
        lastEditedAtIso: nowIso,
        guestMeta,
      };
    },
    [cloudWorkspaces, guestMeta, trips, workspaces],
  );

  const mutateWorkspace = useCallback(
    (
      tripId: string,
      updater: (
        ws: TripCollaborationWorkspace,
        actor: TripCollaborator,
      ) => {
        next: TripCollaborationWorkspace;
        historySection?: HistorySection;
        historySummary?: string;
      },
    ) => {
      setWorkspaces((prev) => {
        const trip = trips.find((t) => t.id === tripId);
        const current =
          prev[tripId] ?? (trip ? buildInitialWorkspaceForTrip(trip, guestMeta) : getWorkspace(tripId));
        const actor =
          current.members.find((m) => m.id === current.activeSimulatedMemberId) ??
          current.members[0];
        const res = updater(current, actor);
        const nowIso = new Date().toISOString();
        const nextHistory =
          res.historySection && res.historySummary
            ? [
                {
                  id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  tripId,
                  actorMemberId: actor.id,
                  actorName: actor.name,
                  section: res.historySection,
                  summary: res.historySummary,
                  createdAtIso: nowIso,
                  revisionRef: trip?.revision,
                },
                ...res.next.history,
              ].slice(0, 60)
            : res.next.history;

        return {
          ...prev,
          [tripId]: {
            ...res.next,
            history: nextHistory,
            lastEditedByMemberId: actor.id,
            lastEditedAtIso: nowIso,
          },
        };
      });
    },
    [getWorkspace, guestMeta, trips],
  );

  const getSimulatedActor = useCallback(
    (tripId: string): TripCollaborator => {
      const ws = getWorkspace(tripId);
      if (cloudWorkspaces[tripId] && user) {
        return ws.members.find((member) => member.id && member.name && member.tripId === ws.members[0]?.tripId && member.role && member.id === ws.activeSimulatedMemberId) ?? ws.members[0];
      }
      return ws.members.find((m) => m.id === ws.activeSimulatedMemberId) ?? ws.members[0];
    },
    [cloudWorkspaces, getWorkspace, user],
  );

  const getActorPermissions = useCallback(
    (tripId: string): MemberPermissionMatrix => {
      const ws = getWorkspace(tripId);
      const actor = user && cloudWorkspaces[tripId]
        ? ws.members.find((member) => member.id === user.id || member.contactLabel === user.email) ?? ws.members[0]
        : ws.members.find((m) => m.id === ws.activeSimulatedMemberId) ?? ws.members[0];
      return getRolePermissionMatrix(actor.role, ws.privacy, ws.memoryPermissions);
    },
    [cloudWorkspaces, getWorkspace, user],
  );

  const setSimulatedActor = useCallback(
    (tripId: string, memberId: string) => {
      if (cloudWorkspaces[tripId]) return;
      setWorkspaces((prev) => {
        const trip = trips.find((t) => t.id === tripId);
        const current =
          prev[tripId] ?? (trip ? buildInitialWorkspaceForTrip(trip, guestMeta) : getWorkspace(tripId));
        if (!current.members.some((m) => m.id === memberId)) return prev;
        return {
          ...prev,
          [tripId]: {
            ...current,
            activeSimulatedMemberId: memberId,
          },
        };
      });
    },
    [cloudWorkspaces, getWorkspace, guestMeta, trips],
  );

  const inviteMemberByEmail = useCallback(
    (tripId: string, email: string, role: CollaborationRole): CollaborationActionFeedback => {
      const perms = getActorPermissions(tripId);
      if (!perms.canInviteRemoveMembers) {
        return {ok: false, message: 'Only the Trip Owner can invite members.'};
      }
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return {ok: false, message: 'Enter a valid email address.'};
      }
      const ws = getWorkspace(tripId);
      if (cloudWorkspaces[tripId] && user) {
        if (role === 'owner') return {ok: false, message: 'New invitations may only grant Editor or Viewer access.'};
        const cloudTripId = ws.members[0]?.tripId;
        if (!cloudTripId) return {ok: false, message: 'Cloud trip identity is unavailable.'};
        void createCloudInvitation(cloudTripId, cleanEmail, role).then((result) => {
          if (!result.ok || !result.data) { setCloudError(result.error ?? 'Invitation was not created.'); return; }
          const origin = typeof window !== 'undefined' ? window.location.origin : '';
          window.dispatchEvent(new CustomEvent('aevyra-cloud-invitation-created', {detail: {url: `${origin}/trips/${encodeURIComponent(tripId)}/collaborate?invite_token=${encodeURIComponent(result.data.token)}`, expiresAt: result.data.expiresAt}}));
          void loadCloudCollaboration(tripId, user.id).then((loaded) => { if (loaded.ok && loaded.data) setCloudWorkspaces((current) => ({...current, [tripId]: {...current[tripId], invitations: loaded.data!.invitations}})); });
        });
        return {ok: true, message: `Secure invitation is being created for ${cleanEmail}.`};
      }
      if (ws.members.some((m) => m.contactLabel?.toLowerCase() === cleanEmail)) {
        return {ok: false, message: 'This email already belongs to an active member of this trip.'};
      }
      if (
        ws.invitations.some((inv) => inv.email.toLowerCase() === cleanEmail && inv.status === 'pending')
      ) {
        return {ok: false, message: 'A pending prototype invitation already exists for this email.'};
      }

      const nowIso = new Date().toISOString();
      const newInvite: TripInvitation = {
        id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tripId,
        email: cleanEmail,
        role,
        status: 'pending',
        createdAtIso: nowIso,
        lastSentAtIso: nowIso,
        resentCount: 0,
        prototypeCode: makeCode(`${tripId}:${cleanEmail}:${nowIso}`),
      };

      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          invitations: [newInvite, ...cur.invitations],
        },
        historySection: 'members',
        historySummary: `Created prototype invitation for ${cleanEmail} as ${role}.`,
      }));
      return {ok: true, message: `Prototype invitation queued for ${cleanEmail} (${role}).`};
    },
    [cloudWorkspaces, getActorPermissions, getWorkspace, mutateWorkspace, user],
  );

  const resendInvitation = useCallback(
    (tripId: string, invitationId: string): CollaborationActionFeedback => {
      if (!getActorPermissions(tripId).canInviteRemoveMembers) {
        return {ok: false, message: 'Only the Trip Owner can resend invitations.'};
      }
      const ws = getWorkspace(tripId);
      const target = ws.invitations.find((i) => i.id === invitationId);
      if (!target || target.status !== 'pending') {
        return {ok: false, message: 'Only pending invitations can be resent.'};
      }
      const nowIso = new Date().toISOString();
      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          invitations: cur.invitations.map((inv) =>
            inv.id === invitationId && inv.status === 'pending'
              ? {...inv, lastSentAtIso: nowIso, resentCount: inv.resentCount + 1}
              : inv,
          ),
        },
        historySection: 'members',
        historySummary: `Resent prototype invite to ${target.email}.`,
      }));
      return {ok: true, message: 'Prototype invitation timestamp refreshed.'};
    },
    [getActorPermissions, getWorkspace, mutateWorkspace],
  );

  const cancelInvitation = useCallback(
    (tripId: string, invitationId: string): CollaborationActionFeedback => {
      if (!getActorPermissions(tripId).canInviteRemoveMembers) {
        return {ok: false, message: 'Only the Trip Owner can cancel invitations.'};
      }
      const ws = getWorkspace(tripId);
      const target = ws.invitations.find((i) => i.id === invitationId);
      if (!target || target.status !== 'pending') {
        return {ok: false, message: 'Only pending invitations can be cancelled.'};
      }
      if (cloudWorkspaces[tripId]) {
        void revokeCloudInvitation(invitationId).then((result) => { if (!result.ok) setCloudError(result.error ?? 'Invitation could not be revoked.'); });
        return {ok: true, message: 'Invitation revocation submitted to Supabase.'};
      }
      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          invitations: cur.invitations.map((inv) =>
            inv.id === invitationId && inv.status === 'pending'
              ? {...inv, status: 'cancelled'}
              : inv,
          ),
        },
        historySection: 'members',
        historySummary: `Cancelled prototype invitation for ${target.email}.`,
      }));
      return {ok: true, message: 'Invitation cancelled.'};
    },
    [cloudWorkspaces, getActorPermissions, getWorkspace, mutateWorkspace],
  );

  const simulateAcceptInvitation = useCallback(
    (tripId: string, invitationId: string): CollaborationActionFeedback => {
      if (cloudWorkspaces[tripId]) return {ok: false, message: 'Cloud invitations must be accepted by the invited authenticated account using its secure invitation link.'};
      const ws = getWorkspace(tripId);
      const invite = ws.invitations.find((i) => i.id === invitationId && i.status === 'pending');
      if (!invite) return {ok: false, message: 'Pending invitation not found.'};
      if (ws.members.some((m) => m.contactLabel?.toLowerCase() === invite.email.toLowerCase())) {
        return {ok: false, message: 'This invitee is already a member of this trip.'};
      }

      const rawName = invite.email.split('@')[0].replace(/[._-]+/g, ' ');
      const displayName = rawName
        .split(' ')
        .filter(Boolean)
        .map((w) => w[0].toUpperCase() + w.slice(1))
        .join(' ');
      const newMemberId = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const nowIso = new Date().toISOString();

      const collaborator: TripCollaborator = {
        id: newMemberId,
        tripId,
        name: displayName || 'Invited Traveller',
        contactLabel: invite.email,
        avatarInitials: getInitials(displayName || 'IT'),
        avatarToneIndex: ws.members.length % 5,
        role: invite.role,
        invitationStatus: 'accepted',
        participationStatus: invite.role === 'viewer' ? 'observing' : 'active_contributor',
        joinedAtIso: nowIso,
        preferences: {
          memberId: newMemberId,
          interests: ['Local Culinary', 'Slow Walks'],
          budgetComfortInr: 18000,
          foodPreference: 'Local Regional',
          travelPace: 'Balanced',
          mustVisitAttractions: [],
          accessibilityNeeds: 'None',
          shareBudgetWithGroup: false,
          shareAccessibilityWithGroup: false,
        },
      };

      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          members: [...cur.members, collaborator],
          invitations: cur.invitations.map((i) =>
            i.id === invitationId ? {...i, status: 'accepted'} : i,
          ),
        },
        historySection: 'members',
        historySummary: `${collaborator.name} accepted prototype invite as ${collaborator.role}.`,
      }));
      updateTripMeta(tripId, {members: collaborationMembersToTripMembers([...ws.members, collaborator])});
      return {ok: true, message: `${collaborator.name} added to local trip members (${invite.role}).`};
    },
    [cloudWorkspaces, getWorkspace, mutateWorkspace, updateTripMeta],
  );

  const updateMemberRole = useCallback(
    (tripId: string, memberId: string, role: CollaborationRole): CollaborationActionFeedback => {
      if (!getActorPermissions(tripId).canManagePermissions) {
        return {ok: false, message: 'Only the Trip Owner can modify member roles.'};
      }
      const ws = getWorkspace(tripId);
      const owners = ws.members.filter((m) => m.role === 'owner');
      const target = ws.members.find((m) => m.id === memberId);
      if (!target) return {ok: false, message: 'Member not found.'};
      if (target.role === 'owner' && role !== 'owner' && owners.length <= 1) {
        return {ok: false, message: 'A trip must retain at least one Owner.'};
      }
      if (cloudWorkspaces[tripId]) {
        if (role === 'owner') return {ok: false, message: 'Ownership cannot be reassigned from the collaboration UI.'};
        void changeCloudMemberRole(memberId, role).then((result) => { if (!result.ok) setCloudError(result.error ?? 'Role change was rejected by Supabase.'); });
        return {ok: true, message: `${target.name}'s ${role} role change was submitted to Supabase.`};
      }

      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          members: cur.members.map((m) =>
            m.id === memberId
              ? {
                  ...m,
                  role,
                  participationStatus: role === 'viewer' ? 'observing' : 'active_contributor',
                }
              : m,
          ),
        },
        historySection: 'members',
        historySummary: `Updated ${target.name}'s role to ${role}.`,
      }));
      updateTripMeta(
        tripId,
        {members: collaborationMembersToTripMembers(ws.members.map((m) => (m.id === memberId ? {...m, role} : m)))},
      );
      return {ok: true, message: `${target.name} is now ${role}.`};
    },
    [cloudWorkspaces, getActorPermissions, getWorkspace, mutateWorkspace, updateTripMeta],
  );

  const removeMember = useCallback(
    (tripId: string, memberId: string): CollaborationActionFeedback => {
      if (!getActorPermissions(tripId).canInviteRemoveMembers) {
        return {ok: false, message: 'Only the Trip Owner can remove members.'};
      }
      const ws = getWorkspace(tripId);
      const target = ws.members.find((m) => m.id === memberId);
      if (!target) return {ok: false, message: 'Member not found.'};
      if (target.role === 'owner' && ws.members.filter((m) => m.role === 'owner').length <= 1) {
        return {ok: false, message: 'Cannot remove the sole Trip Owner.'};
      }
      if (cloudWorkspaces[tripId]) {
        void removeCloudMember(memberId).then((result) => { if (!result.ok) setCloudError(result.error ?? 'Member removal was rejected by Supabase.'); });
        return {ok: true, message: `${target.name} removal was submitted to Supabase. Historical records are preserved.`};
      }

      mutateWorkspace(tripId, (cur) => {
        const remaining = cur.members.filter((m) => m.id !== memberId);
        // Strip removed member's votes from open polls so active percentages remain accurate
        const cleanedPolls = cur.polls.map((poll) =>
          poll.status === 'open'
            ? {
                ...poll,
                options: poll.options.map((opt) => ({
                  ...opt,
                  voterMemberIds: opt.voterMemberIds.filter((id) => id !== memberId),
                })),
              }
            : poll,
        );
        return {
          next: {
            ...cur,
            members: remaining,
            polls: cleanedPolls,
            activeSimulatedMemberId:
              cur.activeSimulatedMemberId === memberId
                ? remaining[0]?.id ?? cur.activeSimulatedMemberId
                : cur.activeSimulatedMemberId,
          },
          historySection: 'members',
          historySummary: `Removed ${target.name} from the trip.`,
        };
      });
      updateTripMeta(
        tripId,
        {members: collaborationMembersToTripMembers(ws.members.filter((m) => m.id !== memberId))},
      );
      return {ok: true, message: `${target.name} removed from trip.`};
    },
    [cloudWorkspaces, getActorPermissions, getWorkspace, mutateWorkspace, updateTripMeta],
  );

  const addSuggestion = useCallback(
    (
      tripId: string,
      input: {
        category: SuggestionCategory;
        placeName: string;
        locationLabel: string;
        reason: string;
        estimatedExpenseInr: number;
        preferredDayNumber: number;
        targetActivityId?: string;
      },
    ): CollaborationActionFeedback => {
      if (!getActorPermissions(tripId).canSuggestChanges) {
        return {
          ok: false,
          message: 'Your current role is not permitted to suggest changes for this trip.',
        };
      }
      if (!input.placeName.trim()) {
        return {ok: false, message: 'Enter a place or schedule suggestion title.'};
      }
      const actor = getSimulatedActor(tripId);
      const newSug: TripSuggestion = {
        id: `sug_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tripId,
        category: input.category,
        placeName: input.placeName.trim(),
        locationLabel: input.locationLabel.trim() || 'India',
        suggestedByMemberId: actor.id,
        reason: input.reason.trim() || 'Suggested for group review.',
        estimatedExpenseInr: Math.max(0, Math.round(input.estimatedExpenseInr || 0)),
        preferredDayNumber: Math.max(1, Math.round(input.preferredDayNumber || 1)),
        targetActivityId: input.targetActivityId,
        status: 'pending',
        createdAtIso: new Date().toISOString(),
      };

      if (cloudWorkspaces[tripId]) {
        const cloudTripId = getWorkspace(tripId).members[0]?.tripId;
        if (!cloudTripId) return {ok: false, message: 'Cloud trip identity is unavailable.'};
        void createCloudSuggestion(cloudTripId, actor.id, newSug).then((result) => { if (!result.ok) setCloudError(result.error ?? 'Suggestion was rejected by Supabase.'); });
        return {ok: true, message: `Suggestion "${newSug.placeName}" was submitted to Supabase.`};
      }

      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          suggestions: [newSug, ...cur.suggestions],
        },
        historySection: 'suggestion',
        historySummary: `Suggested ${newSug.category.replace('_', ' ')}: ${newSug.placeName} (Day ${newSug.preferredDayNumber}).`,
      }));
      return {ok: true, message: `Added suggestion "${newSug.placeName}".`};
    },
    [cloudWorkspaces, getActorPermissions, getSimulatedActor, getWorkspace, mutateWorkspace],
  );

  const reviewSuggestion = useCallback(
    (
      tripId: string,
      suggestionId: string,
      decision: Exclude<SuggestionStatus, 'pending'>,
      opts?: {alsoAddToItinerary?: boolean},
    ): CollaborationActionFeedback => {
      if (cloudWorkspaces[tripId]) return {ok: false, message: 'Cloud suggestion review requires the incremental collaboration RPC contract; no local fallback was used.'};
      const perms = getActorPermissions(tripId);
      if (!perms.canEditItinerary && decision !== 'sent_to_poll') {
        return {ok: false, message: 'Only Owners or permitted Editors can approve or reject suggestions.'};
      }
      if (decision === 'sent_to_poll' && !perms.canVoteInPolls && !perms.canEditItinerary) {
        return {ok: false, message: 'Your role cannot create group polls.'};
      }

      const ws = getWorkspace(tripId);
      const sug = ws.suggestions.find((s) => s.id === suggestionId);
      if (!sug) return {ok: false, message: 'Suggestion not found.'};
      if (sug.status === 'approved' || sug.status === 'rejected') {
        return {ok: false, message: `Suggestion "${sug.placeName}" has already been ${sug.status}.`};
      }
      if (decision === 'sent_to_poll' && sug.status === 'sent_to_poll') {
        return {ok: false, message: `Suggestion "${sug.placeName}" already has an active group poll.`};
      }
      const actor = getSimulatedActor(tripId);
      const nowIso = new Date().toISOString();

      let createdPoll: TripPoll | null = null;
      if (decision === 'sent_to_poll') {
        const topicMap: Record<SuggestionCategory, PollTopic> = {
          destination: 'destination',
          attraction: 'attraction',
          restaurant: 'dining',
          hotel: 'hotel',
          activity: 'attraction',
          schedule_change: 'dates',
        };
        const questionMap: Record<SuggestionCategory, string> = {
          destination: `Should we add ${sug.placeName} to our destinations?`,
          attraction: `Which attraction should we add for Day ${sug.preferredDayNumber}?`,
          restaurant: `Where should we eat on Day ${sug.preferredDayNumber}?`,
          hotel: `Which hotel should we choose?`,
          activity: `Should we add ${sug.placeName} on Day ${sug.preferredDayNumber}?`,
          schedule_change: `Should we apply schedule change: ${sug.placeName}?`,
        };
        createdPoll = {
          id: `poll_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tripId,
          topic: topicMap[sug.category],
          question: questionMap[sug.category],
          mode: 'single',
          status: 'open',
          createdByMemberId: actor.id,
          createdAtIso: nowIso,
          options: [
            {
              id: `opt_${Date.now()}_yes`,
              label: `Add "${sug.placeName}" (Day ${sug.preferredDayNumber})`,
              subtitle: sug.reason,
              estimatedExpenseInr: sug.estimatedExpenseInr,
              voterMemberIds: [sug.suggestedByMemberId],
              linkedSuggestionId: sug.id,
            },
            {
              id: `opt_${Date.now()}_alt`,
              label: 'Keep current schedule without this stop',
              subtitle: 'Preserve existing timing and budget',
              voterMemberIds: [],
            },
          ],
        };
      }

      if (decision === 'approved' && opts?.alsoAddToItinerary) {
        const trip = trips.find((t) => t.id === tripId);
        if (trip) {
          const dayNum = Math.min(Math.max(1, sug.preferredDayNumber), Math.max(1, trip.days.length));
          const fallbackCoords = trip.days[0]?.activities[0]?.coordinates ?? {lat: 20.5937, lng: 78.9629};
          addManualActivityToDay(tripId, dayNum, {
            title: sug.placeName,
            location: sug.locationLabel,
            arrivalTime: '15:00',
            departureTime: computeDepartureTime('15:00', 90),
            durationMinutes: 90,
            estimatedExpenseInr: sug.estimatedExpenseInr,
            category: sug.category === 'restaurant' ? 'Local Food' : 'Group Suggestion',
            notes: `Approved from group suggestion: ${sug.reason}`,
            priority: 'normal',
            activityKind: sug.category === 'restaurant' ? 'meal' : 'attraction',
            travelDataSource: 'unavailable',
            coordinates: fallbackCoords,
          });
        }
      }

      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          suggestions: cur.suggestions.map((s) =>
            s.id === suggestionId
              ? {
                  ...s,
                  status: decision,
                  reviewedByMemberId: actor.id,
                  reviewedAtIso: nowIso,
                  linkedPollId: createdPoll ? createdPoll.id : s.linkedPollId,
                }
              : s,
          ),
          polls: createdPoll ? [createdPoll, ...cur.polls] : cur.polls,
        },
        historySection: 'suggestion',
        historySummary:
          decision === 'sent_to_poll'
            ? `Converted suggestion "${sug.placeName}" into a group poll.`
            : decision === 'approved'
              ? `Approved suggestion "${sug.placeName}"${opts?.alsoAddToItinerary ? ' and added it to the itinerary' : ''}.`
              : `Rejected suggestion "${sug.placeName}".`,
      }));

      return {
        ok: true,
        message:
          decision === 'sent_to_poll'
            ? `Created a group vote for "${sug.placeName}".`
            : decision === 'approved'
              ? `Approved "${sug.placeName}"${opts?.alsoAddToItinerary ? ' and added to Day ' + sug.preferredDayNumber : ''}.`
              : `Marked "${sug.placeName}" as rejected.`,
      };
    },
    [
      addManualActivityToDay,
      getActorPermissions,
      getSimulatedActor,
      getWorkspace,
      mutateWorkspace,
      trips,
    ],
  );

  const createPoll = useCallback(
    (
      tripId: string,
      input: {
        topic: PollTopic;
        question: string;
        mode: 'single' | 'multiple';
        deadlineIso?: string;
        options: Array<{label: string; subtitle?: string; estimatedExpenseInr?: number}>;
      },
    ): CollaborationActionFeedback => {
      const perms = getActorPermissions(tripId);
      if (!perms.canEditItinerary && !perms.canSuggestChanges) {
        return {ok: false, message: 'Your current role cannot create new polls.'};
      }
      const cleanOpts = input.options.filter((o) => o.label.trim().length > 0);
      if (!input.question.trim() || cleanOpts.length < 2) {
        return {ok: false, message: 'Provide a poll question and at least 2 options.'};
      }
      let validDeadlineIso: string | undefined;
      if (input.deadlineIso) {
        const parsedMs = Date.parse(input.deadlineIso);
        if (!Number.isFinite(parsedMs)) {
          return {ok: false, message: 'Enter a valid deadline date and time.'};
        }
        if (parsedMs <= Date.now()) {
          return {ok: false, message: 'Poll deadline must be set in the future.'};
        }
        validDeadlineIso = new Date(parsedMs).toISOString();
      }
      const actor = getSimulatedActor(tripId);
      const nowIso = new Date().toISOString();
      const poll: TripPoll = {
        id: `poll_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tripId,
        topic: input.topic,
        question: input.question.trim(),
        mode: input.mode,
        status: 'open',
        deadlineIso: validDeadlineIso,
        createdByMemberId: actor.id,
        createdAtIso: nowIso,
        options: cleanOpts.map((o, idx) => ({
          id: `opt_${Date.now()}_${idx}`,
          label: o.label.trim(),
          subtitle: o.subtitle?.trim() || undefined,
          estimatedExpenseInr:
            typeof o.estimatedExpenseInr === 'number' && o.estimatedExpenseInr > 0
              ? o.estimatedExpenseInr
              : undefined,
          voterMemberIds: [],
        })),
      };

      if (cloudWorkspaces[tripId]) {
        const cloudTripId = getWorkspace(tripId).members[0]?.tripId;
        if (!cloudTripId) return {ok: false, message: 'Cloud trip identity is unavailable.'};
        void createCloudPoll(cloudTripId, actor.id, poll).then((result) => { if (!result.ok) setCloudError(result.error ?? 'Poll was rejected by Supabase.'); });
        return {ok: true, message: 'Group poll was submitted to Supabase.'};
      }

      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          polls: [poll, ...cur.polls],
        },
        historySection: 'poll',
        historySummary: `Opened ${poll.mode}-choice poll: "${poll.question}".`,
      }));
      return {ok: true, message: 'Group poll created.'};
    },
    [cloudWorkspaces, getActorPermissions, getSimulatedActor, getWorkspace, mutateWorkspace],
  );

  const castVote = useCallback(
    (tripId: string, pollId: string, optionId: string): CollaborationActionFeedback => {
      if (!getActorPermissions(tripId).canVoteInPolls) {
        return {ok: false, message: 'Viewers are currently not allowed to vote on this trip.'};
      }
      const ws = getWorkspace(tripId);
      const poll = ws.polls.find((p) => p.id === pollId);
      if (!poll) return {ok: false, message: 'Poll not found.'};
      if (poll.status === 'closed') {
        return {ok: false, message: 'This poll is closed.'};
      }
      if (poll.deadlineIso && Date.parse(poll.deadlineIso) < Date.now()) {
        return {ok: false, message: 'This poll has passed its deadline.'};
      }

      const actor = getSimulatedActor(tripId);
      const chosenOpt = poll.options.find((o) => o.id === optionId);
      if (!chosenOpt) return {ok: false, message: 'Poll option not found.'};

      if (cloudWorkspaces[tripId]) {
        void castCloudVote(poll.tripId, pollId, optionId, actor.id).then((result) => { if (!result.ok) setCloudError(result.error ?? 'Vote was rejected by Supabase.'); });
        return {ok: true, message: 'Vote submitted to Supabase.'};
      }

      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          polls: cur.polls.map((p) => {
            if (p.id !== pollId) return p;
            return {
              ...p,
              tieResolutionOptionId: undefined,
              tieResolutionNote: undefined,
              options: p.options.map((opt) => {
                const alreadyVoted = opt.voterMemberIds.includes(actor.id);
                if (p.mode === 'single') {
                  if (opt.id === optionId) {
                    // Prevent duplicate votes; clicking already-voted option toggles off cleanly
                    const nextVoters = alreadyVoted
                      ? opt.voterMemberIds.filter((id) => id !== actor.id)
                      : Array.from(new Set([...opt.voterMemberIds, actor.id]));
                    return {...opt, voterMemberIds: nextVoters};
                  }
                  return {
                    ...opt,
                    voterMemberIds: opt.voterMemberIds.filter((id) => id !== actor.id),
                  };
                }
                // Multiple choice: toggle this option only, preventing duplicates
                if (opt.id !== optionId) return opt;
                return {
                  ...opt,
                  voterMemberIds: alreadyVoted
                    ? opt.voterMemberIds.filter((id) => id !== actor.id)
                    : Array.from(new Set([...opt.voterMemberIds, actor.id])),
                };
              }),
            };
          }),
        },
        historySection: 'poll',
        historySummary: `${actor.name} voted on "${poll.question}" (${chosenOpt.label}).`,
      }));
      return {ok: true, message: `Recorded vote as ${actor.name}.`};
    },
    [cloudWorkspaces, getActorPermissions, getSimulatedActor, getWorkspace, mutateWorkspace],
  );

  const togglePollStatus = useCallback(
    (tripId: string, pollId: string): CollaborationActionFeedback => {
      if (cloudWorkspaces[tripId]) return {ok: false, message: 'Cloud poll status changes require the incremental collaboration RPC contract; no local fallback was used.'};
      if (!getActorPermissions(tripId).canEditItinerary) {
        return {ok: false, message: 'Only Owners or permitted Editors can open or close polls.'};
      }
      const ws = getWorkspace(tripId);
      const poll = ws.polls.find((p) => p.id === pollId);
      if (!poll) return {ok: false, message: 'Poll not found.'};
      const isExpired = Boolean(
        poll.deadlineIso && Number.isFinite(Date.parse(poll.deadlineIso)) && Date.parse(poll.deadlineIso) < Date.now(),
      );
      const effectivelyClosed = poll.status === 'closed' || isExpired;
      const nextStatus: 'open' | 'closed' = effectivelyClosed ? 'open' : 'closed';

      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          polls: cur.polls.map((p) =>
            p.id === pollId
              ? {
                  ...p,
                  status: nextStatus,
                  deadlineIso: nextStatus === 'open' && isExpired ? undefined : p.deadlineIso,
                }
              : p,
          ),
        },
        historySection: 'poll',
        historySummary: `${nextStatus === 'closed' ? 'Closed' : 'Reopened'} poll "${poll.question}".`,
      }));
      return {
        ok: true,
        message:
          nextStatus === 'open' && isExpired
            ? 'Poll reopened and expired deadline cleared.'
            : `Poll ${nextStatus}.`,
      };
    },
    [getActorPermissions, getWorkspace, mutateWorkspace],
  );

  const resolvePollTie = useCallback(
    (
      tripId: string,
      pollId: string,
      winningOptionId: string,
      note?: string,
    ): CollaborationActionFeedback => {
      if (cloudWorkspaces[tripId]) return {ok: false, message: 'Cloud poll tie resolution requires the incremental collaboration RPC contract; no local fallback was used.'};
      if (!getActorPermissions(tripId).canManageSettings && !getActorPermissions(tripId).canEditItinerary) {
        return {ok: false, message: 'Only the Trip Owner or Editor can break a poll tie.'};
      }
      const ws = getWorkspace(tripId);
      const poll = ws.polls.find((p) => p.id === pollId);
      const opt = poll?.options.find((o) => o.id === winningOptionId);
      if (!poll || !opt) return {ok: false, message: 'Poll or option not found.'};

      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          polls: cur.polls.map((p) =>
            p.id === pollId
              ? {
                  ...p,
                  status: 'closed',
                  tieResolutionOptionId: winningOptionId,
                  tieResolutionNote:
                    note?.trim() || `Tie broken in favor of "${opt.label}".`,
                }
              : p,
          ),
        },
        historySection: 'poll',
        historySummary: `Resolved tie on "${poll.question}" → ${opt.label}.`,
      }));
      return {ok: true, message: `Tie resolved: "${opt.label}" selected.`};
    },
    [getActorPermissions, getWorkspace, mutateWorkspace],
  );

  const addActivityComment = useCallback(
    (tripId: string, activityId: string, body: string): CollaborationActionFeedback => {
      if (cloudWorkspaces[tripId]) return {ok: false, message: 'Cloud activity comments are not represented in the applied schema; no local fallback was used.'};
      const clean = body.trim();
      if (!clean) return {ok: false, message: 'Enter a comment before posting.'};
      const actor = getSimulatedActor(tripId);
      const comment: ActivityComment = {
        id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tripId,
        activityId,
        authorMemberId: actor.id,
        body: clean.slice(0, 500),
        createdAtIso: new Date().toISOString(),
      };
      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          comments: [comment, ...cur.comments],
        },
        historySection: 'itinerary',
        historySummary: `Commented on an itinerary stop: "${clean.slice(0, 48)}${clean.length > 48 ? '…' : ''}".`,
      }));
      return {ok: true, message: 'Comment added.'};
    },
    [getSimulatedActor, mutateWorkspace],
  );

  const deleteActivityComment = useCallback(
    (tripId: string, commentId: string): CollaborationActionFeedback => {
      if (cloudWorkspaces[tripId]) return {ok: false, message: 'Cloud activity comments are not represented in the applied schema; no local fallback was used.'};
      const ws = getWorkspace(tripId);
      const actor = getSimulatedActor(tripId);
      const target = ws.comments.find((c) => c.id === commentId);
      if (!target) return {ok: false, message: 'Comment not found.'};
      if (target.authorMemberId !== actor.id && actor.role !== 'owner') {
        return {ok: false, message: 'Only the comment author or Trip Owner can remove this comment.'};
      }
      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          comments: cur.comments.filter((c) => c.id !== commentId),
        },
        historySection: 'itinerary',
        historySummary: 'Removed an activity comment.',
      }));
      return {ok: true, message: 'Comment removed.'};
    },
    [getSimulatedActor, getWorkspace, mutateWorkspace],
  );

  const proposeItineraryChange = useCallback(
    (
      tripId: string,
      input: {
        kind: PendingChangeKind;
        title: string;
        summary: string;
        targetDayNumber: number;
        targetActivityId?: string;
        proposedArrivalTime?: string;
        proposedDurationMinutes?: number;
        estimatedExpenseInr?: number;
      },
    ): CollaborationActionFeedback => {
      if (cloudWorkspaces[tripId]) return {ok: false, message: 'Cloud itinerary proposals are not represented in the applied schema; no local fallback was used.'};
      if (!getActorPermissions(tripId).canSuggestChanges) {
        return {ok: false, message: 'Your role cannot propose itinerary changes.'};
      }
      if (!input.title.trim()) {
        return {ok: false, message: 'Enter a title for the proposed itinerary change.'};
      }
      const ws = getWorkspace(tripId);
      const actor = getSimulatedActor(tripId);

      // Detect overlapping pending change conflict on the same activity
      const conflicting = input.targetActivityId
        ? ws.pendingChanges.find(
            (c) =>
              c.status === 'pending' &&
              c.targetActivityId &&
              c.targetActivityId === input.targetActivityId,
          )
        : undefined;

      const change: PendingItineraryChange = {
        id: `chg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tripId,
        kind: input.kind,
        title: input.title.trim(),
        summary: input.summary.trim() || 'Proposed collaborative schedule update.',
        proposedByMemberId: actor.id,
        targetDayNumber: Math.max(1, input.targetDayNumber),
        targetActivityId: input.targetActivityId,
        proposedArrivalTime: input.proposedArrivalTime,
        proposedDurationMinutes: input.proposedDurationMinutes,
        estimatedExpenseInr: input.estimatedExpenseInr,
        status: conflicting ? 'conflict' : 'pending',
        conflictDetail: conflicting
          ? `Conflicts with another open proposal ("${conflicting.title}") modifying the same activity. Review and resolve manually.`
          : undefined,
        createdAtIso: new Date().toISOString(),
      };

      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          pendingChanges: [change, ...cur.pendingChanges],
        },
        historySection: 'itinerary',
        historySummary: `Proposed itinerary change: ${change.title}${change.status === 'conflict' ? ' (flagged conflict)' : ''}.`,
      }));
      return {
        ok: true,
        message:
          change.status === 'conflict'
            ? 'Proposal saved with a conflict warning against another open change.'
            : 'Proposed itinerary change added for review.',
      };
    },
    [getActorPermissions, getSimulatedActor, getWorkspace, mutateWorkspace],
  );

  const resolvePendingChange = useCallback(
    (
      tripId: string,
      changeId: string,
      decision: 'approved' | 'rejected',
    ): CollaborationActionFeedback => {
      if (!getActorPermissions(tripId).canEditItinerary) {
        return {ok: false, message: 'Only Owners or permitted Editors can resolve itinerary changes.'};
      }
      const ws = getWorkspace(tripId);
      const change = ws.pendingChanges.find((c) => c.id === changeId);
      if (!change) return {ok: false, message: 'Pending change not found.'};
      if (change.status === 'approved' || change.status === 'rejected') {
        return {ok: false, message: `Change "${change.title}" has already been ${change.status}.`};
      }
      const actor = getSimulatedActor(tripId);

      // Apply approved change to actual itineraryStore when applicable
      if (decision === 'approved') {
        if (change.kind === 'update_time' && change.targetActivityId && change.proposedArrivalTime) {
          const dur = change.proposedDurationMinutes ?? 90;
          updateActivityInDay(tripId, change.targetDayNumber, change.targetActivityId, {
            arrivalTime: change.proposedArrivalTime,
            departureTime: computeDepartureTime(change.proposedArrivalTime, dur),
            durationMinutes: dur,
          });
        } else if (change.kind === 'add_activity') {
          const trip = trips.find((t) => t.id === tripId);
          const fallbackCoords = trip?.days[0]?.activities[0]?.coordinates ?? {
            lat: 20.5937,
            lng: 78.9629,
          };
          const start = change.proposedArrivalTime || '16:00';
          const dur = change.proposedDurationMinutes || 90;
          addManualActivityToDay(tripId, change.targetDayNumber, {
            title: change.title,
            location: trip?.destinations[0] ? `${trip.destinations[0]}, India` : 'India',
            arrivalTime: start,
            departureTime: computeDepartureTime(start, dur),
            durationMinutes: dur,
            estimatedExpenseInr: change.estimatedExpenseInr ?? 500,
            category: 'Collaborative Stop',
            notes: change.summary,
            priority: 'normal',
            activityKind: 'attraction',
            travelDataSource: 'unavailable',
            coordinates: fallbackCoords,
          });
        }
      }

      const nowIso = new Date().toISOString();
      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          pendingChanges: cur.pendingChanges.map((c) =>
            c.id === changeId
              ? {
                  ...c,
                  status: decision,
                  resolvedByMemberId: actor.id,
                  resolvedAtIso: nowIso,
                }
              : c,
          ),
        },
        historySection: 'itinerary',
        historySummary: `${decision === 'approved' ? 'Approved & applied' : 'Rejected'} itinerary change "${change.title}".`,
      }));
      return {
        ok: true,
        message:
          decision === 'approved'
            ? `Approved "${change.title}".`
            : `Rejected "${change.title}".`,
      };
    },
    [
      addManualActivityToDay,
      getActorPermissions,
      getSimulatedActor,
      getWorkspace,
      mutateWorkspace,
      trips,
      updateActivityInDay,
    ],
  );

  const updateMemberPreferences = useCallback(
    (
      tripId: string,
      memberId: string,
      patch: Partial<MemberTravelPreferences>,
    ): CollaborationActionFeedback => {
      if (cloudWorkspaces[tripId]) return {ok: false, message: 'Cloud member preferences are not represented in the applied schema; no local fallback was used.'};
      const actor = getSimulatedActor(tripId);
      if (actor.id !== memberId && actor.role !== 'owner') {
        return {
          ok: false,
          message: 'Members can only edit their own preferences (or switch simulated member).',
        };
      }
      mutateWorkspace(tripId, (cur) => {
        const target = cur.members.find((m) => m.id === memberId);
        return {
          next: {
            ...cur,
            members: cur.members.map((m) =>
              m.id === memberId
                ? {...m, preferences: {...m.preferences, ...patch, memberId}}
                : m,
            ),
          },
          historySection: 'preferences',
          historySummary: `Updated group travel preferences for ${target?.name ?? 'member'}.`,
        };
      });
      return {ok: true, message: 'Preferences saved locally.'};
    },
    [getSimulatedActor, mutateWorkspace],
  );

  const updatePrivacySettings = useCallback(
    (tripId: string, patch: Partial<SharedTripPrivacySettings>): CollaborationActionFeedback => {
      if (cloudWorkspaces[tripId]) return {ok: false, message: 'Cloud privacy updates require the incremental revisioned trip-settings contract; no local fallback was used.'};
      if (!getActorPermissions(tripId).canManageSharing) {
        return {ok: false, message: 'Only the Trip Owner can change sharing and privacy settings.'};
      }
      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          privacy: {
            ...cur.privacy,
            ...patch,
            publicPreviewFields: {
              ...cur.privacy.publicPreviewFields,
              ...(patch.publicPreviewFields ?? {}),
            },
          },
        },
        historySection: 'privacy',
        historySummary: 'Updated trip sharing & privacy controls.',
      }));
      return {ok: true, message: 'Privacy settings updated.'};
    },
    [getActorPermissions, mutateWorkspace],
  );

  const revokeShareLink = useCallback(
    (tripId: string): CollaborationActionFeedback => {
      if (cloudWorkspaces[tripId]) return {ok: false, message: 'Cloud public-share revocation is pending owner-RPC wiring; no local fallback was used.'};
      if (!getActorPermissions(tripId).canManageSharing) {
        return {ok: false, message: 'Only the Trip Owner can revoke sharing links.'};
      }
      const nowIso = new Date().toISOString();
      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          privacy: {
            ...cur.privacy,
            shareLinkActive: false,
            visibility: cur.privacy.visibility === 'public_preview' ? 'private' : cur.privacy.visibility,
            shareTokenVersion: cur.privacy.shareTokenVersion + 1,
            lastRevokedAtIso: nowIso,
          },
        },
        historySection: 'privacy',
        historySummary: 'Revoked prototype sharing link and incremented share version.',
      }));
      return {ok: true, message: 'Sharing link revoked (prototype).'};
    },
    [getActorPermissions, mutateWorkspace],
  );

  const regenerateShareLink = useCallback(
    (tripId: string): CollaborationActionFeedback => {
      if (cloudWorkspaces[tripId]) return {ok: false, message: 'Cloud public-share generation is pending secure token handoff wiring; no local fallback was used.'};
      if (!getActorPermissions(tripId).canManageSharing) {
        return {ok: false, message: 'Only the Trip Owner can generate sharing links.'};
      }
      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          privacy: {
            ...cur.privacy,
            shareLinkActive: true,
            shareTokenVersion: cur.privacy.shareTokenVersion + 1,
          },
        },
        historySection: 'privacy',
        historySummary: 'Generated new prototype share link version.',
      }));
      return {ok: true, message: 'Prototype sharing link activated.'};
    },
    [getActorPermissions, mutateWorkspace],
  );

  const updateMemoryPermissions = useCallback(
    (tripId: string, patch: Partial<SharedMemoryPermissionConfig>): CollaborationActionFeedback => {
      if (cloudWorkspaces[tripId]) return {ok: false, message: 'Cloud memory permission updates are pending the incremental trip-settings contract; no local fallback was used.'};
      if (!getActorPermissions(tripId).canManagePermissions) {
        return {ok: false, message: 'Only the Trip Owner can modify shared memory permissions.'};
      }
      mutateWorkspace(tripId, (cur) => ({
        next: {
          ...cur,
          memoryPermissions: {
            ...cur.memoryPermissions,
            ...patch,
          },
        },
        historySection: 'memories',
        historySummary: 'Updated shared memories access and deletion rules.',
      }));
      return {ok: true, message: 'Shared memory permissions updated.'};
    },
    [getActorPermissions, mutateWorkspace],
  );

  const toggleMemoryPublicShare = useCallback(
    (tripId: string, memoryId: string): CollaborationActionFeedback => {
      if (cloudWorkspaces[tripId]) return {ok: false, message: 'Cloud public-memory selection is pending the public projection contract; no local fallback was used.'};
      if (!getActorPermissions(tripId).canManageSharing) {
        return {ok: false, message: 'Only the Trip Owner can approve media for public preview.'};
      }
      mutateWorkspace(tripId, (cur) => {
        const exists = cur.memoryPermissions.publicMemoryIds.includes(memoryId);
        return {
          next: {
            ...cur,
            memoryPermissions: {
              ...cur.memoryPermissions,
              publicMemoryIds: exists
                ? cur.memoryPermissions.publicMemoryIds.filter((id) => id !== memoryId)
                : [...cur.memoryPermissions.publicMemoryIds, memoryId],
            },
          },
          historySection: 'memories',
          historySummary: exists
            ? 'Removed a memory from public preview selection.'
            : 'Approved a selected memory for public preview.',
        };
      });
      return {ok: true, message: 'Updated public media selection.'};
    },
    [getActorPermissions, mutateWorkspace],
  );

  const registerMemoryUploader = useCallback(
    (tripId: string, memoryId: string, uploaderMemberId?: string) => {
      setWorkspaces((prev) => {
        const current = prev[tripId] ?? getWorkspace(tripId);
        const actorId = uploaderMemberId ?? current.activeSimulatedMemberId;
        return {
          ...prev,
          [tripId]: {
            ...current,
            memoryPermissions: {
              ...current.memoryPermissions,
              uploaderByMemoryId: {
                ...current.memoryPermissions.uploaderByMemoryId,
                [memoryId]: actorId,
              },
            },
          },
        };
      });
    },
    [getWorkspace],
  );

  const canSimulatedActorDeleteMemory = useCallback(
    (tripId: string, memoryId: string): boolean => {
      const ws = getWorkspace(tripId);
      const actor = getSimulatedActor(tripId);
      const perms = getActorPermissions(tripId);
      if (perms.canDeleteAnyMedia) return true;
      const uploaderId = ws.memoryPermissions.uploaderByMemoryId[memoryId] ?? ws.members[0]?.id;
      return perms.canDeleteOwnMedia && uploaderId === actor.id;
    },
    [getActorPermissions, getSimulatedActor, getWorkspace],
  );

  const isAuthenticatedCloudTrip = useCallback((tripId: string) => Boolean(user && cloudWorkspaces[tripId]), [cloudWorkspaces, user]);

  const value = useMemo<CollaborationContextValue>(
    () => ({
      getWorkspace,
      getSimulatedActor,
      getActorPermissions,
      setSimulatedActor,
      inviteMemberByEmail,
      resendInvitation,
      cancelInvitation,
      simulateAcceptInvitation,
      updateMemberRole,
      removeMember,
      addSuggestion,
      reviewSuggestion,
      createPoll,
      castVote,
      togglePollStatus,
      resolvePollTie,
      addActivityComment,
      deleteActivityComment,
      proposeItineraryChange,
      resolvePendingChange,
      updateMemberPreferences,
      updatePrivacySettings,
      revokeShareLink,
      regenerateShareLink,
      updateMemoryPermissions,
      toggleMemoryPublicShare,
      registerMemoryUploader,
      canSimulatedActorDeleteMemory,
      isAuthenticatedCloudTrip,
      cloudLoading,
      cloudError,
      cloudCatalogLoading,
      authorizedCloudTrips,
    }),
    [
      getWorkspace,
      getSimulatedActor,
      getActorPermissions,
      setSimulatedActor,
      inviteMemberByEmail,
      resendInvitation,
      cancelInvitation,
      simulateAcceptInvitation,
      updateMemberRole,
      removeMember,
      addSuggestion,
      reviewSuggestion,
      createPoll,
      castVote,
      togglePollStatus,
      resolvePollTie,
      addActivityComment,
      deleteActivityComment,
      proposeItineraryChange,
      resolvePendingChange,
      updateMemberPreferences,
      updatePrivacySettings,
      revokeShareLink,
      regenerateShareLink,
      updateMemoryPermissions,
      toggleMemoryPublicShare,
      registerMemoryUploader,
      canSimulatedActorDeleteMemory,
      isAuthenticatedCloudTrip,
      cloudLoading,
      cloudError,
      cloudCatalogLoading,
      authorizedCloudTrips,
    ],
  );

  return <CollaborationContext.Provider value={value}>{children}</CollaborationContext.Provider>;
}

export function useCollaboration(): CollaborationContextValue {
  const ctx = useContext(CollaborationContext);
  if (!ctx) throw new Error('useCollaboration must be used within CollaborationProvider');
  return ctx;
}
