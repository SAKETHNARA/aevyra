import React, {lazy, Suspense, useEffect, useMemo, useRef, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {motion} from 'motion/react';
import {
  ArrowRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Compass,
  MapPin,
  Mountain,
  Shuffle,
  Sparkles,
  Users,
} from 'lucide-react';
import {HERO_HIMALAYAS_IMAGE, SAMPLE_DESTINATIONS} from '../data/destinations';
import {DestinationMedia} from '../components/ui/DestinationMedia';
import {AevyraLogo} from '../components/ui/AevyraLogo';
import {CinematicBackground, GlassCard, GlassDestinationCard} from '../components/glass';
import {useTheme} from '../store/themeStore';
import {useLocale} from '../store/localeStore';
import {useSavedDestinations} from '../store/savedStore';
import {usePlaceInfo} from '../store/placeInfoStore';
import {placeFromCuratedDestination} from '../services/maps/placeDetailsService';
import destLadakhImg from '../assets/images/dest_ladakh_pangong_1797095746070.jpg';
import destHyderabadImg from '../assets/images/dest_hyderabad_charminar_1797124373753.jpg';
import destCoorgImg from '../assets/images/dest_coorg_highlands_1797124372959.jpg';

const HimalayanMountainScene = lazy(
  () => import('../components/three/HimalayanMountainScene'),
);

const CAROUSEL_IDS = ['ladakh', 'jaipur', 'munnar', 'manali', 'goa', 'kashmir'];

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

function toLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
function addDaysIso(base: Date, days: number): string {
  return toLocalIsoDate(new Date(base.getFullYear(), base.getMonth(), base.getDate() + days));
}

export function HomePage() {
  const navigate = useNavigate();
  const {prefs} = useTheme();
  const {t} = useLocale();
  const {isSaved, toggleSaved} = useSavedDestinations();
  const {openPlaceInfo} = usePlaceInfo();

  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const defaultDates = useMemo(() => {
    const now = new Date();
    return {
      startDate: addDaysIso(now, 7),
      endDate: addDaysIso(now, 10),
    };
  }, []);

  const [destinationInput, setDestinationInput] = useState('');
  const [startDate, setStartDate] = useState(defaultDates.startDate);
  const [endDate, setEndDate] = useState(defaultDates.endDate);
  const [travellers, setTravellers] = useState(2);
  const [plannerError, setPlannerError] = useState<string | null>(null);

  const heroSectionRef = useRef<HTMLElement>(null);
  const pointerRef = useRef({x: 0, y: 0});
  const scrollRef = useRef(0);
  const [heroInView, setHeroInView] = useState(true);

  useEffect(() => {
    const target = heroSectionRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        setHeroInView(entries.some((e) => e.isIntersecting));
      },
      {threshold: 0.05},
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const vh = window.innerHeight || 800;
      scrollRef.current = Math.min(1, Math.max(0, window.scrollY / vh));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, {passive: true});
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const carouselDestinations = useMemo(() => {
    const byId = new Map(SAMPLE_DESTINATIONS.map((d) => [d.id, d]));
    return CAROUSEL_IDS.map((id) => byId.get(id)).filter(
      (d): d is NonNullable<typeof d> => Boolean(d),
    );
  }, []);

  const [carouselIndex, setCarouselIndex] = useState(0);
  const [carouselDirection, setCarouselDirection] = useState<-1 | 1>(1);
  const visibleCarouselCards = useMemo(() => {
    const total = carouselDestinations.length;
    if (total === 0) return [];
    return [0, 1, 2].map((offset) => carouselDestinations[(carouselIndex + offset) % total]);
  }, [carouselDestinations, carouselIndex]);

  const activeFocusId = visibleCarouselCards[1]?.id ?? visibleCarouselCards[0]?.id;

  const stepCarousel = (dir: -1 | 1) => {
    const total = carouselDestinations.length;
    if (total === 0) return;
    setCarouselDirection(dir);
    setCarouselIndex((prev) => (prev + dir + total) % total);
  };

  const trending = useMemo(
    () => SAMPLE_DESTINATIONS.filter((d) => d.isTrending).slice(0, 6),
    [],
  );
  const nearbyEscapes = useMemo(() => {
    const ids = ['manali', 'ladakh', 'hyderabad'];
    const map = new Map(SAMPLE_DESTINATIONS.map((d) => [d.id, d]));
    return ids.map((id) => map.get(id)).filter((d): d is NonNullable<typeof d> => Boolean(d));
  }, []);
  const weekendEscapes = useMemo(
    () => SAMPLE_DESTINATIONS.filter((d) => d.isWeekendGetaway).slice(0, 6),
    [],
  );

  const handleJourneySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !endDate) {
      setPlannerError('Please choose both start and end travel dates.');
      return;
    }
    if (startDate < todayIso) {
      setPlannerError('Start date cannot be earlier than today.');
      return;
    }
    if (endDate < startDate) {
      setPlannerError('End date must be on or after your start date.');
      return;
    }
    if (!Number.isInteger(travellers) || travellers < 1 || travellers > 30) {
      setPlannerError('Traveller count must be a whole number between 1 and 30.');
      return;
    }

    setPlannerError(null);
    const params = new URLSearchParams();
    const cleanedDest = destinationInput.trim();
    if (cleanedDest) {
      params.set('dest', cleanedDest);
    }
    params.set('start', startDate);
    params.set('end', endDate);
    params.set('travellers', String(travellers));
    navigate(`/plan?${params.toString()}`);
  };

  const is3DActive = prefs.enable3D && !prefs.reducedMotion;

  return (
    <div className="text-[var(--text-primary)]">
      {/* 1. IMPERIAL HORIZON FULL-SCREEN 3D MOUNTAIN HERO */}
      <section
        ref={heroSectionRef}
        onPointerMove={(e) => {
          if (prefs.reducedMotion) return;
          const rect = e.currentTarget.getBoundingClientRect();
          pointerRef.current.x = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
          pointerRef.current.y = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
        }}
        onPointerLeave={() => {
          pointerRef.current.x = 0;
          pointerRef.current.y = 0;
        }}
        className="relative min-h-[100svh] flex flex-col justify-start sm:justify-between gap-5 sm:gap-0 overflow-hidden bg-[var(--hero-deep)] text-[var(--hero-text)] pt-safe-nav sm:pt-24 pb-24 sm:pb-12"
      >
        {/* Static Photographic Fallback Layer (matches 2.5D/3D panorama identically for 0ms first paint) */}
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          <img
            src={HERO_HIMALAYAS_IMAGE}
            alt="Snow-capped Himalayan peaks illuminated by golden sunrise light"
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
          {!is3DActive && (
            <svg
              viewBox="0 0 1440 720"
              className="absolute inset-0 w-full h-full opacity-85"
              preserveAspectRatio="none"
            >
              <path
                d="M350 670 C475 615 620 570 725 520 C795 485 655 445 615 415 C585 390 735 365 825 320"
                fill="none"
                stroke="var(--accent-text)"
                strokeWidth="2.4"
                strokeLinecap="round"
                opacity="0.88"
              />
              <circle cx="725" cy="520" r="5.5" fill="var(--accent-text)" />
              <circle cx="615" cy="415" r="4.5" fill="var(--accent-secondary)" />
            </svg>
          )}
        </div>

        {/* Genuine Layered Photorealistic 2.5D/3D Three.js Himalayan Sunrise Environment */}
        {is3DActive && (
          <div className="absolute inset-0 z-[1]">
            <Suspense fallback={null}>
              <HimalayanMountainScene
                reducedMotion={prefs.reducedMotion}
                enabled={prefs.enable3D}
                inView={heroInView}
                pointerRef={pointerRef}
                scrollRef={scrollRef}
                activeDestinationId={activeFocusId}
                onSelectPin={(pinId) => navigate(`/explore?selected=${pinId}`)}
              />
            </Suspense>
          </div>
        )}

        {/* Seamless Full-Section Feathered Vignettes & Localized Headline Radial Cushion (zero rectangular edges) */}
        <div
          className="absolute inset-x-0 top-0 h-32 z-[2] pointer-events-none bg-gradient-to-b from-[var(--hero-deep)]/54 via-[var(--hero-deep)]/16 to-transparent"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 z-[2] pointer-events-none bg-[radial-gradient(ellipse_78%_30%_at_50%_18%,rgba(16,13,14,0.68)_0%,rgba(16,13,14,0.44)_36%,rgba(16,13,14,0.16)_64%,rgba(16,13,14,0)_88%)] sm:bg-[radial-gradient(ellipse_50%_32%_at_50%_18%,rgba(16,13,14,0.68)_0%,rgba(16,13,14,0.42)_36%,rgba(16,13,14,0.14)_64%,rgba(16,13,14,0)_88%)]"
          aria-hidden="true"
        />
        <div
          className="absolute inset-x-0 bottom-0 h-48 z-[2] pointer-events-none bg-gradient-to-t from-[var(--hero-deep)]/82 via-[var(--hero-deep)]/26 to-transparent"
          aria-hidden="true"
        />

        {/* Upper Crest: Metallic Gold Infinite Journey Emblem + Two-Line Responsive Headline */}
        <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 text-center pointer-events-none">
          <div className="relative space-y-1.5 sm:space-y-3 [--primary-dark:var(--accent-earth)] [--primary:var(--accent-secondary)] [--primary-light:var(--accent-text)]">
            <motion.div
              initial={prefs.reducedMotion ? false : {opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              transition={{duration: 0.6, ease: [0.16, 1, 0.3, 1]}}
              className="flex items-center justify-center gap-3 sm:gap-4"
            >
              <span
                className="h-px w-10 sm:w-28 bg-gradient-to-r from-transparent to-[var(--accent-earth)]/90"
                aria-hidden="true"
              />
              <AevyraLogo size="sm" showWordmark={false} />
              <span
                className="h-px w-10 sm:w-28 bg-gradient-to-l from-transparent to-[var(--accent-earth)]/90"
                aria-hidden="true"
              />
            </motion.div>

            <motion.p
              initial={prefs.reducedMotion ? false : {opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              transition={{duration: 0.65, delay: 0.08, ease: [0.16, 1, 0.3, 1]}}
              className="text-[11px] sm:text-xs font-semibold tracking-[0.22em] text-[var(--accent-text)] uppercase [text-shadow:0_1px_10px_rgba(16,13,14,0.96),0_2px_22px_rgba(16,13,14,0.88)]"
            >
              {t.brandName} · {t.tagline}
            </motion.p>

            <motion.h1
              initial={prefs.reducedMotion ? false : {opacity: 0, y: 12}}
              animate={{opacity: 1, y: 0}}
              transition={{duration: 0.75, delay: 0.14, ease: [0.16, 1, 0.3, 1]}}
              className="font-display font-medium text-[var(--hero-text)] leading-[1.05] tracking-wide text-[clamp(2rem,5.2vw,3.85rem)] [text-wrap:balance] [text-shadow:0_2px_18px_rgba(16,13,14,0.94),0_1px_4px_rgba(16,13,14,0.96)]"
            >
              <span>{t.hero.headlinePrimary}</span>{' '}
              <span className="block sm:inline italic text-[var(--accent-text)]">{t.hero.headlineAccent}</span>
            </motion.h1>
          </div>
        </div>

        <div className="relative z-10 flex justify-center px-4 pointer-events-auto">
          <Link
            to="/dashboard"
            className="min-h-[44px] inline-flex items-center gap-2 rounded-full border border-[var(--accent-text)]/60 bg-[var(--hero-deep)]/48 px-5 py-2.5 text-sm font-semibold text-[var(--hero-text)] backdrop-blur-xl transition-all hover:border-[var(--accent-text)] hover:bg-[var(--hero-deep)]/72 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)]"
          >
            <span>Open Travel Workspace</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {/* Unobstructed Central Himalayan Scenery Window (compact on mobile, sweeping on desktop) */}
        <div className="h-3 sm:h-16 lg:h-24 pointer-events-none shrink-0" aria-hidden="true" />

        {/* Lower Floating Composition: Smoky-Black Transparent Glass Search Panel + 3D-Perspective Carousel */}
        <div className="relative z-10 w-full max-w-6xl mx-auto px-3 sm:px-6 space-y-4 sm:space-y-7">
          {/* 2. FLOATING HORIZONTAL SMOKY-BLACK GLASS TRIP SEARCH PANEL */}
          <form
            onSubmit={handleJourneySubmit}
            aria-label="Trip Search and Journey Planner"
            noValidate
            className="max-w-5xl mx-auto rounded-2xl lg:rounded-full bg-[linear-gradient(135deg,rgba(16,13,14,0.78)_0%,rgba(16,13,14,0.66)_52%,rgba(38,51,65,0.58)_100%)] backdrop-blur-2xl backdrop-saturate-[1.35] border border-[var(--accent-earth)]/55 hover:border-[var(--accent-secondary)]/80 transition-colors shadow-[0_24px_60px_-14px_rgba(16,13,14,0.88),inset_0_1px_0_rgba(237,191,113,0.24),inset_0_-1px_0_rgba(16,13,14,0.6)] px-3.5 py-3 sm:px-5 sm:py-3.5 lg:px-5 lg:py-2.5 text-[var(--hero-text)]"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 lg:gap-0 items-center">
              {/* Destination */}
              <div className="sm:col-span-2 lg:col-span-4 flex items-center gap-3 lg:px-4 lg:border-r lg:border-[var(--accent-earth)]/28 min-w-0">
                <MapPin className="w-5 h-5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <label
                    htmlFor="imperial-dest-input"
                    className="block text-[11px] font-medium text-[var(--hero-muted)]"
                  >
                    Destination (Demo Search)
                  </label>
                  <input
                    id="imperial-dest-input"
                    type="text"
                    list="imperial-demo-destinations"
                    value={destinationInput}
                    onChange={(e) => setDestinationInput(e.target.value)}
                    placeholder={t.hero.searchPlaceholder}
                    className="w-full bg-transparent text-sm text-[var(--hero-text)] placeholder:text-[var(--hero-muted)]/75 focus:outline-none py-0.5"
                  />
                  <datalist id="imperial-demo-destinations">
                    {SAMPLE_DESTINATIONS.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.state} · {d.category}
                      </option>
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Dates */}
              <div className="sm:col-span-2 lg:col-span-4 flex items-center gap-3 lg:px-4 lg:border-r lg:border-[var(--accent-earth)]/28 min-w-0">
                <Calendar className="w-5 h-5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                <div className="flex-1 grid grid-cols-2 gap-2 min-w-0">
                  <div className="min-w-0">
                    <label
                      htmlFor="imperial-start-date"
                      className="block text-[11px] font-medium text-[var(--hero-muted)]"
                    >
                      Start Date
                    </label>
                    <input
                      id="imperial-start-date"
                      type="date"
                      min={todayIso}
                      value={startDate}
                      onChange={(e) => {
                        const next = e.target.value;
                        setStartDate(next);
                        if (endDate && next > endDate) setEndDate(next);
                      }}
                      className="w-full bg-transparent text-xs sm:text-sm font-mono-tabular text-[var(--hero-text)] focus:outline-none py-0.5 [color-scheme:dark]"
                    />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor="imperial-end-date"
                      className="block text-[11px] font-medium text-[var(--hero-muted)]"
                    >
                      End Date
                    </label>
                    <input
                      id="imperial-end-date"
                      type="date"
                      min={startDate || todayIso}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full bg-transparent text-xs sm:text-sm font-mono-tabular text-[var(--hero-text)] focus:outline-none py-0.5 [color-scheme:dark]"
                    />
                  </div>
                </div>
              </div>

              {/* Travellers */}
              <div className="lg:col-span-2 flex items-center gap-3 lg:px-4 min-w-0">
                <Users className="w-5 h-5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <label
                    htmlFor="imperial-travellers"
                    className="block text-[11px] font-medium text-[var(--hero-muted)]"
                  >
                    Travellers
                  </label>
                  <input
                    id="imperial-travellers"
                    type="number"
                    min={1}
                    max={30}
                    value={travellers}
                    onChange={(e) => setTravellers(Number(e.target.value))}
                    className="w-full bg-transparent text-sm font-mono-tabular text-[var(--hero-text)] focus:outline-none py-0.5"
                  />
                </div>
              </div>

              {/* Gold Gradient Plan CTA */}
              <div className="lg:col-span-2 lg:pl-2">
                <button
                  type="submit"
                  className="aevyra-gold-btn w-full min-h-[44px] px-5 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t.hero.planBtn}
                </button>
              </div>
            </div>

            {plannerError && (
              <p role="alert" className="text-xs text-[var(--status-error)] pt-2 text-center">
                {plannerError}
              </p>
            )}
          </form>

          {/* Destination-Free Discovery Entry Point (Surprise Me) */}
          <div className="flex flex-wrap gap-3 justify-center">
            <Link to="/explore" className="min-h-11 inline-flex items-center px-5 rounded-full bg-[var(--hero-deep)]/80 text-[var(--hero-text)] text-sm font-semibold">Explore destinations</Link>
            <Link
              to="/surprise"
              className="group min-h-[46px] px-5 py-2.5 rounded-full bg-[var(--hero-deep)]/74 hover:bg-[var(--hero-deep)]/86 backdrop-blur-2xl backdrop-saturate-[1.35] border border-[var(--glass-gold-border)] hover:border-[var(--primary)] shadow-[0_14px_34px_-12px_rgba(16,13,14,0.82)] inline-flex flex-wrap items-center justify-center gap-2.5 text-xs sm:text-sm transition-all"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--primary-light)]">
                <Shuffle className="w-4 h-4 transition-transform group-hover:rotate-12" aria-hidden="true" />
                <span>Surprise Me</span>
              </span>
              <span className="text-[var(--hero-text)]/65 hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-[var(--hero-text)]/92">
                Not sure where to go? Match by budget, mood &amp; days
              </span>
              <ArrowRight
                className="w-4 h-4 text-[var(--primary-light)] transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          </div>

          {/* 3. PREMIUM 3D-PERSPECTIVE FLOATING DESTINATION CAROUSEL */}
          <div
            className="relative flex items-center gap-2 sm:gap-4"
            aria-label="Featured Indian Destinations Carousel"
          >
            <button
              type="button"
              onClick={() => stepCarousel(-1)}
              aria-label="Previous Indian destination"
              className="min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] rounded-full flex items-center justify-center bg-[var(--hero-deep)]/68 backdrop-blur-xl backdrop-saturate-[1.3] border border-[var(--accent-earth)]/55 hover:border-[var(--accent-text)] hover:bg-[var(--hero-deep)]/82 text-[var(--hero-text)] hover:text-[var(--accent-text)] shadow-[0_12px_30px_-8px_rgba(16,13,14,0.78),inset_0_1px_0_rgba(237,191,113,0.22)] active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div
              className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5"
              style={{perspective: '1200px'}}
            >
              {visibleCarouselCards.map((dest, idx) => {
                const desktopTilt = prefs.reducedMotion
                  ? ''
                  : idx === 0
                    ? 'lg:[transform:rotateY(6deg)] lg:hover:[transform:rotateY(0deg)_translateY(-6px)]'
                    : idx === 2
                      ? 'lg:[transform:rotateY(-6deg)] lg:hover:[transform:rotateY(0deg)_translateY(-6px)]'
                      : 'lg:hover:[transform:translateY(-8px)]';
                const responsiveVisibility =
                  idx === 1
                    ? 'hidden sm:block'
                    : idx === 2
                      ? 'hidden lg:block'
                      : 'block';

                return (
                  <motion.div
                    key={`carousel-${dest.id}-${idx}`}
                    initial={
                      prefs.reducedMotion
                        ? false
                        : {opacity: 0.35, x: carouselDirection * 18, scale: 0.98}
                    }
                    animate={{opacity: 1, x: 0, scale: 1}}
                    transition={{duration: 0.38, ease: [0.22, 1, 0.36, 1]}}
                    className={responsiveVisibility}
                  >
                    <Link
                      to={`/explore?selected=${dest.id}`}
                      className={`group relative block rounded-2xl overflow-hidden border border-[var(--accent-text)]/60 hover:border-[var(--accent-text)] shadow-[0_0_28px_-6px_rgba(237,191,113,0.42),0_18px_40px_-14px_rgba(16,13,14,0.68)] hover:shadow-[0_0_40px_-3px_rgba(237,191,113,0.62),0_22px_50px_-14px_rgba(16,13,14,0.75)] aspect-[16/10] max-h-[205px] sm:max-h-none transition-all duration-300 ease-out active:scale-[0.985] sm:active:scale-100 bg-transparent ${desktopTilt}`}
                    >
                      <DestinationMedia
                        imageUrl={dest.imageUrl}
                        illustrationVariant={dest.illustrationVariant}
                        alt={`${dest.name}, ${dest.state}`}
                        className="transition-transform duration-700 ease-out group-hover:scale-[1.06]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-br from-white/14 via-transparent to-transparent opacity-60 group-hover:opacity-90 transition-opacity pointer-events-none" />
                      <div className="absolute inset-0 bg-gradient-to-t from-[var(--hero-deep)]/64 via-[var(--hero-deep)]/10 to-transparent" />
                      <div className="absolute inset-x-2.5 bottom-2.5 rounded-xl bg-[var(--hero-deep)]/22 backdrop-blur-xl backdrop-saturate-[1.35] border border-[var(--accent-text)]/40 group-hover:border-[var(--accent-text)]/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_20px_-6px_rgba(237,191,113,0.3)] px-3.5 py-2.5 flex items-end justify-between gap-2 transition-all duration-200">
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-[var(--accent-text)] truncate">
                            {dest.state} · {dest.elevationLabel}
                          </p>
                          <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--hero-text)] leading-tight">
                            {dest.name}
                          </h2>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--hero-text)]/92 group-hover:text-[var(--accent-text)] transition-colors shrink-0">
                          <span>Explore</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    </Link>
                  </motion.div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => stepCarousel(1)}
              aria-label="Next Indian destination"
              className="min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] rounded-full flex items-center justify-center bg-[var(--hero-deep)]/68 backdrop-blur-xl backdrop-saturate-[1.3] border border-[var(--accent-earth)]/55 hover:border-[var(--accent-text)] hover:bg-[var(--hero-deep)]/82 text-[var(--hero-text)] hover:text-[var(--accent-text)] shadow-[0_12px_30px_-8px_rgba(16,13,14,0.78),inset_0_1px_0_rgba(237,191,113,0.22)] active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </section>

      {/* BELOW-THE-FOLD CINEMATIC LAYERED ATMOSPHERE */}
      <CinematicBackground variant="home">
        {/* Transparent Glass Disclosure Strip */}
        <div className="border-y border-[var(--glass-border)] aevyra-glass-light">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span>{t.sections.demoBanner}</span>
            <span className="text-[var(--accent-text)] font-medium">
              {is3DActive
                ? '3D scenery where supported · Adjust in Settings'
                : 'Static Photographic Scenery Active · Reduced Motion or 3D Disabled'}
            </span>
          </div>
        </div>

        {/* 4. TRENDING DESTINATIONS (Full-bleed GlassDestinationCards; horizontal snap on mobile) */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 md:py-20 space-y-7 sm:space-y-9">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <p className="text-xs font-medium text-[var(--accent-text)]">
                Demonstration Collection · Curated Indian Routes
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight">
                {t.sections.trendingTitle}
              </h2>
              <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
                {t.sections.trendingSubtitle}
              </p>
            </div>
            <Link
              to="/explore"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-text)] hover:underline whitespace-nowrap shrink-0"
            >
              <span>Explore all destinations</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="flex sm:grid sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 overflow-x-auto aevyra-no-scrollbar sm:overflow-visible snap-x snap-mandatory pb-2 sm:pb-0 -mx-4 px-4 sm:mx-0 sm:px-0">
            {trending.map((dest) => (
              <div
                key={`trend-${dest.id}`}
                className="w-[84vw] max-w-[340px] sm:w-auto sm:max-w-none shrink-0 snap-start"
              >
                <GlassDestinationCard
                  destination={dest}
                  saved={isSaved(dest.id)}
                  onToggleSaved={toggleSaved}
                  onInspect={(d) => openPlaceInfo(placeFromCuratedDestination(d))}
                  actionTo={`/explore?selected=${dest.id}`}
                  actionLabel="Inspect"
                />
              </div>
            ))}
          </div>
        </section>

        {/* 5. NEARBY ESCAPES & REGIONAL TRAILHEADS (Full Regional Photography + Transparent Glass Overlays) */}
        <section className="border-y border-[var(--glass-border)] aevyra-glass-light py-12 sm:py-16 md:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-7 sm:space-y-9">
            <div className="space-y-1.5 max-w-2xl">
              <p className="text-xs font-medium text-[var(--accent-text)]">
                Demonstration Surroundings · Regional Scenic Corridors
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight">
                {t.sections.nearbyTitle}
              </h2>
              <p className="text-sm sm:text-base text-[var(--text-secondary)]">
                {t.sections.nearbySubtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
              {nearbyEscapes.map((dest) => (
                <article
                  key={`attr-${dest.id}`}
                  className="group relative rounded-2xl overflow-hidden border border-[var(--accent-earth)]/48 hover:border-[var(--accent-text)]/80 bg-[var(--hero-deep)] min-h-[300px] sm:min-h-[340px] flex flex-col justify-between transition-all duration-300 hover:-translate-y-1 active:scale-[0.985] sm:active:scale-100 shadow-[0_18px_44px_-16px_var(--glass-shadow)]"
                >
                  <div className="absolute inset-0">
                    <DestinationMedia
                      imageUrl={dest.imageUrl}
                      illustrationVariant={dest.illustrationVariant}
                      alt={`${dest.name} surrounding corridor`}
                      className="transition-transform duration-700 group-hover:scale-[1.05]"
                    />
                  </div>
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-[var(--hero-deep)]/84 via-[var(--hero-deep)]/28 to-[var(--hero-deep)]/12"
                    aria-hidden="true"
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-br from-white/10 via-transparent to-transparent opacity-55 group-hover:opacity-85 transition-opacity pointer-events-none"
                    aria-hidden="true"
                  />

                  <div className="relative z-10 p-4 flex items-center justify-between gap-2 text-xs text-[var(--hero-text)]/92">
                    <span className="font-medium text-[var(--accent-text)] drop-shadow-[0_1px_5px_rgba(16,13,14,0.85)]">
                      {dest.region} India
                    </span>
                    <span className="font-mono-tabular text-[var(--hero-text)]/90 drop-shadow-[0_1px_5px_rgba(16,13,14,0.85)]">
                      {dest.coordinates.lat.toFixed(2)}Â°N, {dest.coordinates.lng.toFixed(2)}Â°E
                    </span>
                  </div>

                  <div className="relative z-10 m-3 rounded-xl bg-[var(--hero-deep)]/46 backdrop-blur-md border border-[var(--hero-text)]/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] p-4 space-y-3 transition-colors group-hover:border-[var(--accent-secondary)]/55">
                    <h3 className="font-display text-2xl font-semibold text-[var(--hero-text)]">
                      {dest.name} Surroundings
                    </h3>
                    <ul className="space-y-1.5 text-xs sm:text-sm text-[var(--hero-text)]/90">
                      {dest.nearbyAttractions.map((spot) => (
                        <li key={spot} className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                          <span>{spot}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="pt-2 border-t border-[var(--hero-text)]/15 flex items-center justify-between gap-2">
                      <Link
                        to={`/plan?dest=${encodeURIComponent(dest.name)}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)] hover:underline"
                      >
                        <span>Add to trip itinerary</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => openPlaceInfo(placeFromCuratedDestination(dest))}
                        className="text-xs font-medium text-[var(--hero-text)]/85 hover:text-[var(--accent-text)] transition-colors underline underline-offset-4 cursor-pointer"
                      >
                        Place Info
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 6. WEEKEND GETAWAYS (Full-bleed GlassDestinationCards with real Hyderabad, Coorg & Rishikesh photography) */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 md:py-20 space-y-7 sm:space-y-9">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <p className="text-xs font-medium text-[var(--accent-text)]">
                Demonstration Circuits · 2 to 3 Day Pacing
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight">
                {t.sections.weekendTitle}
              </h2>
              <p className="text-sm sm:text-base text-[var(--text-secondary)]">
                {t.sections.weekendSubtitle}
              </p>
            </div>
            <Link
              to="/plan"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-text)] hover:underline whitespace-nowrap shrink-0"
            >
              <span>Open trip planner</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="flex sm:grid sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 overflow-x-auto aevyra-no-scrollbar sm:overflow-visible snap-x snap-mandatory pb-2 sm:pb-0 -mx-4 px-4 sm:mx-0 sm:px-0">
            {weekendEscapes.map((dest) => (
              <div
                key={`wknd-${dest.id}`}
                className="w-[84vw] max-w-[340px] sm:w-auto sm:max-w-none shrink-0 snap-start"
              >
                <GlassDestinationCard
                  destination={dest}
                  saved={isSaved(dest.id)}
                  onToggleSaved={toggleSaved}
                  onInspect={(d) => openPlaceInfo(placeFromCuratedDestination(d))}
                  actionTo={`/plan?dest=${encodeURIComponent(dest.name)}`}
                  actionLabel="Plan 3d"
                  compact
                />
              </div>
            ))}
          </div>
        </section>

        {/* 7. CURATED TRAVEL COLLECTIONS (Glass Editorial Discovery Strip) */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 sm:pb-20 space-y-7">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-medium text-[var(--accent-text)]">
              Curated Journeys · Across India&apos;s Terrains
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight">
              Travel Collections
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {CURATED_COLLECTIONS.map((col) => {
              const Icon = col.icon;
              return (
                <Link
                  key={col.id}
                  to={`/explore?q=${encodeURIComponent(col.query)}`}
                  className="block group"
                >
                  <GlassCard
                    variant="surface"
                    goldBorder
                    interactive
                    tilt
                    className="overflow-hidden h-full flex flex-col"
                  >
                    <div className="relative h-36 sm:h-40 overflow-hidden">
                      <img
                        src={col.imageUrl}
                        alt={col.title}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.06]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[var(--hero-deep)]/75 via-[var(--hero-deep)]/15 to-transparent" />
                      <div className="absolute bottom-3 left-3.5 w-9 h-9 rounded-xl bg-[var(--hero-deep)]/55 backdrop-blur-md border border-[var(--accent-secondary)]/45 flex items-center justify-center text-[var(--accent-text)]">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </div>
                    </div>
                    <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <h3 className="font-display text-2xl font-semibold group-hover:text-[var(--accent-text)] transition-colors">
                          {col.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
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
      </CinematicBackground>
    </div>
  );
}
