import {Link, useNavigate} from 'react-router-dom';
import {
  Bookmark,
  CheckCircle2,
  Compass,
  CreditCard,
  ExternalLink,
  Image as ImageIcon,
  Info,
  MapPin,
  Settings,
  Sparkles,
  LogOut,
} from 'lucide-react';
import {SAMPLE_DESTINATIONS} from '../data/destinations';
import {useSavedDestinations} from '../store/savedStore';
import {usePlaceInfo} from '../store/placeInfoStore';
import {
  placeFromCuratedDestination,
  placeFromSavedSnapshot,
} from '../services/maps/placeDetailsService';
import {safeExternalHttpUrl} from '../utils/safeUrl';
import {useAuth} from '../store/authStore';
import {useItineraryStops} from '../store/itineraryStore';
import {useJourney} from '../store/journeyStore';
import {getAccountInitials} from '../services/auth/authContracts';
import {
  CinematicBackground,
  GlassBadge,
  GlassDestinationCard,
  GlassEmptyState,
  GlassFeatureTile,
  GlassPanel,
  GlassStaggerContainer,
  GlassStaggerItem,
} from '../components/glass';

export function ProfilePage() {
  const navigate = useNavigate();
  const {loading: authLoading, user, displayName, signOut} = useAuth();
  const {trips} = useItineraryStops();
  const {expenses, memories} = useJourney();
  const {
    savedIds,
    visitedIds,
    savedPlaceSnapshots,
    preferredStartLocation,
    toggleSaved,
    toggleVisited,
  } = useSavedDestinations();
  const {openPlaceInfo} = usePlaceInfo();

  const sampleIds = new Set(SAMPLE_DESTINATIONS.map((d) => d.id));
  const savedDestinations = SAMPLE_DESTINATIONS.filter((d) => savedIds.includes(d.id));
  const visitedDestinations = SAMPLE_DESTINATIONS.filter((d) => visitedIds.includes(d.id));

  const savedNearbySnapshots = savedIds
    .filter((id) => !sampleIds.has(id) && savedPlaceSnapshots[id])
    .map((id) => savedPlaceSnapshots[id]);

  const visitedNearbySnapshots = visitedIds
    .filter((id) => !sampleIds.has(id) && savedPlaceSnapshots[id])
    .map((id) => savedPlaceSnapshots[id]);

  const totalSavedCount = savedDestinations.length + savedNearbySnapshots.length;
  const totalVisitedCount = visitedDestinations.length + visitedNearbySnapshots.length;
  const accountName = displayName || user?.email?.split('@')[0] || 'Guest Explorer';
  const initials = getAccountInitials(displayName, user?.email);
  const handleSignOut = async () => {
    const result = await signOut();
    if (result.ok) navigate('/');
  };

  return (
    <CinematicBackground variant="profile">
      <div className="min-w-0 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 lg:pt-6 pb-20 lg:pb-12 space-y-8">
        {/* Floating Frosted Glass Explorer Header */}
        <GlassPanel
          variant="surface"
          goldBorder
          aria-labelledby="profile-page-title"
          className="p-5 sm:p-6 space-y-5 aevyra-card-glow"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="flex items-center gap-4 min-w-0">
              <div
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center font-display text-2xl sm:text-3xl font-semibold text-[var(--text-on-gold)] ring-2 ring-[var(--accent-earth)]/70 shadow-[0_12px_30px_-8px_var(--gold-glow)] shrink-0"
                style={{backgroundImage: 'var(--gold-gradient)'}}
                aria-hidden="true"
              >
                {initials}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <GlassBadge variant="accent">{authLoading ? 'Checking account…' : user ? 'Authenticated Account' : 'Local Guest Mode'}</GlassBadge>
                  <span className="text-[11px] font-medium text-[var(--text-muted)]">
                    {user ? 'Supabase session active' : 'Private guest data stays on this device'}
                  </span>
                </div>
                <h1 id="profile-page-title" className="font-display text-2xl sm:text-3xl font-semibold leading-tight text-[var(--text-primary)] break-words">
                  {accountName}
                </h1>
                {user?.email && <p className="text-xs text-[var(--accent-text)] truncate">{user.email}</p>}
                <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                  Start Origin: {preferredStartLocation}, India · Preferred Pace: Calm &amp; Scenic
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                to="/settings"
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-border-strong)] text-xs font-semibold text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                <Settings className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Settings</span>
              </Link>
              {user ? (
                <button type="button" onClick={() => void handleSignOut()} className="aevyra-gold-btn min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]">
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              ) : (
                <Link to="/login?redirect=%2Fprofile" className="aevyra-gold-btn min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]">
                  <span>Sign In</span>
                </Link>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 pt-4 border-t border-[var(--glass-border-subtle)] text-xs">
            <div className="rounded-xl aevyra-glass-inner p-3.5 flex items-center justify-between gap-2">
              <span className="text-[var(--text-muted)]">Saved Places</span>
              <span className="font-mono-tabular font-bold text-base text-[var(--text-primary)]">
                {totalSavedCount}
              </span>
            </div>
            <div className="rounded-xl aevyra-glass-inner p-3.5 flex items-center justify-between gap-2">
              <span className="text-[var(--text-muted)]">Visited Log</span>
              <span className="font-mono-tabular font-bold text-base text-[var(--text-primary)]">
                {totalVisitedCount}
              </span>
            </div>
            <div className="rounded-xl aevyra-glass-inner p-3.5 flex items-center justify-between gap-2">
              <span className="text-[var(--text-muted)]">Home Origin</span>
              <span className="font-semibold text-[var(--accent-text)] truncate">
                {preferredStartLocation}
              </span>
            </div>
            <div className="rounded-xl aevyra-glass-inner p-3.5 flex items-center justify-between gap-2">
              <span className="text-[var(--text-muted)]">My Trips</span>
              <span className="font-mono-tabular font-bold text-base text-[var(--text-primary)]">{user ? trips.length : 0}</span>
            </div>
            <div className="rounded-xl aevyra-glass-inner p-3.5 flex items-center justify-between gap-2">
              <span className="text-[var(--text-muted)]">Records</span>
              <span className="font-mono-tabular font-bold text-base text-[var(--text-primary)]">{user ? expenses.length + memories.length : 0}</span>
            </div>
          </div>
        </GlassPanel>

        {/* Glass Feature Tiles for Workspace Modules */}
        <section className="space-y-3">
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            Workspace Sections
          </h2>
          <GlassStaggerContainer className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <GlassStaggerItem>
              <Link to="/memories" className="block h-full">
                <GlassFeatureTile
                  icon={<ImageIcon className="w-4 h-4" aria-hidden="true" />}
                  title="Memories"
                  description="Trip photo & video archive"
                />
              </Link>
            </GlassStaggerItem>
            <GlassStaggerItem>
              <Link to="/expenses" className="block h-full">
                <GlassFeatureTile
                  icon={<CreditCard className="w-4 h-4" aria-hidden="true" />}
                  title="Expenses"
                  description="INR budget & group split"
                />
              </Link>
            </GlassStaggerItem>
            <GlassStaggerItem>
              <Link to="/assistant" className="block h-full">
                <GlassFeatureTile
                  icon={<Sparkles className="w-4 h-4" aria-hidden="true" />}
                  title="AI Assistant"
                  description="India route Q&A preview"
                />
              </Link>
            </GlassStaggerItem>
            <GlassStaggerItem>
              <Link to="/settings" className="block h-full">
                <GlassFeatureTile
                  icon={<Compass className="w-4 h-4" aria-hidden="true" />}
                  title="Preferences"
                  description="Theme, palette & language"
                />
              </Link>
            </GlassStaggerItem>
          </GlassStaggerContainer>
        </section>

        {/* Saved & Visited Full-Bleed Glass Destination Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-semibold inline-flex items-center gap-2 text-[var(--text-primary)]">
                <Bookmark className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Saved Destinations ({totalSavedCount})</span>
              </h2>
              <Link
                to="/explore"
                className="text-xs font-semibold text-[var(--accent-text)] hover:underline"
              >
                Explore more
              </Link>
            </div>
            {totalSavedCount === 0 ? (
              <GlassEmptyState
                icon={<Bookmark className="w-5 h-5" aria-hidden="true" />}
                title="No Saved Destinations Yet"
                description="Bookmark places on Home or Explore to curate your personal India shortlist."
                action={
                  <Link
                    to="/explore"
                    className="aevyra-gold-btn min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Browse Destinations</span>
                  </Link>
                }
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
                {savedDestinations.map((d) => (
                  <GlassDestinationCard
                    key={d.id}
                    destination={d}
                    saved
                    onToggleSaved={toggleSaved}
                    onInspect={(dest) => openPlaceInfo(placeFromCuratedDestination(dest))}
                    actionTo={`/explore?selected=${d.id}`}
                    actionLabel="Open Guide"
                    compact
                  />
                ))}
                {savedNearbySnapshots.map((snap) => (
                  <GlassPanel key={snap.id} variant="surface" goldBorder className="p-4 space-y-2.5">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent-text)]">
                        {snap.category || 'Nearby Attraction'}
                      </p>
                      <h3 className="font-display text-lg font-semibold text-[var(--text-primary)] truncate">
                        {snap.name}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] flex items-start gap-1 mt-0.5">
                        <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)] mt-0.5 shrink-0" />
                        <span className="line-clamp-2">{snap.location}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openPlaceInfo(placeFromSavedSnapshot(snap))}
                    className="aevyra-gold-btn min-h-[44px] px-3.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        <Info className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Full Info</span>
                      </button>
                      {safeExternalHttpUrl(snap.googleMapsUrl) && (
                        <a
                          href={safeExternalHttpUrl(snap.googleMapsUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                    className="min-h-[44px] px-3 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                        >
                          <span>Google Maps</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleSaved(snap.id)}
                    className="min-h-[44px] px-3 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        Remove Saved
                      </button>
                    </div>
                  </GlassPanel>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-semibold inline-flex items-center gap-2 text-[var(--text-primary)]">
                <CheckCircle2 className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Visited Places ({totalVisitedCount})</span>
              </h2>
            </div>
            {totalVisitedCount === 0 ? (
              <GlassEmptyState
                icon={<CheckCircle2 className="w-5 h-5" aria-hidden="true" />}
                title="Your Travel Log Awaits"
                description="Mark places as visited from the Explore place inspector to track your journeys across India."
                action={
                  <Link
                    to="/explore"
                    className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    <span>Explore India</span>
                  </Link>
                }
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
                {visitedDestinations.map((d) => (
                  <div key={d.id} className="space-y-2">
                    <GlassDestinationCard
                      destination={d}
                      onInspect={(dest) => openPlaceInfo(placeFromCuratedDestination(dest))}
                      actionTo={`/explore?selected=${d.id}`}
                      actionLabel="Revisit"
                      compact
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => toggleVisited(d.id)}
                        className="min-h-[38px] px-3.5 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                      >
                        Unmark {d.name}
                      </button>
                    </div>
                  </div>
                ))}
                {visitedNearbySnapshots.map((snap) => (
                  <GlassPanel key={snap.id} variant="surface" goldBorder className="p-4 space-y-2.5">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent-text)]">
                        {snap.category || 'Visited Place'}
                      </p>
                      <h3 className="font-display text-lg font-semibold text-[var(--text-primary)] truncate">
                        {snap.name}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] flex items-start gap-1 mt-0.5">
                        <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)] mt-0.5 shrink-0" />
                        <span className="line-clamp-2">{snap.location}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openPlaceInfo(placeFromSavedSnapshot(snap))}
                        className="aevyra-gold-btn min-h-[38px] px-3.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Info className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Full Info</span>
                      </button>
                      {safeExternalHttpUrl(snap.googleMapsUrl) && (
                        <a
                          href={safeExternalHttpUrl(snap.googleMapsUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[38px] px-3 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1 transition-colors"
                        >
                          <span>Google Maps</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleVisited(snap.id)}
                        className="min-h-[38px] px-3 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                      >
                        Unmark {snap.name}
                      </button>
                    </div>
                  </GlassPanel>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </CinematicBackground>
  );
}
