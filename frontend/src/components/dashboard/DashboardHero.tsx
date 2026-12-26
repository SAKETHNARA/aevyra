import React, {useMemo, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {motion} from 'motion/react';
import {
  ArrowRight,
  Calendar,
  Compass,
  MapPin,
  Play,
  Plus,
  Shuffle,
  Users,
} from 'lucide-react';
import {HERO_HIMALAYAS_IMAGE, SAMPLE_DESTINATIONS} from '../../data/destinations';
import {DestinationMedia} from '../ui/DestinationMedia';
import {ParallaxHeroLayer, useMotionTier} from '../../motion';
import {useLocale} from '../../store/localeStore';
import {useSavedDestinations} from '../../store/savedStore';
import type {JourneySession, TripItinerary} from '../../types';
import {
  addDaysIso,
  computeTripCountdown,
  formatShortDateRange,
  getTimeOfDayGreeting,
  resolveTripScenicMedia,
  toLocalIsoDate,
} from './dashboardUtils';

export interface DashboardHeroProps {
  featuredTrip: TripItinerary | null;
  activeJourneySession: JourneySession | null;
  activeJourneyTrip: TripItinerary | null;
  explorerName: string;
  onStartFeaturedJourney: () => void;
}

export function DashboardHero({
  featuredTrip,
  activeJourneySession,
  activeJourneyTrip,
  explorerName,
  onStartFeaturedJourney,
}: DashboardHeroProps) {
  const navigate = useNavigate();
  const {isReduced, transition} = useMotionTier();
  const {t} = useLocale();
  const {preferredStartLocation} = useSavedDestinations();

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

  const greeting = useMemo(() => getTimeOfDayGreeting(), []);
  const todayReadable = useMemo(
    () =>
      new Date().toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }),
    [],
  );

  const countdown = useMemo(
    () => (featuredTrip ? computeTripCountdown(featuredTrip) : null),
    [featuredTrip],
  );

  const heroMedia = useMemo(() => {
    if (featuredTrip) {
      return resolveTripScenicMedia(featuredTrip);
    }
    return {imageUrl: HERO_HIMALAYAS_IMAGE};
  }, [featuredTrip]);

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

  return (
    <motion.section
      initial={isReduced ? false : {opacity: 0, y: 12}}
      animate={{opacity: 1, y: 0}}
      transition={transition('card')}
      aria-label="Aevyra Travel Command Hero"
      className="relative rounded-[var(--radius-xl)] overflow-hidden border border-[var(--glass-border-strong)] shadow-[var(--shadow-glass-lg)] text-white"
    >
      {/* Full-bleed scenic travel photography with subtle desktop-only parallax */}
      <ParallaxHeroLayer maxShiftPx={18} className="absolute inset-0 pointer-events-none">
        <div className="w-full h-full" aria-hidden="true">
          <DestinationMedia
            imageUrl={heroMedia.imageUrl ?? HERO_HIMALAYAS_IMAGE}
            illustrationVariant={heroMedia.illustrationVariant}
            alt={
              featuredTrip
                ? `${featuredTrip.title} scenic Indian landscape`
                : 'Himalayan alpine peaks at twilight'
            }
            priority
            className="object-center scale-[1.01]"
          />
        </div>
      </ParallaxHeroLayer>

      {/* Measured contrast scrims + palette-aware ambient horizon glow */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(108deg, rgba(4, 15, 24, 0.84) 0%, rgba(6, 22, 34, 0.56) 52%, rgba(6, 22, 34, 0.24) 100%)',
        }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 pointer-events-none opacity-80"
        style={{
          background:
            'radial-gradient(ellipse 65% 55% at 86% 14%, var(--ambient-orb-1) 0%, transparent 72%)',
        }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent pointer-events-none"
        aria-hidden="true"
      />

      {/* Compact Cinematic Hero Content */}
      <div className="relative z-10 p-5 sm:p-7 lg:p-8 space-y-5 sm:space-y-6">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-5">
          {/* Personalized Welcome & Headline */}
          <div className="space-y-2.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-white/92">
              <span className="text-[var(--primary-light)] font-semibold">
                {greeting}, {explorerName}
              </span>
              <span aria-hidden="true">·</span>
              <span>{todayReadable}</span>
              <span aria-hidden="true">·</span>
              <span>Origin: {preferredStartLocation}</span>
            </div>

            <h1 className="font-display font-semibold text-white leading-[1.06] tracking-tight text-[clamp(2.1rem,3.9vw,3.35rem)] [text-wrap:balance]">
              {t.hero.headlinePrimary}{' '}
              <span className="italic text-[var(--primary-light)]">{t.hero.headlineAccent}</span>
            </h1>

            {featuredTrip ? (
              <p className="text-xs sm:text-sm text-white/92 leading-relaxed max-w-xl">
                Next up:{' '}
                <span className="font-semibold text-white">{featuredTrip.title}</span>
                {' · '}
                <span className="font-mono-tabular">
                  {formatShortDateRange(featuredTrip.startDate, featuredTrip.endDate)}
                </span>
                {countdown ? ` · ${countdown.label}` : ''}
              </p>
            ) : (
              <p className="text-xs sm:text-sm text-white/92 leading-relaxed max-w-xl">
                Craft calm, realistic Indian itineraries, simulate INR budgets across 11 categories,
                and transition seamlessly into Active Journey Mode.
              </p>
            )}
          </div>

          {/* Contextual Functional Travel Actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to="/plan"
              className="aevyra-gold-btn min-h-[42px] px-4.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Plan a Trip</span>
            </Link>

            <Link
              to="/explore"
              className="min-h-[42px] px-4 py-2 rounded-full bg-slate-950/38 hover:bg-slate-950/60 backdrop-blur-md border border-white/24 hover:border-[var(--primary-light)] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all duration-150 active:scale-95"
            >
              <Compass className="w-3.5 h-3.5 text-[var(--primary-light)]" aria-hidden="true" />
              <span>Explore Destinations</span>
            </Link>

            <Link
              to="/surprise"
              className="min-h-[42px] px-4 py-2 rounded-full bg-slate-950/38 hover:bg-slate-950/60 backdrop-blur-md border border-white/24 hover:border-[var(--primary-light)] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all duration-150 active:scale-95"
            >
              <Shuffle className="w-3.5 h-3.5 text-[var(--primary-light)]" aria-hidden="true" />
              <span>Surprise Me</span>
            </Link>

            {activeJourneySession && activeJourneyTrip ? (
              <Link
                to={`/journey/${encodeURIComponent(activeJourneyTrip.id)}`}
                className="min-h-[42px] px-4 py-2 rounded-full bg-[var(--primary)]/25 hover:bg-[var(--primary)]/35 backdrop-blur-md border border-[var(--primary-light)] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all duration-150 active:scale-95"
              >
                <Play className="w-3.5 h-3.5 text-[var(--primary-light)]" aria-hidden="true" />
                <span>Continue Journey</span>
              </Link>
            ) : featuredTrip ? (
              <button
                type="button"
                onClick={onStartFeaturedJourney}
                className="min-h-[42px] px-4 py-2 rounded-full bg-slate-950/38 hover:bg-slate-950/60 backdrop-blur-md border border-white/24 hover:border-[var(--primary-light)] text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all duration-150 active:scale-95 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-[var(--primary-light)]" aria-hidden="true" />
                <span>Start Journey</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Preserved Quick Trip Planner Search Strip inside Hero Footer */}
        <form
          onSubmit={handleJourneySubmit}
          aria-label="Quick Trip Planner Search"
          noValidate
          className="rounded-[var(--radius-glass)] bg-slate-950/52 backdrop-blur-xl backdrop-saturate-[1.45] border border-white/32 hover:border-white/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_14px_30px_-18px_rgba(0,0,0,0.8)] transition-colors p-3 sm:p-3.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 lg:gap-0 items-center">
            {/* Destination */}
            <div className="sm:col-span-2 lg:col-span-4 flex items-center gap-2.5 lg:px-3 lg:border-r lg:border-white/15 min-w-0">
              <MapPin className="w-4 h-4 text-[var(--primary-light)] shrink-0" aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="dash-hero-dest"
                  className="block text-[11px] font-medium text-white/82"
                >
                  Destination
                </label>
                <input
                  id="dash-hero-dest"
                  type="text"
                  list="dash-hero-dest-list"
                  value={destinationInput}
                  onChange={(e) => setDestinationInput(e.target.value)}
                  placeholder={t.hero.searchPlaceholder}
                  className="w-full bg-transparent text-xs sm:text-sm text-white placeholder:text-white/68 focus:outline-none py-0.5"
                />
                <datalist id="dash-hero-dest-list">
                  {SAMPLE_DESTINATIONS.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.state} · {d.category}
                    </option>
                  ))}
                </datalist>
              </div>
            </div>

            {/* Dates */}
            <div className="sm:col-span-2 lg:col-span-4 flex items-center gap-2.5 lg:px-3 lg:border-r lg:border-white/15 min-w-0">
              <Calendar className="w-4 h-4 text-[var(--primary-light)] shrink-0" aria-hidden="true" />
              <div className="flex-1 grid grid-cols-2 gap-2 min-w-0">
                <div className="min-w-0">
                  <label
                    htmlFor="dash-hero-start"
                    className="block text-[11px] font-medium text-white/82"
                  >
                    Start Date
                  </label>
                  <input
                    id="dash-hero-start"
                    type="date"
                    min={todayIso}
                    value={startDate}
                    onChange={(e) => {
                      const next = e.target.value;
                      setStartDate(next);
                      if (endDate && next > endDate) setEndDate(next);
                    }}
                    className="w-full bg-transparent text-xs font-mono-tabular text-white focus:outline-none py-0.5 [color-scheme:dark]"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="dash-hero-end"
                    className="block text-[11px] font-medium text-white/82"
                  >
                    End Date
                  </label>
                  <input
                    id="dash-hero-end"
                    type="date"
                    min={startDate || todayIso}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full bg-transparent text-xs font-mono-tabular text-white focus:outline-none py-0.5 [color-scheme:dark]"
                  />
                </div>
              </div>
            </div>

            {/* Travellers */}
            <div className="lg:col-span-2 flex items-center gap-2.5 lg:px-3 min-w-0">
              <Users className="w-4 h-4 text-[var(--primary-light)] shrink-0" aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="dash-hero-travellers"
                  className="block text-[11px] font-medium text-white/82"
                >
                  Travellers
                </label>
                <input
                  id="dash-hero-travellers"
                  type="number"
                  min={1}
                  max={30}
                  value={travellers}
                  onChange={(e) => setTravellers(Number(e.target.value))}
                  className="w-full bg-transparent text-xs sm:text-sm font-mono-tabular text-white focus:outline-none py-0.5"
                />
              </div>
            </div>

            {/* Submit CTA */}
            <div className="lg:col-span-2 lg:pl-2">
              <button
                type="submit"
                className="aevyra-gold-btn w-full min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{t.hero.planBtn}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {plannerError && (
            <p role="alert" className="text-xs text-red-300 pt-2">
              {plannerError}
            </p>
          )}
        </form>
      </div>
    </motion.section>
  );
}
