import type {
  ActivityComment,
  CollaborationRole,
  GuestSyncMetadata,
  MemberPermissionMatrix,
  PollOption,
  SharedMemoryPermissionConfig,
  SharedTripPrivacySettings,
  TripChangeHistoryItem,
  TripCollaborator,
  TripInvitation,
  TripPoll,
  TripSuggestion,
} from '../../types';

/**
 * Explicit transparency list of collaboration capabilities that require real backend
 * authentication, PostgreSQL Row Level Security (RLS), and server-side sync in Phase 2.
 */
export const COLLABORATION_BACKEND_REQUIREMENTS: Array<{
  area: string;
  prototypeState: string;
  requiredInPhase2: string;
}> = [
  {
    area: 'Authentication & Role Authorization',
    prototypeState: 'Simulated role switcher in local browser storage',
    requiredInPhase2: 'Supabase Auth JWT + PostgreSQL RLS policies enforcing Owner/Editor/Viewer permissions server-side',
  },
  {
    area: 'Email & Link Invitations',
    prototypeState: 'Local prototype preview links & simulated acceptance',
    requiredInPhase2: 'Signed single-use server invitation tokens + transactional email dispatch',
  },
  {
    area: 'Multi-User Sync & Live Presence',
    prototypeState: 'Single-browser local persistence (no real-time presence)',
    requiredInPhase2: 'Supabase Realtime channels, optimistic locking, and server revision reconciliation',
  },
  {
    area: 'Shared Media & Public Links',
    prototypeState: 'Local browser preview with non-sensitive field filtering',
    requiredInPhase2: 'Signed storage URLs, server-checked gallery ACLs, and revocable public route tokens',
  },
];

/**
 * Pure permission contract prepared for identical enforcement in Phase 2 Supabase RLS policies.
 * UI checks improve clarity, while real security MUST be enforced by the future backend.
 */
export function getRolePermissionMatrix(
  role: CollaborationRole,
  privacy: Pick<SharedTripPrivacySettings, 'viewerCanVote' | 'viewerCanSuggest' | 'editPolicy'>,
  memoryConfig?: Pick<
    SharedMemoryPermissionConfig,
    'allowMemberContributions' | 'uploaderCanDeleteOwn' | 'ownerCanDeleteAny'
  >,
): MemberPermissionMatrix {
  if (role === 'owner') {
    return {
      canManageSettings: true,
      canInviteRemoveMembers: true,
      canManagePermissions: true,
      canEditItinerary: true,
      canManageSharing: true,
      canSuggestChanges: true,
      canVoteInPolls: true,
      canContributeExpensesMemories: true,
      canDeleteOwnMedia: true,
      canDeleteAnyMedia: memoryConfig ? memoryConfig.ownerCanDeleteAny : true,
    };
  }

  if (role === 'editor') {
    const canEdit = privacy.editPolicy !== 'owner_only';
    return {
      canManageSettings: false,
      canInviteRemoveMembers: false,
      canManagePermissions: false,
      canEditItinerary: canEdit,
      canManageSharing: false,
      canSuggestChanges: true,
      canVoteInPolls: true,
      canContributeExpensesMemories: memoryConfig ? memoryConfig.allowMemberContributions : true,
      canDeleteOwnMedia: memoryConfig ? memoryConfig.uploaderCanDeleteOwn : true,
      canDeleteAnyMedia: false,
    };
  }

  // Viewer
  return {
    canManageSettings: false,
    canInviteRemoveMembers: false,
    canManagePermissions: false,
    canEditItinerary: false,
    canManageSharing: false,
    canSuggestChanges: privacy.viewerCanSuggest,
    canVoteInPolls: privacy.viewerCanVote,
    canContributeExpensesMemories: false,
    canDeleteOwnMedia: memoryConfig ? memoryConfig.uploaderCanDeleteOwn : true,
    canDeleteAnyMedia: false,
  };
}

export interface EvaluatedPollOption {
  option: PollOption;
  voteCount: number;
  percentage: number;
  isLeading: boolean;
  isTieWinner: boolean;
}

export interface PollEvaluationSummary {
  totalVotesCast: number;
  uniqueVoterIds: string[];
  participationPercent: number;
  maxVotes: number;
  leadingOptionIds: string[];
  isTied: boolean;
  isPastDeadline: boolean;
  effectiveStatus: 'open' | 'closed';
  options: EvaluatedPollOption[];
}

export function evaluatePollResults(
  poll: TripPoll,
  activeMemberCount: number,
  nowMs = Date.now(),
): PollEvaluationSummary {
  const uniqueVoters = new Set<string>();
  const votersSeenInSingleChoice = new Set<string>();
  const effectiveVotersByOption = poll.options.map((opt) => {
    const optionVoters = Array.from(new Set(opt.voterMemberIds));
    if (poll.mode !== 'single') return optionVoters;
    return optionVoters.filter((voterId) => {
      if (votersSeenInSingleChoice.has(voterId)) return false;
      votersSeenInSingleChoice.add(voterId);
      return true;
    });
  });
  let totalVotesCast = 0;

  for (const voters of effectiveVotersByOption) {
    totalVotesCast += voters.length;
    for (const voterId of voters) {
      uniqueVoters.add(voterId);
    }
  }

  const maxVotes = poll.options.reduce(
    (max, _opt, index) => Math.max(max, effectiveVotersByOption[index].length),
    0,
  );

  const leadingOptionIds =
    maxVotes > 0
      ? poll.options
          .filter((_opt, index) => effectiveVotersByOption[index].length === maxVotes)
          .map((opt) => opt.id)
      : [];

  const isTied = leadingOptionIds.length > 1 && !poll.tieResolutionOptionId;

  const isPastDeadline = Boolean(
    poll.deadlineIso &&
      Number.isFinite(Date.parse(poll.deadlineIso)) &&
      Date.parse(poll.deadlineIso) < nowMs,
  );

  const effectiveStatus: 'open' | 'closed' =
    poll.status === 'closed' || isPastDeadline ? 'closed' : 'open';

  const denominator = poll.mode === 'single' ? Math.max(1, totalVotesCast) : Math.max(1, uniqueVoters.size);

  const options: EvaluatedPollOption[] = poll.options.map((opt, index) => {
    const count = effectiveVotersByOption[index].length;
    const percentage = totalVotesCast === 0 ? 0 : Math.round((count / denominator) * 100);
    const isTieWinner = Boolean(poll.tieResolutionOptionId && poll.tieResolutionOptionId === opt.id);
    const isLeading = isTieWinner || (maxVotes > 0 && count === maxVotes && !poll.tieResolutionOptionId);
    return {
      option: opt,
      voteCount: count,
      percentage: Math.min(100, percentage),
      isLeading,
      isTieWinner,
    };
  });

  const participationPercent =
    activeMemberCount > 0
      ? Math.min(100, Math.round((uniqueVoters.size / activeMemberCount) * 100))
      : 0;

  return {
    totalVotesCast,
    uniqueVoterIds: Array.from(uniqueVoters),
    participationPercent,
    maxVotes,
    leadingOptionIds,
    isTied,
    isPastDeadline,
    effectiveStatus,
    options,
  };
}

export interface GroupPreferenceAnalysis {
  sharedInterests: Array<{interest: string; memberCount: number}>;
  sharedMustVisits: string[];
  foodPreferencesSummary: string[];
  sharedBudgetRangeInr: {min: number; max: number; hiddenCount: number} | null;
  conflicts: Array<{
    id: string;
    category: 'budget' | 'pace' | 'food' | 'accessibility';
    title: string;
    detail: string;
  }>;
}

/**
 * Computes shared group interests and potential conflicts while respecting individual
 * member privacy settings (never exposes hidden budget or accessibility fields).
 */
export function analyzeGroupPreferences(members: TripCollaborator[]): GroupPreferenceAnalysis {
  const activeMembers = members.filter((m) => m.invitationStatus !== 'cancelled');
  const interestCounts = new Map<string, number>();
  const mustVisitCounts = new Map<string, number>();
  const paces = new Set<string>();
  const foodSet = new Set<string>();
  const sharedBudgets: number[] = [];
  let hiddenBudgetCount = 0;
  let sharedAccessibilityNeedsCount = 0;

  for (const m of activeMembers) {
    for (const interest of m.preferences.interests) {
      const clean = interest.trim();
      if (!clean) continue;
      interestCounts.set(clean, (interestCounts.get(clean) ?? 0) + 1);
    }
    for (const spot of m.preferences.mustVisitAttractions) {
      const clean = spot.trim();
      if (!clean) continue;
      mustVisitCounts.set(clean, (mustVisitCounts.get(clean) ?? 0) + 1);
    }
    paces.add(m.preferences.travelPace);
    if (m.preferences.foodPreference.trim()) {
      foodSet.add(m.preferences.foodPreference.trim());
    }
    if (m.preferences.shareBudgetWithGroup && m.preferences.budgetComfortInr > 0) {
      sharedBudgets.push(m.preferences.budgetComfortInr);
    } else {
      hiddenBudgetCount += 1;
    }
    if (
      m.preferences.shareAccessibilityWithGroup &&
      m.preferences.accessibilityNeeds.trim().length > 0 &&
      m.preferences.accessibilityNeeds.trim().toLowerCase() !== 'none'
    ) {
      sharedAccessibilityNeedsCount += 1;
    }
  }

  const sharedInterests = Array.from(interestCounts.entries())
    .filter(([, count]) => count >= Math.min(2, activeMembers.length))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([interest, memberCount]) => ({interest, memberCount}));

  const sharedMustVisits = Array.from(mustVisitCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([spot]) => spot);

  const conflicts: GroupPreferenceAnalysis['conflicts'] = [];

  let sharedBudgetRangeInr: GroupPreferenceAnalysis['sharedBudgetRangeInr'] = null;
  if (sharedBudgets.length > 0) {
    const min = Math.min(...sharedBudgets);
    const max = Math.max(...sharedBudgets);
    sharedBudgetRangeInr = {min, max, hiddenCount: hiddenBudgetCount};
    if (sharedBudgets.length >= 2 && max >= min * 1.5 && max - min >= 8000) {
      conflicts.push({
        id: 'conflict_budget_spread',
        category: 'budget',
        title: 'Wide Group Budget Spread',
        detail: `Shared member budgets range from ₹${min.toLocaleString('en-IN')} to ₹${max.toLocaleString('en-IN')}. Consider voting on stay tiers or splitting optional activities.`,
      });
    }
  }

  if (paces.has('Relaxed') && paces.has('Fast-paced')) {
    conflicts.push({
      id: 'conflict_pace_mismatch',
      category: 'pace',
      title: 'Travel Pace Tension (Relaxed vs Fast-paced)',
      detail: 'Some members prefer slow mornings while others want packed days. Add optional afternoon blocks so everyone stays comfortable.',
    });
  }

  const foodLower = Array.from(foodSet).map((f) => f.toLowerCase());
  const hasStrictVeg = foodLower.some((f) => f.includes('veg') || f.includes('jain'));
  const hasNonVeg = foodLower.some((f) => f.includes('non-veg') || f.includes('seafood') || f.includes('meat'));
  if (hasStrictVeg && hasNonVeg) {
    conflicts.push({
      id: 'conflict_food_variety',
      category: 'food',
      title: 'Mixed Dietary Preferences',
      detail: 'Group includes both vegetarian/Jain and non-vegetarian preferences. Prioritize restaurants with strong vegetarian and regional options.',
    });
  }

  if (sharedAccessibilityNeedsCount > 0) {
    conflicts.push({
      id: 'conflict_accessibility_check',
      category: 'accessibility',
      title: 'Shared Accessibility Consideration',
      detail: `${sharedAccessibilityNeedsCount} member${sharedAccessibilityNeedsCount === 1 ? ' has' : 's have'} shared mobility or accessibility preferences. Check step-free access before locking forts or treks.`,
    });
  }

  return {
    sharedInterests,
    sharedMustVisits,
    foodPreferencesSummary: Array.from(foodSet),
    sharedBudgetRangeInr,
    conflicts,
  };
}

// ============================================================
// FUTURE SUPABASE REPOSITORY CONTRACTS (PHASE 2 READY)
// ============================================================

export interface ISupabaseTripMembersRepository {
  listMembers(tripId: string): Promise<TripCollaborator[]>;
  updateMemberRole(tripId: string, memberId: string, role: CollaborationRole): Promise<void>;
  removeMember(tripId: string, memberId: string): Promise<void>;
}

export interface ISupabaseTripInvitationsRepository {
  listInvitations(tripId: string): Promise<TripInvitation[]>;
  createInvitation(
    tripId: string,
    email: string,
    role: CollaborationRole,
  ): Promise<TripInvitation>;
  resendInvitation(invitationId: string): Promise<void>;
  cancelInvitation(invitationId: string): Promise<void>;
  acceptInvitationByToken(signedToken: string): Promise<{tripId: string; memberId: string}>;
}

export interface ISupabaseTripSuggestionsRepository {
  listSuggestions(tripId: string): Promise<TripSuggestion[]>;
  createSuggestion(suggestion: Omit<TripSuggestion, 'id' | 'createdAtIso'>): Promise<TripSuggestion>;
  updateSuggestionStatus(
    suggestionId: string,
    status: TripSuggestion['status'],
    linkedPollId?: string,
  ): Promise<void>;
}

export interface ISupabaseTripPollsRepository {
  listPolls(tripId: string): Promise<TripPoll[]>;
  createPoll(poll: Omit<TripPoll, 'id' | 'createdAtIso'>): Promise<TripPoll>;
  castVote(pollId: string, optionId: string, memberId: string): Promise<void>;
  closePoll(pollId: string, tieResolutionOptionId?: string): Promise<void>;
}

export interface ISupabaseTripCommentsRepository {
  listComments(tripId: string): Promise<ActivityComment[]>;
  createComment(comment: Omit<ActivityComment, 'id' | 'createdAtIso'>): Promise<ActivityComment>;
  deleteComment(commentId: string): Promise<void>;
}

export interface ISupabaseTripHistoryRepository {
  listHistory(tripId: string, limit?: number): Promise<TripChangeHistoryItem[]>;
  appendEntry(entry: Omit<TripChangeHistoryItem, 'id' | 'createdAtIso'>): Promise<void>;
}

export interface ISupabaseSharedMemoriesRepository {
  getPermissionConfig(tripId: string): Promise<SharedMemoryPermissionConfig>;
  updatePermissionConfig(
    tripId: string,
    patch: Partial<SharedMemoryPermissionConfig>,
  ): Promise<void>;
  deleteMemoryAuthorized(tripId: string, memoryId: string): Promise<void>;
}

export interface IGuestCollaborationMerger {
  /**
   * Merges guest-created local collaboration workspaces into the authenticated Supabase user's
   * account on first sign-in without losing local drafts, polls, or suggestions.
   */
  mergeGuestWorkspaces(
    accountUserId: string,
    guestMeta: GuestSyncMetadata,
    localTripIds: string[],
  ): Promise<{mergedTripIds: string[]; skippedTripIds: string[]}>;
}
