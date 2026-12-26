import React from 'react';
import {motion} from 'motion/react';
import {
  Bike,
  Bus,
  Calendar,
  Camera,
  Car,
  Check,
  Coffee,
  Compass,
  Feather,
  Footprints,
  Gem,
  Heart,
  Home,
  Landmark,
  MapPin,
  Mountain,
  Plane,
  Route,
  Shuffle,
  SlidersHorizontal,
  Sun,
  Train,
  Trees,
  User,
  Users,
  Utensils,
  Wallet,
  Waves,
} from 'lucide-react';
import {SAMPLE_DESTINATIONS} from '../../data/destinations';
import {INDIAN_START_CITY_COORDS} from '../../services/surprise/surpriseRecommendationEngine';
import {useTheme} from '../../store/themeStore';
import {GLASS_INPUT_CLASS, GlassPanel} from '../glass';
import type {
  SurprisePreferences,
  SurpriseTravelMood,
  SurpriseTravelPace,
  SurpriseTravellerType,
  TransportMode,
} from '../../types';

const TRAVELLER_OPTIONS: Array<{
  type: SurpriseTravellerType;
  hint: string;
  icon: React.ComponentType<{className?: string}>;
}> = [
  {type: 'Solo', hint: '1 traveller', icon: User},
  {type: 'Couple', hint: '2 travellers', icon: Heart},
  {type: 'Friends', hint: 'Shared squad', icon: Users},
  {type: 'Family', hint: 'Multi-gen', icon: Home},
  {type: 'Group', hint: '6+ cohort', icon: Compass},
];

const TRANSPORT_OPTIONS: Array<{
  mode: TransportMode;
  hint: string;
  icon: React.ComponentType<{className?: string}>;
}> = [
  {mode: 'Train', hint: 'Rail corridors', icon: Train},
  {mode: 'Flight', hint: 'Fast hops', icon: Plane},
  {mode: 'Car', hint: 'Scenic drives', icon: Car},
  {mode: 'Bike', hint: 'Open passes', icon: Bike},
  {mode: 'Bus', hint: 'Overland', icon: Bus},
];

const PACE_OPTIONS: Array<{
  pace: SurpriseTravelPace;
  detail: string;
}> = [
  {pace: 'Relaxed', detail: 'Unhurried mornings & long café stops'},
  {pace: 'Balanced', detail: 'Scenic highlights with breathing room'},
  {pace: 'Fast-paced', detail: 'Maximum landmarks per day'},
];

const MOOD_CARDS: Array<{
  mood: SurpriseTravelMood;
  caption: string;
  icon: React.ComponentType<{className?: string}>;
}> = [
  {mood: 'Peaceful', caption: 'Quiet retreats', icon: Feather},
  {mood: 'Adventurous', caption: 'Trails & passes', icon: Mountain},
  {mood: 'Romantic', caption: 'Golden views', icon: Heart},
  {mood: 'Spiritual', caption: 'Sacred calm', icon: Sun},
  {mood: 'Nature', caption: 'Valleys & peaks', icon: Trees},
  {mood: 'Cultural', caption: 'Living heritage', icon: Landmark},
  {mood: 'Luxury', caption: 'Refined stays', icon: Gem},
  {mood: 'Budget-friendly', caption: 'Smart value', icon: Wallet},
  {mood: 'Photography', caption: 'Visual drama', icon: Camera},
  {mood: 'Road trip', caption: 'Highway loops', icon: Route},
];

const INTEREST_CARDS: Array<{
  interest: string;
  icon: React.ComponentType<{className?: string}>;
}> = [
  {interest: 'Mountains & Passes', icon: Mountain},
  {interest: 'Heritage & Architecture', icon: Landmark},
  {interest: 'Lakes & Coastline', icon: Waves},
  {interest: 'Tea & Coffee Estates', icon: Coffee},
  {interest: 'Local Culinary', icon: Utensils},
  {interest: 'Slow Walks', icon: Footprints},
  {interest: 'Photography', icon: Camera},
];

const DISTANCE_OPTIONS: Array<{label: string; value: number | null}> = [
  {label: 'Within 400 km', value: 400},
  {label: 'Within 800 km', value: 800},
  {label: 'Within 1,500 km', value: 1500},
  {label: 'Within 2,200 km', value: 2200},
  {label: 'Anywhere in India', value: null},
];

const BUDGET_PRESETS: Array<{amount: number; tier: string}> = [
  {amount: 0, tier: 'Local walk'},
  {amount: 500, tier: 'Day out'},
  {amount: 3000, tier: 'Weekend'},
  {amount: 10000, tier: 'Short break'},
  {amount: 25000, tier: 'Balanced'},
  {amount: 45000, tier: 'Elevated'},
  {amount: 75000, tier: 'Signature'},
];

const START_CITY_SUGGESTIONS = Array.from(
  new Set(Object.values(INDIAN_START_CITY_COORDS).map((c) => c.label)),
).sort();

interface SurprisePreferencesFormProps {
  preferences: SurprisePreferences;
  visitedIds: string[];
  todayIso: string;
  validationError: string | null;
  isGenerating: boolean;
  onChange: (patch: Partial<SurprisePreferences>) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function SurprisePreferencesForm({
  preferences,
  visitedIds,
  todayIso,
  validationError,
  isGenerating,
  onChange,
  onSubmit,
}: SurprisePreferencesFormProps) {
  const {prefs} = useTheme();
  const tapSpring = prefs.reducedMotion ? undefined : {scale: 0.97};

  const toggleMood = (mood: SurpriseTravelMood) => {
    const exists = preferences.moods.includes(mood);
    onChange({
      moods: exists
        ? preferences.moods.filter((m) => m !== mood)
        : [...preferences.moods, mood],
    });
  };

  const toggleInterest = (interest: string) => {
    const exists = preferences.interests.includes(interest);
    onChange({
      interests: exists
        ? preferences.interests.filter((i) => i !== interest)
        : [...preferences.interests, interest],
    });
  };

  const toggleExcludedDest = (id: string) => {
    const exists = preferences.excludedDestinationIds.includes(id);
    onChange({
      excludedDestinationIds: exists
        ? preferences.excludedDestinationIds.filter((d) => d !== id)
        : [...preferences.excludedDestinationIds, id],
    });
  };

  const handleTravellerTypeSelect = (type: SurpriseTravellerType) => {
    let nextTravellers = preferences.travellers;
    if (type === 'Solo') nextTravellers = 1;
    else if (type === 'Couple') nextTravellers = 2;
    else if (type === 'Friends' && nextTravellers < 2) nextTravellers = 4;
    else if (type === 'Family' && nextTravellers < 2) nextTravellers = 4;
    else if (type === 'Group' && nextTravellers < 4) nextTravellers = 6;
    onChange({travellerType: type, travellers: nextTravellers});
  };

  const visitedNames = SAMPLE_DESTINATIONS.filter((d) => visitedIds.includes(d.id)).map(
    (d) => d.name,
  );

  return (
    <form onSubmit={onSubmit} noValidate aria-busy={isGenerating} className="space-y-5 min-w-0">
      {/* Card 1: Journey Scope & Budget */}
      <GlassPanel variant="surface" goldBorder className="p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--glass-border-subtle)] pb-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--accent-text)]">
              01. Journey Scope &amp; Constraints
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              Tell Us How You Want to Travel
            </h2>
          </div>
          <span className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>No destination name needed</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 text-xs">
          {/* Starting Location */}
          <label className="block space-y-1.5">
            <span className="font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Starting Location</span>
            </span>
            <input
              type="text"
              list="surprise-indian-cities"
              value={preferences.startingLocation}
              onChange={(e) => onChange({startingLocation: e.target.value})}
              placeholder="e.g., Hyderabad, Bengaluru, Mumbai"
              className={GLASS_INPUT_CLASS}
            />
            <datalist id="surprise-indian-cities">
              {START_CITY_SUGGESTIONS.map((city) => (
                <option key={city} value={city} />
              ))}
            </datalist>
          </label>

          {/* Dates vs Number of Days */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Trip Length</span>
              </span>
              <div
                className="inline-flex rounded-full aevyra-glass-inner p-0.5"
                role="group"
                aria-label="Choose between exact dates or number of days"
              >
                <button
                  type="button"
                  onClick={() => onChange({dateMode: 'days'})}
                    className={`min-h-[44px] px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                    preferences.dateMode === 'days'
                      ? 'aevyra-gold-btn'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Days
                </button>
                <button
                  type="button"
                  onClick={() => onChange({dateMode: 'dates'})}
                    className={`min-h-[44px] px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                    preferences.dateMode === 'dates'
                      ? 'aevyra-gold-btn'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Exact Dates
                </button>
              </div>
            </div>

            {preferences.dateMode === 'days' ? (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={21}
                  value={preferences.numDays}
                  onChange={(e) =>
                    onChange({numDays: Math.max(1, Math.min(21, Number(e.target.value) || 3))})
                  }
                  aria-label="Number of travel days"
                  className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
                />
                <span className="text-[var(--text-muted)] shrink-0">days</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  min={todayIso}
                  value={preferences.startDate}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    onChange({
                      startDate: nextStart,
                      endDate:
                        preferences.endDate && preferences.endDate < nextStart
                          ? nextStart
                          : preferences.endDate,
                    });
                  }}
                  aria-label="Start date"
                  className={`${GLASS_INPUT_CLASS} font-mono-tabular px-2.5`}
                />
                <input
                  type="date"
                  min={preferences.startDate || todayIso}
                  value={preferences.endDate}
                  onChange={(e) => onChange({endDate: e.target.value})}
                  aria-label="End date"
                  className={`${GLASS_INPUT_CLASS} font-mono-tabular px-2.5`}
                />
              </div>
            )}
          </div>

          {/* Number of Travellers */}
          <label className="block space-y-1.5">
            <span className="font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Number of Travellers</span>
            </span>
            <input
              type="number"
              min={1}
              max={30}
              value={preferences.travellers}
              onChange={(e) =>
                onChange({travellers: Math.max(1, Math.min(30, Number(e.target.value) || 1))})
              }
              className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
            />
          </label>

          {/* Total Budget Input */}
          <label className="block space-y-1.5">
            <span className="font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Group budget (₹)</span>
            </span>
            <input
              type="number"
              min={0}
              max={1000000}
              step={1}
              value={preferences.totalBudgetInr}
              onChange={(e) =>
                onChange({totalBudgetInr: Math.max(0, Number(e.target.value) || 0)})
              }
              className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
            />
          </label>
        </div>

        <p className="text-sm font-mono-tabular">₹{Math.floor(preferences.totalBudgetInr / Math.max(1, preferences.travellers)).toLocaleString('en-IN')} per person across the trip</p>
        <label className="block text-sm">
          Group return travel allowance by {preferences.transport} (₹)
          <input type="number" min={0} step={1} className="block w-full min-h-11 mt-2 px-3 aevyra-glass-inner font-mono-tabular"
            placeholder="Unknown · check fares separately" value={preferences.returnTravelInr ?? ''}
            onChange={e => onChange({returnTravelInr: e.target.value === '' ? undefined : Number(e.target.value)})}/>
        </label>
        {/* Clickable INR Budget Preset Cards */}
        <div className="space-y-2 text-xs">
          <span className="text-[11px] font-semibold text-[var(--text-secondary)] block">
            Quick Budget Tiers
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {BUDGET_PRESETS.map(({amount, tier}) => {
              const active = preferences.totalBudgetInr === amount;
              return (
                <motion.button
                  key={amount}
                  type="button"
                  whileTap={tapSpring}
                  onClick={() => onChange({totalBudgetInr: amount})}
                  aria-pressed={active}
                  className={`min-h-[54px] px-3.5 py-2.5 rounded-[var(--radius-md)] border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-between gap-2 ${
                    active
                       ? 'bg-[var(--surface-selected)] border-[var(--glass-border-strong)] text-[var(--text-primary)]'
                      : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <div>
                    <p className="font-mono-tabular text-sm font-bold text-[var(--text-primary)]">
                      ₹{amount.toLocaleString('en-IN')}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">{tier}</p>
                  </div>
                  {active && (
                    <Check className="w-4 h-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                  )}
                </motion.button>
              );
            })}
          </div>
        </div>
      </GlassPanel>

      {/* Card 2: Travel Style, Transport & Pace (Visual Card Grids) */}
      <GlassPanel variant="surface" className="p-5 sm:p-7 space-y-6 text-xs">
        <div>
          <p className="text-xs font-medium text-[var(--accent-text)]">02. Travel Style &amp; Rhythm</p>
          <h3 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
            Who Is Travelling &amp; How Do You Move
          </h3>
        </div>

        {/* Traveller Type Visual Cards */}
        <div className="space-y-2.5">
          <span className="font-semibold text-[var(--text-secondary)] block">Traveller Type</span>
          <div
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5"
            role="group"
            aria-label="Traveller type"
          >
            {TRAVELLER_OPTIONS.map(({type, hint, icon: Icon}) => {
              const active = preferences.travellerType === type;
              return (
                <motion.button
                  key={type}
                  type="button"
                  whileTap={tapSpring}
                  aria-pressed={active}
                  onClick={() => handleTravellerTypeSelect(type)}
                  className={`min-h-[60px] p-3 rounded-[var(--radius-md)] border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center gap-3 ${
                    active
                       ? 'bg-[var(--surface-selected)] border-[var(--glass-border-strong)] text-[var(--text-primary)]'
                      : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-[var(--radius-sm)] flex items-center justify-center shrink-0 ${
                      active
                        ? 'aevyra-gold-btn'
                        : 'bg-[var(--glass-light)] text-[var(--accent-text)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="font-semibold text-[var(--text-primary)] block truncate">
                      {type}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] block truncate">
                      {hint}
                    </span>
                  </span>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Preferred Transport & Pace Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4 border-t border-[var(--glass-border-subtle)]">
          <div className="lg:col-span-7 space-y-2.5">
            <span className="font-semibold text-[var(--text-secondary)] block">
              Preferred Transport
            </span>
            <div
              className="grid grid-cols-2 sm:grid-cols-5 gap-2"
              role="group"
              aria-label="Preferred transport"
            >
              {TRANSPORT_OPTIONS.map(({mode, hint, icon: Icon}) => {
                const active = preferences.transport === mode;
                return (
                  <motion.button
                    key={mode}
                    type="button"
                    whileTap={tapSpring}
                    aria-pressed={active}
                    onClick={() => onChange({transport: mode, returnTravelInr: undefined})}
                    className={`min-h-[68px] p-2.5 rounded-[var(--radius-md)] border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex flex-col justify-between ${
                      active
                       ? 'bg-[var(--surface-selected)] border-[var(--glass-border-strong)] text-[var(--text-primary)]'
                        : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 ${
                        active ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
                      }`}
                      aria-hidden="true"
                    />
                    <div>
                      <span className="font-semibold text-[var(--text-primary)] block">
                        {mode}
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)] block truncate">
                        {hint}
                      </span>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-2.5">
            <span className="font-semibold text-[var(--text-secondary)] block">
              Preferred Travel Pace
            </span>
            <div
              className="grid grid-cols-1 sm:grid-cols-3 gap-2"
              role="group"
              aria-label="Preferred travel pace"
            >
              {PACE_OPTIONS.map(({pace, detail}) => {
                const active = preferences.pace === pace;
                return (
                  <motion.button
                    key={pace}
                    type="button"
                    whileTap={tapSpring}
                    aria-pressed={active}
                    onClick={() => onChange({pace})}
                    className={`min-h-[68px] p-2.5 rounded-[var(--radius-md)] border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex flex-col justify-between ${
                      active
                       ? 'bg-[var(--surface-selected)] border-[var(--glass-border-strong)] text-[var(--text-primary)]'
                        : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="font-semibold text-[var(--text-primary)] block">
                      {pace}
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)] leading-snug line-clamp-2">
                      {detail}
                    </span>
                  </motion.button>
                );
              })}
            </div>
          </div>
        </div>
      </GlassPanel>

      {/* Card 3: Interactive Visual Mood & Interest Cards */}
      <GlassPanel variant="surface" className="p-5 sm:p-7 space-y-6 text-xs">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-[var(--accent-text)]">
              03. Atmosphere &amp; Curated Interests
            </p>
            <h3 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
              Choose the Mood of This Escape
            </h3>
          </div>
          <span className="text-xs text-[var(--text-muted)] font-mono-tabular">
            {preferences.moods.length} moods · {preferences.interests.length} interests selected
          </span>
        </div>

        {/* Visual Mood Card Grid */}
        <div className="space-y-2.5">
          <span className="font-semibold text-[var(--text-secondary)] block">
            Travel Moods (Select all that fit)
          </span>
          <div
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5"
            role="group"
            aria-label="Travel moods"
          >
            {MOOD_CARDS.map(({mood, caption, icon: Icon}) => {
              const active = preferences.moods.includes(mood);
              return (
                <motion.button
                  key={mood}
                  type="button"
                  whileTap={tapSpring}
                  aria-pressed={active}
                  onClick={() => toggleMood(mood)}
                  className={`min-h-[68px] p-3 rounded-[var(--radius-md)] border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-start justify-between gap-2 ${
                    active
                       ? 'bg-[var(--surface-selected)] border-[var(--glass-border-strong)] text-[var(--text-primary)]'
                      : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <Icon
                      className={`w-4 h-4 ${
                        active ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
                      }`}
                      aria-hidden="true"
                    />
                    <p className="font-semibold text-[var(--text-primary)] truncate">{mood}</p>
                    <p className="text-[10px] text-[var(--text-muted)] truncate">{caption}</p>
                  </div>
                  {active && (
                    <Check className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Visual Interest Card Grid */}
        <div className="space-y-2.5 pt-4 border-t border-[var(--glass-border-subtle)]">
          <span className="font-semibold text-[var(--text-secondary)] block">
            Experiences &amp; Landscape Interests
          </span>
          <div
            className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5"
            role="group"
            aria-label="Travel interests"
          >
            {INTEREST_CARDS.map(({interest, icon: Icon}) => {
              const active = preferences.interests.includes(interest);
              return (
                <motion.button
                  key={interest}
                  type="button"
                  whileTap={tapSpring}
                  aria-pressed={active}
                  onClick={() => toggleInterest(interest)}
                  className={`min-h-[48px] px-3.5 py-2.5 rounded-[var(--radius-md)] border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-between gap-2 ${
                    active
                       ? 'bg-[var(--surface-selected)] border-[var(--glass-border-strong)] text-[var(--text-primary)] font-semibold'
                      : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{interest}</span>
                  </span>
                  {active && (
                    <Check className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                  )}
                </motion.button>
              );
            })}
          </div>
        </div>
      </GlassPanel>

      {/* Card 4: Dining, Distance & Exclusions + Reveal CTA */}
      <GlassPanel variant="surface" className="p-5 sm:p-7 space-y-5 text-xs">
        <div>
          <p className="text-xs font-medium text-[var(--accent-text)]">
            04. Dining, Distance &amp; Filters
          </p>
          <h3 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
            Fine-Tune Practical Boundaries
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Maximum Travel Distance (Reference)</span>
            </span>
            <select
              value={preferences.maxDistanceKm === null ? 'any' : String(preferences.maxDistanceKm)}
              onChange={(e) =>
                onChange({
                  maxDistanceKm: e.target.value === 'any' ? null : Number(e.target.value),
                })
              }
              className={`${GLASS_INPUT_CLASS} [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
            >
              {DISTANCE_OPTIONS.map((opt) => (
                <option key={opt.label} value={opt.value === null ? 'any' : String(opt.value)}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <Utensils className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Food Preferences</span>
            </span>
            <input
              type="text"
              value={preferences.foodPreference}
              onChange={(e) => onChange({foodPreference: e.target.value})}
              placeholder="e.g., Vegetarian, Coastal Seafood, Local Street Food"
              className={GLASS_INPUT_CLASS}
            />
          </label>
        </div>

        <div className="space-y-3 pt-3 border-t border-[var(--glass-border-subtle)]">
          <label className="flex items-start gap-3 cursor-pointer p-3 rounded-[var(--radius-md)] aevyra-glass-inner hover:bg-[var(--glass-hover)] transition-colors">
            <input
              type="checkbox"
              checked={preferences.excludeVisited}
              onChange={(e) => onChange({excludeVisited: e.target.checked})}
               className="mt-0.5 w-4 h-4 accent-[var(--accent-primary)] cursor-pointer shrink-0"
            />
            <span className="space-y-0.5">
              <span className="font-semibold text-[var(--text-primary)] block">
                Exclude previously visited destinations
              </span>
              <span className="text-[11px] text-[var(--text-muted)] block">
                {visitedNames.length > 0
                  ? `Currently marked visited in your profile: ${visitedNames.join(', ')}.`
                  : 'No catalog destinations are currently marked visited.'}
              </span>
            </span>
          </label>

          <div className="space-y-2">
            <span className="text-[11px] font-semibold text-[var(--text-secondary)] block">
              Exclude specific destinations (optional)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_DESTINATIONS.map((d) => {
                const excluded = preferences.excludedDestinationIds.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={excluded}
                    onClick={() => toggleExcludedDest(d.id)}
                     className={`min-h-[44px] px-3 py-1 rounded-[var(--radius-md)] border text-[11px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors ${
                      excluded
                        ? 'border-amber-400/60 bg-amber-500/15 text-amber-700 dark:text-amber-200 font-semibold line-through'
                        : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {d.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {validationError && (
          <p role="alert" className="text-xs text-red-500 dark:text-red-300 font-medium">
            {validationError}
          </p>
        )}

        {/* Primary Submit CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--glass-border-subtle)]">
          <p className="text-[11px] text-[var(--text-muted)] max-w-md">
            Powered by Aevyra’s deterministic catalog matcher (no external AI billing). All travel
            distances and budget estimates are clearly marked.
          </p>
          <button
            type="submit"
            disabled={isGenerating}
             className="aevyra-gold-btn min-h-[48px] px-7 py-3 rounded-full text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] disabled:opacity-60"
          >
            <Shuffle className="w-4 h-4" aria-hidden="true" />
            <span>{isGenerating ? 'Finding Your Match...' : 'Surprise Me'}</span>
          </button>
        </div>
      </GlassPanel>
    </form>
  );
}
