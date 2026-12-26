import {useEffect, useMemo, useState} from 'react';
import {Link, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {
  ArrowLeft,
  FolderKanban,
  GitPullRequest,
  Heart,
  Lightbulb,
  Lock,
  UserPlus,
  Users,
  Vote,
} from 'lucide-react';
import {CinematicBackground, GlassEmptyState, GlassPanel, GlassTabs} from '../components/glass';
import {
  StackedMemberAvatars,
  TripMembersSection,
} from '../components/collaboration/TripMembersSection';
import {InviteMemberModal} from '../components/collaboration/InviteMemberModal';
import {GroupSuggestionsPanel} from '../components/collaboration/GroupSuggestionsPanel';
import {GroupVotingPanel} from '../components/collaboration/GroupVotingPanel';
import {CollaborativeItineraryPanel} from '../components/collaboration/CollaborativeItineraryPanel';
import {GroupPreferencesPanel} from '../components/collaboration/GroupPreferencesPanel';
import {TripPrivacyAndMemoriesPanel} from '../components/collaboration/TripPrivacyAndMemoriesPanel';
import {useItineraryStops} from '../store/itineraryStore';
import {useJourney} from '../store/journeyStore';
import {useCollaboration} from '../store/collaborationStore';
import {evaluatePollResults} from '../services/supabase/collaborationContracts';
import {acceptCloudInvitation, loadCloudTripData} from '../services/supabase/cloudCollaborationRepository';
import {useAuth} from '../store/authStore';

type CollabTab = 'members' | 'suggestions' | 'voting' | 'itinerary' | 'preferences' | 'privacy';

const advancedCollaboration = import.meta.env.VITE_ADVANCED_COLLABORATION === 'true';
const VALID_TABS: CollabTab[] = advancedCollaboration ? [
  'members',
  'suggestions',
  'voting',
  'itinerary',
  'preferences',
  'privacy',
] : ['members'];

export function TripCollaborationPage() {
  const {tripId: routeTripId} = useParams<{tripId?: string}>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const {trips, activeTrip, setActiveTripId, hydrateCloudTrip} = useItineraryStops();
  const {getMemoriesForTrip, addMemory, removeMemory} = useJourney();
  const collab = useCollaboration();
  const {user} = useAuth();
  const inviteToken = searchParams.get('invite_token');
  const [inviteFeedback, setInviteFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!inviteToken || !user) return;
    void acceptCloudInvitation(inviteToken).then(async (result) => {
      if (!result.ok) { setInviteFeedback(result.error ?? 'Invitation could not be accepted.'); return; }
      setInviteFeedback('Invitation accepted. Loading your trip access…');
      if (routeTripId) {
        const trip = await loadCloudTripData(routeTripId);
        if (trip.ok && trip.data) hydrateCloudTrip(trip.data);
      }
    });
  }, [hydrateCloudTrip, inviteToken, routeTripId, user]);

  const selectedTrip = useMemo(() => {
    if (routeTripId) {
      const found = [...trips, ...collab.authorizedCloudTrips].find((t) => t.id === routeTripId);
      if (found) return found;
    }
    return user ? collab.authorizedCloudTrips[0] : activeTrip ?? trips[0];
  }, [activeTrip, collab.authorizedCloudTrips, routeTripId, trips, user]);

  const initialTabParam = searchParams.get('tab') as CollabTab | null;
  const [activeTab, setActiveTab] = useState<CollabTab>(
    initialTabParam && VALID_TABS.includes(initialTabParam) ? initialTabParam : 'members',
  );
  const [inviteModalOpen, setInviteModalOpen] = useState(false);

  useEffect(() => {
    const t = searchParams.get('tab') as CollabTab | null;
    if (t && VALID_TABS.includes(t)) {
      setActiveTab(t);
    }
  }, [searchParams]);

  if (!selectedTrip) {
    return (
      <CinematicBackground variant="trips">
        <div className="max-w-4xl mx-auto px-4 pt-8 pb-20">
          <GlassEmptyState
            icon={<Users className="w-6 h-6" aria-hidden="true" />}
            title={user && collab.cloudCatalogLoading ? 'Loading your authorized trips' : user ? 'No Cloud Trips Yet' : 'No Saved Trip Selected'}
            description={user && collab.cloudCatalogLoading ? 'Checking your authenticated Supabase trip memberships.' : user ? 'Create your first authenticated trip to manage trip members.' : 'Create or open a trip first to manage trip members.'}
            action={
              <Link
                to={user ? '/plan' : '/trips'}
                className="aevyra-gold-btn min-h-[44px] px-5 py-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>{user ? 'Create Trip' : 'Go to My Trips'}</span>
              </Link>
            }
          />
        </div>
      </CinematicBackground>
    );
  }

  const tripId = selectedTrip.id;
  const availableTrips = user ? collab.authorizedCloudTrips : trips;
  const authenticatedCloudTrip = collab.isAuthenticatedCloudTrip(tripId);
  if (user && collab.cloudLoading && !authenticatedCloudTrip) {
    return <CinematicBackground variant="trips"><div className="max-w-4xl mx-auto px-4 pt-12"><GlassEmptyState icon={<Users className="w-6 h-6" />} title="Loading secure collaboration" description="Verifying your membership and trip permissions with Supabase." /></div></CinematicBackground>;
  }
  if (user && !authenticatedCloudTrip) {
    return <CinematicBackground variant="trips"><div className="max-w-4xl mx-auto px-4 pt-12"><GlassEmptyState icon={<Lock className="w-6 h-6" />} title="Trip access denied" description={collab.cloudError ?? 'This trip is not available to the signed-in account.'} action={<Link to="/trips" className="aevyra-gold-btn min-h-[44px] px-5 py-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-2">Return to My Trips</Link>} /></div></CinematicBackground>;
  }
  const ws = collab.getWorkspace(tripId);
  const actor = collab.getSimulatedActor(tripId);
  const permissions = collab.getActorPermissions(tripId);
  const tripMemories = getMemoriesForTrip(tripId, selectedTrip.title);

  const openPollsCount = ws.polls.filter(
    (p) => evaluatePollResults(p, ws.members.length).effectiveStatus === 'open',
  ).length;
  const pendingSugCount = ws.suggestions.filter((s) => s.status === 'pending').length;
  const pendingChangesCount = ws.pendingChanges.filter(
    (c) => c.status === 'pending' || c.status === 'conflict',
  ).length;
  const pendingInvites = ws.invitations.filter((i) => i.status === 'pending');

  const handleTabChange = (nextTab: CollabTab) => {
    setActiveTab(nextTab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', nextTab);
      return next;
    });
  };

  const handleTripChange = (nextTripId: string) => {
    setActiveTripId(nextTripId);
    navigate(`/trips/${encodeURIComponent(nextTripId)}/collaborate?tab=${activeTab}`);
  };

  const handleAddSimulatedMemory = (input: {
    location: string;
    caption: string;
    mediaType: 'photo' | 'video';
  }) => {
    if (!permissions.canContributeExpensesMemories) return;
    const created = addMemory({
      tripId,
      tripTitle: selectedTrip.title,
      dayNumber: 1,
      location: input.location,
      caption: input.caption,
      mediaType: input.mediaType,
      imageUrl: selectedTrip.imageUrl,
      illustrationVariant: selectedTrip.illustrationVariant,
      capturedLabel: `Uploaded by ${actor.name} · Local Prototype`,
      isSampleDemo: false,
    });
    collab.registerMemoryUploader(tripId, created.id, actor.id);
  };

  return (
    <CinematicBackground variant="trips">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 lg:pt-6 pb-20 lg:pb-12 space-y-6 min-w-0">
        {ws.cloudWarnings?.length ? (
          <div className="rounded-xl border border-amber-300/30 bg-amber-500/10 px-4 py-3 text-xs text-[var(--text-secondary)]" role="status">
            Some collaboration data is temporarily unavailable: {ws.cloudWarnings.join(' ')}
          </div>
        ) : null}
        {/* Workspace Header */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[var(--glass-border-subtle)] pb-5">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--accent-text)] font-medium tracking-[0.12em] uppercase">
              <Link
                to="/trips"
                className="inline-flex items-center gap-1 hover:underline normal-case tracking-normal text-[var(--text-secondary)] hover:text-[var(--accent-text)]"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>My Trips</span>
              </Link>
              <span aria-hidden="true">·</span>
              <span>{authenticatedCloudTrip ? 'Authenticated Cloud Collaboration' : 'Guest Collaboration Prototype'}</span>
            </div>

             <h1 id="collaboration-workspace-heading" className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--text-primary)]">
              {selectedTrip.title}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span>{selectedTrip.routeLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {ws.members.length} {ws.members.length === 1 ? 'member' : 'members'}
              </span>
              <span aria-hidden="true">·</span>
          {advancedCollaboration && <>
              <span className="font-mono-tabular">
                {openPollsCount} open {openPollsCount === 1 ? 'poll' : 'polls'}
              </span>
              <span aria-hidden="true">·</span>
          </>}
              <span>
                {authenticatedCloudTrip ? 'Signed in as' : 'Acting as'} <strong className="text-[var(--text-primary)]">{actor.name}</strong> (
                {actor.role})
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <StackedMemberAvatars members={ws.members} size="sm" />

             <label className="flex items-center gap-2 px-3.5 py-2 rounded-full aevyra-glass-inner text-xs min-h-[44px]">
              <FolderKanban className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <select
                value={tripId}
                onChange={(e) => handleTripChange(e.target.value)}
                aria-label="Switch trip collaboration workspace"
                 className="bg-transparent font-semibold text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] cursor-pointer [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]"
              >
                {availableTrips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => setInviteModalOpen(true)}
               className="aevyra-gold-btn min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Invite</span>
            </button>
          </div>
        </header>

        {inviteFeedback && <p role="status" className="text-xs text-[var(--accent-text)]">{inviteFeedback}</p>}
        <section aria-labelledby="collaboration-overview-heading" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <h2 id="collaboration-overview-heading" className="sr-only">Collaboration overview</h2>
          <GlassPanel variant="surface" className="p-4 space-y-1 min-w-0">
            <p className="text-[11px] text-[var(--text-muted)]">Members</p>
            <p className="font-display text-2xl font-semibold text-[var(--text-primary)] font-mono-tabular">{ws.members.length}</p>
            <p className="text-[11px] text-[var(--text-secondary)] truncate">Local participants</p>
          </GlassPanel>
          {advancedCollaboration && <>
          <GlassPanel variant="surface" className="p-4 space-y-1 min-w-0">
            <p className="text-[11px] text-[var(--text-muted)]">Open polls</p>
            <p className="font-display text-2xl font-semibold text-[var(--accent-text)] font-mono-tabular">{openPollsCount}</p>
            <p className="text-[11px] text-[var(--text-secondary)] truncate">Awaiting group input</p>
          </GlassPanel>
          <GlassPanel variant="surface" className="p-4 space-y-1 min-w-0">
            <p className="text-[11px] text-[var(--text-muted)]">Pending suggestions</p>
            <p className="font-display text-2xl font-semibold text-[var(--text-primary)] font-mono-tabular">{pendingSugCount}</p>
            <p className="text-[11px] text-[var(--text-secondary)] truncate">Review queue</p>
          </GlassPanel>
          </>}
          <GlassPanel variant="surface" className="p-4 space-y-1 min-w-0">
            <p className="text-[11px] text-[var(--text-muted)]">Trip visibility</p>
            <p className="font-semibold text-[var(--text-primary)] capitalize truncate">{ws.privacy.visibility.replace('_', ' ')}</p>
            <p className="text-[11px] text-[var(--text-secondary)] truncate">Local prototype setting</p>
          </GlassPanel>
        </section>

        {/* Responsive Collaboration Navigation Tabs */}
        <div className="max-w-full overflow-x-auto pb-1">
          <GlassTabs
            ariaLabel="Group collaboration sections"
            value={activeTab}
            onChange={handleTabChange}
            items={([
              {
                id: 'members',
                label: `Members (${ws.members.length})`,
                icon: <Users className="w-3.5 h-3.5" aria-hidden="true" />,
              },
              {
                id: 'suggestions',
                label: `Suggestions${pendingSugCount > 0 ? ` (${pendingSugCount})` : ''}`,
                icon: <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />,
              },
              {
                id: 'voting',
                label: `Voting (${ws.polls.length})`,
                icon: <Vote className="w-3.5 h-3.5" aria-hidden="true" />,
              },
              {
                id: 'itinerary',
                label: `Itinerary Queue${pendingChangesCount > 0 ? ` (${pendingChangesCount})` : ''}`,
                icon: <GitPullRequest className="w-3.5 h-3.5" aria-hidden="true" />,
              },
              {
                id: 'preferences',
                label: 'Preferences',
                icon: <Heart className="w-3.5 h-3.5" aria-hidden="true" />,
              },
              {
                id: 'privacy',
                label: 'Privacy & Media',
                icon: <Lock className="w-3.5 h-3.5" aria-hidden="true" />,
              },
            ] as const).filter(item => VALID_TABS.includes(item.id))}
          />
        </div>

        {/* Active Tab Content */}
        {activeTab === 'members' && (
          <TripMembersSection
            members={ws.members}
            pendingInvitations={pendingInvites}
            activeSimulatedMemberId={ws.activeSimulatedMemberId}
            cloudMode={authenticatedCloudTrip}
            actorPermissions={permissions}
            onSelectSimulatedActor={(memberId) => collab.setSimulatedActor(tripId, memberId)}
            onOpenInviteModal={() => setInviteModalOpen(true)}
            onChangeRole={(memberId, role) => collab.updateMemberRole(tripId, memberId, role)}
            onRemoveMember={(memberId) => collab.removeMember(tripId, memberId)}
          />
        )}

        {activeTab === 'suggestions' && (
          <GroupSuggestionsPanel
            tripDaysCount={selectedTrip.days.length}
            defaultLocation={selectedTrip.destinations[0] || 'India'}
            suggestions={ws.suggestions}
            members={ws.members}
            actorPermissions={permissions}
            onAddSuggestion={(input) => collab.addSuggestion(tripId, input)}
            onReviewSuggestion={(sugId, decision, opts) =>
              collab.reviewSuggestion(tripId, sugId, decision, opts)
            }
            onJumpToPolls={() => handleTabChange('voting')}
          />
        )}

        {activeTab === 'voting' && (
          <GroupVotingPanel
            polls={ws.polls}
            members={ws.members}
            activeSimulatedMemberId={ws.activeSimulatedMemberId}
            actorPermissions={permissions}
            onCreatePoll={(input) => collab.createPoll(tripId, input)}
            onCastVote={(pollId, optionId) => collab.castVote(tripId, pollId, optionId)}
            onTogglePollStatus={(pollId) => collab.togglePollStatus(tripId, pollId)}
            onResolveTie={(pollId, optId, note) =>
              collab.resolvePollTie(tripId, pollId, optId, note)
            }
          />
        )}

        {activeTab === 'itinerary' && (
          <CollaborativeItineraryPanel
            trip={selectedTrip}
            members={ws.members}
            activeSimulatedMemberId={ws.activeSimulatedMemberId}
            lastEditedByMemberId={ws.lastEditedByMemberId}
            lastEditedAtIso={ws.lastEditedAtIso}
            actorPermissions={permissions}
            pendingChanges={ws.pendingChanges}
            comments={ws.comments}
            history={ws.history}
            onProposeChange={(input) => collab.proposeItineraryChange(tripId, input)}
            onResolveChange={(changeId, decision) =>
              collab.resolvePendingChange(tripId, changeId, decision)
            }
            onAddComment={(actId, body) => collab.addActivityComment(tripId, actId, body)}
            onDeleteComment={(cmtId) => collab.deleteActivityComment(tripId, cmtId)}
          />
        )}

        {activeTab === 'preferences' && (
          <GroupPreferencesPanel
            members={ws.members}
            activeSimulatedMemberId={ws.activeSimulatedMemberId}
            onUpdatePreferences={(memberId, patch) =>
              collab.updateMemberPreferences(tripId, memberId, patch)
            }
          />
        )}

        {activeTab === 'privacy' && (
          <TripPrivacyAndMemoriesPanel
            trip={selectedTrip}
            members={ws.members}
            activeSimulatedMemberId={ws.activeSimulatedMemberId}
            actorPermissions={permissions}
            privacy={ws.privacy}
            memoryPermissions={ws.memoryPermissions}
            tripMemories={tripMemories}
            canDeleteMemory={(memId) => collab.canSimulatedActorDeleteMemory(tripId, memId)}
            onUpdatePrivacy={(patch) => collab.updatePrivacySettings(tripId, patch)}
            onRevokeLink={() => collab.revokeShareLink(tripId)}
            onRegenerateLink={() => collab.regenerateShareLink(tripId)}
            onUpdateMemoryPermissions={(patch) => collab.updateMemoryPermissions(tripId, patch)}
            onToggleMemoryPublic={(memId) => collab.toggleMemoryPublicShare(tripId, memId)}
            onAddSimulatedMemory={handleAddSimulatedMemory}
            onDeleteMemory={removeMemory}
          />
        )}

        {/* Accessible Invitation Modal */}
        <InviteMemberModal
          open={inviteModalOpen}
          tripId={tripId}
          tripTitle={selectedTrip.title}
          shareTokenVersion={ws.privacy.shareTokenVersion}
          members={ws.members}
          invitations={ws.invitations}
          actorPermissions={permissions}
          onClose={() => setInviteModalOpen(false)}
          onInviteByEmail={(email, role) => collab.inviteMemberByEmail(tripId, email, role)}
          onResendInvite={(invId) => collab.resendInvitation(tripId, invId)}
          onCancelInvite={(invId) => collab.cancelInvitation(tripId, invId)}
          onSimulateAccept={(invId) => collab.simulateAcceptInvitation(tripId, invId)}
          cloudMode={authenticatedCloudTrip}
          onRemoveMember={(memberId) => collab.removeMember(tripId, memberId)}
        />
      </div>
    </CinematicBackground>
  );
}
