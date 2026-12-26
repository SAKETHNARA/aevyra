import {useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  ArrowRight,
  Bookmark,
  Compass,
  Info,
  MapPin,
  Mountain,
  Plus,
  Sparkles,
} from 'lucide-react';
import {
  GlassCard,
  GlassDestinationCard,
  GlassStaggerContainer,
  GlassStaggerItem,
  GlassTabs,
} from '../glass';
import {DestinationMedia} from '../ui/DestinationMedia';
import {SAMPLE_DESTINATIONS} from '../../data/destinations';
import {
  placeFromCuratedDestination,
  placeFromSavedSnapshot,
} from '../../services/maps/placeDetailsService';
import {useSavedDestinations} from '../../store/savedStore';
import {usePlaceInfo} from '../../store/placeInfoStore';
import {useItineraryStops} from '../../store/itineraryStore';
import {destinationToItineraryCandidate} from './dashboardUtils';
import destLadakhImg from '../../assets/images/dest_ladakh_pangong_1797095746070.jpg';
import destHyderabadImg from '../../assets/images/dest_hyderabad_charminar_1797124373753.jpg';
import destCoorgImg from '../../assets/images/dest_coorg_highlands_1797124372959.jpg';

type ShowcaseTab = 'recommended' | 'saved' | 'weekend' | 'corridors';

const CURATED_COLLECTIONS = [
  {
    id: 'alpine',
    title: 'High-Altitude Himalayan Passes',
    subtitle: 'Ladakh, Manali & Kashmir alpine valleys crafted for scenic acclimatized pacing.',
    query: 'Mountains',
    imageUrl: destLadakhImg,
    icon: Mountain,
  },
  {
    id: 'heritage',
    title: 'Royal Sandstone & Deccan Heritage',
    subtitle: 'Jaipur hill forts and Hyderabad twilight stonework paired with slow bazaar trails.',
    query: 'Heritage',
    imageUrl: destHyderabadImg,
    icon: Compass,
  },
  {
    id: 'retreats',
    title: 'Misty Estates & Coastal Coves',
    subtitle: 'Munnar shola ridges, Coorg coffee mist, and serene South Goa crescents.',
    query: 'Tea',
    imageUrl: destCoorgImg,
    icon: Sparkles,
  },
];

export function SavedAndRecommendedSection() {
  const {savedIds, savedPlaceSnapshots, isSaved, toggleSaved} = useSavedDestinations();
  const {openPlaceInfo} = usePlaceInfo();
  const {openAddToItineraryModal} = useItineraryStops();

  const [activeTab, setActiveTab] = useState<ShowcaseTab>('recommended');

  const trending = useMemo(
    () => SAMPLE_DESTINATIONS.filter((d) => d.isTrending).slice(0, 6),
    [],
  );

  const weekendEscapes = useMemo(
    () => SAMPLE_DESTINATIONS.filter((d) => d.isWeekendGetaway).slice(0, 6),
    [],
  );

  const nearbyCorridors = useMemo(() => {
    const ids = ['manali', 'ladakh', 'hyderabad'];
    const map = new Map(SAMPLE_DESTINATIONS.map((d) => [d.id, d]));
    return ids.map((id) => map.get(id)).filter((d): d is NonNullable<typeof d> => Boolean(d));
  }, []);

  const {savedCuratedDestinations, savedCustomSnapshots} = useMemo(() => {
    const destMap = new Map(SAMPLE_DESTINATIONS.map((d) => [d.id, d]));
    const curated: typeof SAMPLE_DESTINATIONS = [];
    const custom: Array<(typeof savedPlaceSnapshots)[string]> = [];

    for (const id of savedIds) {
      const match = destMap.get(id);
      if (match) {
        curated.push(match);
      } else if (savedPlaceSnapshots[id]) {
        custom.push(savedPlaceSnapshots[id]);
      }
    }
    return {savedCuratedDestinations: curated, savedCustomSnapshots: custom};
  }, [savedIds, savedPlaceSnapshots]);

  const tabItems: Array<{id: ShowcaseTab; label: string}> = [
    {id: 'recommended', label: 'Recommended'},
    {id: 'saved', label: `Saved (${savedIds.length})`},
    {id: 'weekend', label: 'Weekend Getaways'},
    {id: 'corridors', label: 'Nearby Corridors'},
  ];

  return (
    <div className="space-y-10 sm:space-y-12">
      {/* Cinematic Recommended & Saved Destinations Showcase */}
      <section aria-label="Recommended and Saved Destinations" className="space-y-5 sm:space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <p className="text-xs font-medium text-[var(--accent-text)]">
              Curated Indian Catalog · Inspect details or add directly to any trip
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
              Destinations &amp; Saved Shortlist
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <GlassTabs
              items={tabItems}
              value={activeTab}
              onChange={setActiveTab}
              ariaLabel="Filter dashboard destinations"
            />
            <Link
              to="/explore"
              className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] hover:underline whitespace-nowrap shrink-0"
            >
              <span>Explore all</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {activeTab === 'recommended' && (
          <GlassStaggerContainer className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
            {trending.map((dest) => (
              <GlassStaggerItem key={`rec-${dest.id}`}>
                <GlassDestinationCard
                  destination={dest}
                  saved={isSaved(dest.id)}
                  onToggleSaved={toggleSaved}
                  onInspect={(d) => openPlaceInfo(placeFromCuratedDestination(d))}
                  onAddToItinerary={(d) =>
                    openAddToItineraryModal(destinationToItineraryCandidate(d))
                  }
                  actionTo={`/explore?selected=${dest.id}`}
                  actionLabel="View Details"
                />
              </GlassStaggerItem>
            ))}
          </GlassStaggerContainer>
        )}

        {activeTab === 'weekend' && (
          <GlassStaggerContainer className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
            {weekendEscapes.map((dest) => (
              <GlassStaggerItem key={`wknd-${dest.id}`}>
                <GlassDestinationCard
                  destination={dest}
                  saved={isSaved(dest.id)}
                  onToggleSaved={toggleSaved}
                  onInspect={(d) => openPlaceInfo(placeFromCuratedDestination(d))}
                  onAddToItinerary={(d) =>
                    openAddToItineraryModal(destinationToItineraryCandidate(d))
                  }
                  actionTo={`/plan?dest=${encodeURIComponent(dest.name)}`}
                  actionLabel="Plan 3d"
                  compact
                />
              </GlassStaggerItem>
            ))}
          </GlassStaggerContainer>
        )}

        {activeTab === 'saved' && (
          <>
            {savedCuratedDestinations.length === 0 && savedCustomSnapshots.length === 0 ? (
              <GlassCard
                variant="medium"
                className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 max-w-md">
                  <p className="text-xs font-medium text-[var(--accent-text)] inline-flex items-center gap-1.5">
                    <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Saved Shortlist Empty</span>
                  </p>
                  <h3 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                    Bookmark places as you explore India
                  </h3>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                    Tap the bookmark button on any destination or nearby attraction to pin it here
                    for fast itinerary building.
                  </p>
                </div>
                <Link
                  to="/explore"
                  className="aevyra-gold-btn min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 w-fit shrink-0"
                >
                  <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Explore Destinations</span>
                </Link>
              </GlassCard>
            ) : (
              <div className="space-y-5">
                {savedCuratedDestinations.length > 0 && (
                  <GlassStaggerContainer className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
                    {savedCuratedDestinations.map((dest) => (
                      <GlassStaggerItem key={`saved-${dest.id}`}>
                        <GlassDestinationCard
                          destination={dest}
                          saved={isSaved(dest.id)}
                          onToggleSaved={toggleSaved}
                          onInspect={(d) => openPlaceInfo(placeFromCuratedDestination(d))}
                          onAddToItinerary={(d) =>
                            openAddToItineraryModal(destinationToItineraryCandidate(d))
                          }
                          actionTo={`/explore?selected=${dest.id}`}
                          actionLabel="View Details"
                        />
                      </GlassStaggerItem>
                    ))}
                  </GlassStaggerContainer>
                )}

                {savedCustomSnapshots.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {savedCustomSnapshots.map((snap) => (
                      <GlassCard
                        key={`snap-${snap.id}`}
                        variant="surface"
                        interactive
                        className="p-4 flex flex-col justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-[11px] font-medium text-[var(--accent-text)] truncate">
                            {snap.category || 'Saved Place'}
                          </p>
                          <h3 className="font-display text-xl font-semibold text-[var(--text-primary)] truncate">
                            {snap.name}
                          </h3>
                          <p className="text-xs text-[var(--text-muted)] truncate">
                            {snap.location}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--glass-border-subtle)] text-xs">
                          <button
                            type="button"
                            onClick={() => openPlaceInfo(placeFromSavedSnapshot(snap))}
                            className="inline-flex items-center gap-1 font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-text)] cursor-pointer"
                          >
                            <Info className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>View Details</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              openAddToItineraryModal({
                                placeId: snap.id,
                                name: snap.name,
                                location: snap.location,
                                category: snap.category || 'Attraction',
                                lat: snap.lat ?? 20.5937,
                                lng: snap.lng ?? 78.9629,
                                googleMapsUrl: snap.googleMapsUrl,
                                sourceSurface: 'saved',
                              })
                            }
                            className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Add to Trip</span>
                          </button>
                        </div>
                      </GlassCard>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {activeTab === 'corridors' && (
          <GlassStaggerContainer className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
            {nearbyCorridors.map((dest) => (
              <GlassStaggerItem key={`corridor-${dest.id}`}>
                <article
                  className="group relative rounded-[var(--radius-glass)] overflow-hidden border border-[var(--glass-border)] hover:border-[var(--glass-border-strong)] aevyra-card-glow bg-[var(--surface)] min-h-[290px] h-full flex flex-col justify-between transition-all duration-300 hover:-translate-y-1"
                >
                  <div className="absolute inset-0">
                    <DestinationMedia
                      imageUrl={dest.imageUrl}
                      illustrationVariant={dest.illustrationVariant}
                      alt={`${dest.name} surrounding corridor`}
                      className="transition-transform duration-500 group-hover:scale-[1.05]"
                    />
                  </div>
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-slate-950/88 via-slate-950/32 to-slate-950/25 pointer-events-none"
                    aria-hidden="true"
                  />

                  <div className="relative z-10 p-4 flex items-center justify-between gap-2 text-xs text-white/90">
                    <span className="font-medium text-[var(--primary-light)]">
                      {dest.region} India
                    </span>
                    <span className="font-mono-tabular text-white/85">
                      {dest.coordinates.lat.toFixed(2)}°N, {dest.coordinates.lng.toFixed(2)}°E
                    </span>
                  </div>

                  <div className="relative z-10 m-3 rounded-[var(--radius-md)] bg-slate-950/52 backdrop-blur-xl border border-white/18 p-4 space-y-3">
                    <h3 className="font-display text-2xl font-semibold text-white">
                      {dest.name} Surroundings
                    </h3>
                    <ul className="space-y-1.5 text-xs text-white/90">
                      {dest.nearbyAttractions.map((spot) => (
                        <li key={spot} className="flex items-center gap-2">
                          <MapPin
                            className="w-3.5 h-3.5 text-[var(--primary-light)] shrink-0"
                            aria-hidden="true"
                          />
                          <span>{spot}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="pt-2 border-t border-white/15 flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          openAddToItineraryModal(destinationToItineraryCandidate(dest))
                        }
                        className="inline-flex items-center gap-1 font-semibold text-[var(--primary-light)] hover:underline cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Add to Itinerary</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openPlaceInfo(placeFromCuratedDestination(dest))}
                        className="font-medium text-white/85 hover:text-[var(--primary-light)] transition-colors underline underline-offset-4 cursor-pointer"
                      >
                        Place Info
                      </button>
                    </div>
                  </div>
                </article>
              </GlassStaggerItem>
            ))}
          </GlassStaggerContainer>
        )}
      </section>

      {/* Curated Travel Collections */}
      <section aria-label="Curated Travel Collections" className="space-y-4">
        <div className="space-y-1 max-w-2xl">
          <p className="text-xs font-medium text-[var(--accent-text)]">
            Curated Themes · Across India&apos;s Terrains
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
            Travel Collections
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
          {CURATED_COLLECTIONS.map((col) => {
            const Icon = col.icon;
            return (
              <Link
                key={col.id}
                to={`/explore?q=${encodeURIComponent(col.query)}`}
                className="block group rounded-[var(--radius-glass)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <GlassCard
                  variant="surface"
                  interactive
                  className="overflow-hidden h-full flex flex-col"
                >
                  <div className="relative h-36 overflow-hidden">
                    <DestinationMedia
                      imageUrl={col.imageUrl}
                      alt={col.title}
                      className="transition-transform duration-500 group-hover:scale-[1.06]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/78 via-slate-950/15 to-transparent pointer-events-none" />
                    <div className="absolute bottom-3 left-3.5 w-9 h-9 rounded-[var(--radius-md)] bg-slate-950/55 backdrop-blur-md border border-white/20 flex items-center justify-center text-[var(--primary-light)]">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                  </div>
                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)] transition-colors">
                        {col.title}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {col.subtitle}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)]">
                      <span>Browse collection</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </GlassCard>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
