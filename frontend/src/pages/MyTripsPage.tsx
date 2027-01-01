import {useMemo, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {
  Archive,
  Check,
  Compass,
  Copy,
  Edit3,
  Ellipsis,
  Eye,
  LogOut,
  Pencil,
  Play,
  Plus,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import {
  AnimatedCounter,
  CinematicBackground,
  GlassCard,
  GlassEmptyState,
  GlassPanel,
  GlassStaggerContainer,
  GlassStaggerItem,
  GlassTabs,
  GlassTripCard,
} from '../components/glass';
import {useItineraryStops} from '../store/itineraryStore';
import {useJourney} from '../store/journeyStore';
import {useAuth} from '../store/authStore';
import {deleteDriveFile, listDriveMedia} from '../services/drive/driveService';
import {
  deleteCloudTripByLocalId,
  isMissingCloudRpcResult,
  leaveCloudTripByLocalId,
} from '../services/supabase/cloudRepository';
import type {TripItinerary, TripStatus, TripSummary} from '../types';

type TripListFilter = 'all' | TripStatus | 'archived';

const TABS: Array<{id: TripListFilter; label: string}> = [
  {id: 'all', label: 'All Trips'},
  {id: 'upcoming', label: 'Upcoming'},
  {id: 'active', label: 'Active'},
  {id: 'completed', label: 'Completed'},
  {id: 'shared', label: 'Shared'},
  {id: 'archived', label: 'Archived'},
];

function formatDateRange(startIso: string, endIso: string): string {
  if (!startIso || !endIso) return 'Flexible Dates';
  try {
    const start = new Date(`${startIso}T12:00:00`);
    const end = new Date(`${endIso}T12:00:00`);
    const fmt = (d: Date) =>
      d.toLocaleDateString('en-IN', {day: 'numeric', month: 'short'});
    return `${fmt(start)} – ${fmt(end)}`;
  } catch {
    return `${startIso} – ${endIso}`;
  }
}

function toTripSummary(trip: TripItinerary): {summary: TripSummary; stopCount: number} {
  const stopCount = trip.days.reduce((sum, d) => sum + d.activities.length, 0);
  return {
    stopCount,
    summary: {
      id: trip.id,
      title: trip.title,
      routeLabel: trip.routeLabel,
      dateRange: formatDateRange(trip.startDate, trip.endDate),
      status: trip.status,
      travellers: trip.travellers,
      budgetInr: trip.budgetInr,
      imageUrl: trip.imageUrl,
      illustrationVariant: trip.illustrationVariant,
      collaborators: trip.members.map((m) => m.name),
      isSampleDemo: Boolean(trip.isSampleDemo),
    },
  };
}

export function MyTripsPage() {
  const navigate = useNavigate();
  const {user, session} = useAuth();
  const {
    trips,
    setActiveTripId,
    createBlankTrip,
    updateTripMeta,
    deleteLocalTrip,
    duplicateTrip,
    archiveTrip,
  } = useItineraryStops();
  const {activeJourneySession, getSessionForTrip, removeTripData} = useJourney();
  const [statusFilter, setStatusFilter] = useState<TripListFilter>('all');
  const [openMenuTripId, setOpenMenuTripId] = useState<string | null>(null);
  const [renameTripId, setRenameTripId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<TripItinerary | null>(null);
  const [deleteDriveFiles, setDeleteDriveFiles] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [canRemoveOrphanLocal, setCanRemoveOrphanLocal] = useState(false);
  const [busyTripId, setBusyTripId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{tone: 'success' | 'error'; text: string} | null>(null);

  const activeJourneyTrip = useMemo(
    () =>
      activeJourneySession
        ? trips.find((t) => t.id === activeJourneySession.tripId) ?? null
        : null,
    [activeJourneySession, trips],
  );

  const tabItems = useMemo(
    () =>
      TABS.map((tab) => ({
        ...tab,
        label:
          tab.id === 'all'
            ? `${tab.label} (${trips.filter((trip) => !trip.isArchived).length})`
            : tab.id === 'archived'
              ? `${tab.label} (${trips.filter((trip) => trip.isArchived).length})`
              : `${tab.label} (${trips.filter((trip) => !trip.isArchived && trip.status === tab.id).length})`,
      })),
    [trips],
  );

  const filteredTrips = useMemo(
    () =>
      statusFilter === 'all'
        ? trips.filter((trip) => !trip.isArchived)
        : statusFilter === 'archived'
          ? trips.filter((trip) => trip.isArchived)
          : trips.filter((trip) => !trip.isArchived && trip.status === statusFilter),
    [trips, statusFilter],
  );

  const showNotice = (tone: 'success' | 'error', text: string) => {
    setNotice({tone, text});
    window.setTimeout(() => setNotice(null), 5200);
  };

  const totalStops = useMemo(
    () => trips.reduce((acc, t) => acc + t.days.reduce((s, d) => s + d.activities.length, 0), 0),
    [trips],
  );
  const totalBudgetInr = useMemo(
    () => trips.reduce((acc, t) => acc + (t.budgetInr || 0), 0),
    [trips],
  );

  const handleCreateNewBlankTrip = () => {
    const created = createBlankTrip({
      title: 'Custom India Journey',
      planningMode: 'manual',
    });
    navigate(`/plan?trip=${encodeURIComponent(created.id)}`);
  };

  const handleLaunchJourney = (tripId: string) => {
    navigate(`/journey/${encodeURIComponent(tripId)}`);
  };

  const handleRename = () => {
    const trip = trips.find((item) => item.id === renameTripId);
    const title = renameValue.trim();
    if (!trip || !title) return;
    updateTripMeta(trip.id, {title});
    setRenameTripId(null);
    setOpenMenuTripId(null);
    showNotice('success', 'Trip renamed successfully.');
  };

  const handleConfirmDelete = async () => {
    const trip = deleteTarget;
    if (!trip || busyTripId) return;
    const journey = getSessionForTrip(trip.id);
    if (journey?.state === 'active' || journey?.state === 'paused') {
      setDeleteTarget(null);
      showNotice('error', 'End or cancel the active journey before deleting this trip.');
      return;
    }
    setBusyTripId(trip.id);
    setDeleteError(null);
    setCanRemoveOrphanLocal(false);
    try {
      const isCloudTrip = Boolean(trip.cloudOwnerId);
      const isOwner = !isCloudTrip || trip.cloudOwnerId === user?.id;
      let missingCloudRpc = false;

      if (isCloudTrip && !isOwner) {
        const result = await leaveCloudTripByLocalId(trip.id);
        if (!result.ok) {
          const msg = result.error || 'Unable to leave this shared trip.';
          setDeleteError(msg);
          showNotice('error', msg);
          return;
        }
      } else if (isCloudTrip) {
        if (!user || !session) {
          const msg = 'Sign in again before deleting a cloud trip.';
          setDeleteError(msg);
          showNotice('error', msg);
          return;
        }
        if (deleteDriveFiles) {
          const media = await listDriveMedia(session.access_token);
          const ownedTripFiles = media.filter((item) => item.tripLocalId === trip.id);
          for (const file of ownedTripFiles) {
            await deleteDriveFile(session.access_token, file.driveFileId);
          }
        }
        const result = await deleteCloudTripByLocalId(trip.id);
        if (!result.ok) {
          if (isMissingCloudRpcResult(result)) {
            missingCloudRpc = true;
          } else {
            const msg = result.error || 'Cloud trip deletion was not confirmed.';
            const isMissingRemoteOwnerRow = msg.toLowerCase().includes('trip owner authorization required');
            setDeleteError(
              isMissingRemoteOwnerRow
                ? 'This trip was not found in your cloud account (or failed to save to cloud). You can safely remove it from this browser below.'
                : msg,
            );
            setCanRemoveOrphanLocal(isMissingRemoteOwnerRow);
            showNotice('error', msg);
            return;
          }
        }
      }

      if (!deleteLocalTrip(trip.id)) {
        const msg = 'The trip was not present in the local workspace.';
        setDeleteError(msg);
        showNotice('error', msg);
        return;
      }
      removeTripData(trip.id);
      setDeleteTarget(null);
      setDeleteDriveFiles(false);
      setDeleteError(null);
      setCanRemoveOrphanLocal(false);
      setOpenMenuTripId(null);
      showNotice(
        'success',
        isCloudTrip && trip.cloudOwnerId !== user?.id
          ? 'You left the shared trip.'
          : missingCloudRpc
            ? 'Trip deleted locally; cloud deletion RPC is unavailable on this project.'
            : 'Trip deleted. Existing Google Drive files were preserved unless you explicitly selected deletion.',
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Trip deletion failed before completion.';
      setDeleteError(msg);
      showNotice('error', msg);
    } finally {
      setBusyTripId(null);
    }
  };

  const handleRemoveOrphanLocal = () => {
    const trip = deleteTarget;
    if (!trip) return;
    if (!deleteLocalTrip(trip.id)) {
      setDeleteError('The trip was not present in the local workspace.');
      return;
    }
    removeTripData(trip.id);
    setDeleteTarget(null);
    setDeleteDriveFiles(false);
    setDeleteError(null);
    setCanRemoveOrphanLocal(false);
    setOpenMenuTripId(null);
    showNotice('success', 'Removed the unsynced trip from this browser.');
  };

  return (
    <CinematicBackground variant="trips">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 lg:pt-6 pb-20 lg:pb-12 space-y-6">
        {notice && (
          <div
            role="status"
            className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${
              notice.tone === 'success'
                ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-100'
                : 'border-red-400/35 bg-red-500/10 text-red-100'
            }`}
          >
            {notice.tone === 'success' ? <Check className="w-4 h-4 mt-0.5" /> : <X className="w-4 h-4 mt-0.5" />}
            <span>{notice.text}</span>
          </div>
        )}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--glass-border-subtle)] pb-5">
          <div className="space-y-1.5">
            <p className="text-xs font-medium tracking-[0.14em] uppercase text-[var(--accent-text)]">
              {user ? 'Account workspace · check sync status before leaving' : 'Guest workspace · saved in this browser'}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--text-primary)]">
              My Trips ({trips.filter((trip) => !trip.isArchived).length})
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
            {user && <button type="button" className="min-h-11 px-3 text-sm underline" onClick={() => window.dispatchEvent(new Event('aevyra-refresh-owned-trips'))}>Load missing cloud trips</button>}
            <button
              type="button"
              onClick={handleCreateNewBlankTrip}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-border-strong)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Blank Trip</span>
            </button>
            <Link
              to="/plan"
              className="aevyra-gold-btn min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Plan New Trip</span>
            </Link>
          </div>
        </header>

        {/* Glass Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <GlassCard variant="surface" className="p-4 sm:p-5 space-y-1">
            <span className="text-xs text-[var(--text-muted)]">Saved Itineraries</span>
            <p className="font-display text-3xl font-bold text-[var(--text-primary)]">
              <AnimatedCounter value={trips.filter((trip) => !trip.isArchived).length} />
            </p>
          </GlassCard>
          <GlassCard variant="surface" className="p-4 sm:p-5 space-y-1">
            <span className="text-xs text-[var(--text-muted)]">Scheduled Stops</span>
            <p className="font-display text-3xl font-bold text-[var(--text-primary)]">
              <AnimatedCounter value={totalStops} />
            </p>
          </GlassCard>
          <GlassCard variant="surface" className="p-4 sm:p-5 space-y-1">
            <span className="text-xs text-[var(--text-muted)]">Combined Planned Budget</span>
            <p className="font-display text-3xl font-bold text-[var(--accent-text)]">
              <AnimatedCounter value={totalBudgetInr} prefix="₹" formatIndian />
            </p>
          </GlassCard>
        </div>

        {activeJourneySession && activeJourneyTrip && (
          <GlassPanel
            variant="gold"
            goldBorder
            className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl aevyra-glass-inner border-[var(--glass-gold-border)] flex items-center justify-center text-[var(--accent-text)] shrink-0">
                <Compass className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                  {activeJourneySession.state === 'paused'
                    ? 'Paused Journey Ready to Resume'
                    : 'Active Journey in Progress'}
                </p>
                <p className="font-display text-lg sm:text-xl font-semibold text-[var(--text-primary)] truncate">
                  {activeJourneyTrip.title} · Day {activeJourneySession.currentDayNumber}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Pick up right where you left off with your schedule, expenses, and offline guide.
                </p>
              </div>
            </div>
            <Link
              to={`/journey/${encodeURIComponent(activeJourneyTrip.id)}`}
              className="aevyra-gold-btn min-h-[44px] px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              <span>Resume Journey</span>
            </Link>
          </GlassPanel>
        )}

        <div className="max-w-full min-w-0 overflow-x-auto">
          <GlassTabs
            ariaLabel="Filter trips by status"
            value={statusFilter}
            onChange={setStatusFilter}
            items={tabItems}
          />
        </div>

        {filteredTrips.length === 0 ? (
          <GlassEmptyState
            icon={<Compass className="w-6 h-6" aria-hidden="true" />}
            title={`No ${statusFilter === 'all' ? '' : `${statusFilter} `}journeys yet`}
            description="Start crafting a new itinerary across India to see it listed here with tracked stop progress, members, and budget planning."
            action={
              <>
                <button
                  type="button"
                  onClick={handleCreateNewBlankTrip}
                  className="aevyra-gold-btn min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Create a Trip</span>
                </button>
                {statusFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter('all')}
                    className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer transition-colors"
                  >
                    Show All Trips
                  </button>
                )}
              </>
            }
          />
        ) : (
          <GlassStaggerContainer className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6 min-w-0">
            {filteredTrips.map((trip) => {
              const {summary, stopCount} = toTripSummary(trip);
              const sess = getSessionForTrip(trip.id);
              const completedStopCount = trip.days.reduce(
                (acc, day) =>
                  acc +
                  day.activities.filter(
                    (act) =>
                      Boolean(act.completed) ||
                      sess?.activityStates[act.id]?.status === 'completed',
                  ).length,
                0,
              );
              return (
              <GlassStaggerItem key={trip.id}>
                <div className="relative">
                  <button
                    type="button"
                    aria-label={`Actions for ${trip.title}`}
                    aria-expanded={openMenuTripId === trip.id}
                    onClick={(event) => {
                      event.stopPropagation();
                      setOpenMenuTripId((current) => (current === trip.id ? null : trip.id));
                    }}
                    className="absolute right-4 top-4 z-30 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full bg-slate-950/65 backdrop-blur-md border border-white/25 text-white hover:bg-slate-950/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)]"
                  >
                    <Ellipsis className="w-5 h-5" aria-hidden="true" />
                  </button>
                  {openMenuTripId === trip.id && (
                    <div className="absolute right-4 top-16 z-40 w-52 rounded-2xl border border-[var(--glass-border-strong)] bg-[var(--surface-elevated)]/95 backdrop-blur-xl p-1.5 shadow-2xl">
                      {[
                        {label: 'View Trip', icon: Eye, action: () => navigate(`/journey/${encodeURIComponent(trip.id)}`)},
                        {label: 'Edit Trip', icon: Edit3, action: () => navigate(`/plan?trip=${encodeURIComponent(trip.id)}`)},
                        {label: 'Rename Trip', icon: Pencil, action: () => { setRenameTripId(trip.id); setRenameValue(trip.title); }},
                        {label: 'Duplicate Trip', icon: Copy, action: () => { const copy = duplicateTrip(trip.id); if (copy) { setOpenMenuTripId(null); showNotice('success', 'Trip duplicated.'); navigate(`/plan?trip=${encodeURIComponent(copy.id)}`); } }},
                        {label: 'Share Trip', icon: Share2, action: () => navigate(`/trips/${encodeURIComponent(trip.id)}/collaborate`)},
                        {label: trip.isArchived ? 'Unarchive Trip' : 'Archive Trip', icon: Archive, action: () => { archiveTrip(trip.id); setOpenMenuTripId(null); showNotice('success', trip.isArchived ? 'Trip unarchived.' : 'Trip archived.'); }},
                        {label: trip.cloudOwnerId && trip.cloudOwnerId !== user?.id ? 'Leave Trip' : 'Delete Trip', icon: trip.cloudOwnerId && trip.cloudOwnerId !== user?.id ? LogOut : Trash2, action: () => { setDeleteTarget(trip); setDeleteDriveFiles(false); setOpenMenuTripId(null); }},
                      ].map(({label, icon: Icon, action}) => (
                        <button
                          key={label}
                          type="button"
                          onClick={(event) => { event.stopPropagation(); action(); }}
                          className={`w-full min-h-[42px] flex items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${label === 'Delete Trip' || label === 'Leave Trip' ? 'text-red-200 hover:bg-red-500/15' : 'text-[var(--text-primary)] hover:bg-[var(--glass-hover)]'}`}
                        >
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <GlassTripCard
                    trip={summary}
                    stopCount={stopCount}
                    daysCount={trip.days.length}
                    completedStopCount={completedStopCount}
                    travellersCount={trip.travellers}
                    journeyState={sess?.state}
                    onSelectTrip={setActiveTripId}
                    onStartJourney={handleLaunchJourney}
                  />
                </div>
                </GlassStaggerItem>
              );
            })}
          </GlassStaggerContainer>
        )}

        {renameTripId && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Rename trip">
            <button type="button" className="fixed inset-0 bg-slate-950/70 backdrop-blur-md cursor-default" aria-label="Close rename dialog" onClick={() => setRenameTripId(null)} />
            <div className="relative z-10 w-full max-w-md rounded-3xl aevyra-glass-strong border border-[var(--glass-gold-border)] p-5 space-y-4 shadow-2xl">
              <div><h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">Rename Trip</h2><p className="text-sm text-[var(--text-secondary)] mt-1">Choose a name for this itinerary.</p></div>
              <input autoFocus value={renameValue} onChange={(event) => setRenameValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') handleRename(); }} className="w-full min-h-[44px] rounded-xl bg-[var(--surface)] border border-[var(--glass-border)] px-3 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)]" maxLength={120} />
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setRenameTripId(null)} className="min-h-[44px] px-4 rounded-full aevyra-glass-inner text-sm font-semibold">Cancel</button><button type="button" onClick={handleRename} disabled={!renameValue.trim()} className="min-h-[44px] px-4 rounded-full aevyra-gold-btn text-sm font-semibold disabled:opacity-50">Save name</button></div>
            </div>
          </div>
        )}

        {deleteTarget && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-label={`Delete ${deleteTarget.title}`}>
            <button type="button" className="fixed inset-0 bg-slate-950/70 backdrop-blur-md cursor-default" aria-label="Close delete dialog" onClick={() => { setDeleteTarget(null); setDeleteError(null); setCanRemoveOrphanLocal(false); }} />
            <div className="relative z-10 w-full max-w-md rounded-3xl aevyra-glass-strong border border-red-400/40 p-5 space-y-4 shadow-2xl">
              <div><h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">{deleteTarget.cloudOwnerId && deleteTarget.cloudOwnerId !== user?.id ? 'Leave shared trip?' : 'Delete trip permanently?'}</h2><p className="text-sm text-[var(--text-secondary)] mt-1">{deleteTarget.cloudOwnerId && deleteTarget.cloudOwnerId !== user?.id ? 'You will leave this shared trip. The owner and other members are not affected.' : `“${deleteTarget.title}” and its saved itinerary data will be removed. This cannot be undone.`}</p></div>
              {user && deleteTarget.cloudOwnerId === user.id && (
                <label className="flex items-start gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--surface)]/60 p-3 text-sm text-[var(--text-secondary)] cursor-pointer">
                  <input type="checkbox" checked={deleteDriveFiles} onChange={(event) => setDeleteDriveFiles(event.target.checked)} className="mt-1 accent-red-500" />
                  <span><strong className="text-[var(--text-primary)]">Also delete my Google Drive files</strong><br />Unchecked by default. Disconnecting or deleting a trip otherwise preserves existing Drive files.</span>
                </label>
              )}
              {deleteError && (
                <div role="alert" className="rounded-2xl border border-red-400/40 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-100">
                  {deleteError}
                </div>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => { setDeleteTarget(null); setDeleteError(null); setCanRemoveOrphanLocal(false); }} className="min-h-[44px] px-4 rounded-full aevyra-glass-inner text-sm font-semibold">Cancel</button>
                {canRemoveOrphanLocal && (
                  <button type="button" onClick={handleRemoveOrphanLocal} className="min-h-[44px] px-4 rounded-full bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold">Remove from this browser</button>
                )}
                <button type="button" onClick={() => void handleConfirmDelete()} disabled={busyTripId === deleteTarget.id} className="min-h-[44px] px-4 rounded-full bg-red-600 hover:bg-red-500 text-white text-sm font-semibold disabled:opacity-60">{busyTripId === deleteTarget.id ? 'Working…' : deleteTarget.cloudOwnerId && deleteTarget.cloudOwnerId !== user?.id ? 'Leave trip' : 'Delete permanently'}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </CinematicBackground>
  );
}
