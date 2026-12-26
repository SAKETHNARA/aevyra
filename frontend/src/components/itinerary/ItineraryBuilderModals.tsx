import React, {useEffect, useMemo, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  Coffee,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Star,
  Utensils,
  X,
} from 'lucide-react';
import {GLASS_INPUT_CLASS} from '../glass';
import {getSuggestedNearbyPoolForDay} from '../../services/itinerary/itineraryBuilderEngine';
import {
  activityMatchesPlace,
  computeDepartureTime,
  parseTimeToMinutes,
} from '../../services/itinerary/schedulingAssistant';
import {
  discoverNearbyAttractions,
  isQuotaLikeError,
  type PlacesLibMinimal,
} from '../../services/maps/nearbyAttractions';
import {useTheme} from '../../store/themeStore';
import type {
  ItineraryActivity,
  ItineraryDay,
  NearbyAttraction,
  TripItinerary,
} from '../../types';

interface AttractionPickerModalProps {
  open: boolean;
  mode: 'insert' | 'replace';
  day: ItineraryDay;
  trip: TripItinerary;
  targetActivity?: ItineraryActivity;
  placesLib?: PlacesLibMinimal | null;
  onSelect: (attraction: NearbyAttraction) => void;
  onClose: () => void;
}

export function AttractionPickerModal({
  open,
  mode,
  day,
  trip,
  targetActivity,
  placesLib,
  onSelect,
  onClose,
}: AttractionPickerModalProps) {
  const {prefs} = useTheme();
  const [searchText, setSearchText] = useState('');
  const [liveResults, setLiveResults] = useState<NearbyAttraction[]>([]);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);

  const curatedSuggestions = useMemo(
    () => getSuggestedNearbyPoolForDay(day, trip),
    [day, trip],
  );

  useEffect(() => {
    if (!open) return;
    setSearchText('');
    setLiveResults([]);
    setLiveNotice(null);
  }, [open, day.dayNumber, targetActivity?.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const anchorCoord = targetActivity?.coordinates ??
    day.activities[0]?.coordinates ?? {lat: 20.5937, lng: 78.9629};
  const anchorName = targetActivity?.location || day.destinationName;

  const handleFetchLivePlaces = async () => {
    if (!placesLib) {
      setLiveNotice(
        'Live Google Places lookup is not initialized here — showing curated regional highlights below.',
      );
      return;
    }
    setLiveLoading(true);
    setLiveNotice(null);
    try {
      const res = await discoverNearbyAttractions({
        placesLib,
        anchor: {
          id: `planner-day-${day.dayNumber}`,
          name: anchorName,
          lat: anchorCoord.lat,
          lng: anchorCoord.lng,
          source: 'curated',
        },
        radiusKm: 25,
        category: 'all',
      });
      setLiveResults(res.attractions);
      if (res.attractions.length === 0) {
        setLiveNotice('No additional live attractions found nearby — showing curated suggestions.');
      }
    } catch (err) {
      if (isQuotaLikeError(err)) {
        setLiveNotice('Google Places quota reached — showing curated suggestions instead.');
      } else {
        setLiveNotice('Unable to query live Google Places right now — using curated highlights.');
      }
    } finally {
      setLiveLoading(false);
    }
  };

  const combined = useMemo(() => {
    const existingActivities = trip.days.flatMap((d) =>
      d.activities.filter(
        (act) => !(mode === 'replace' && targetActivity && act.id === targetActivity.id),
      ),
    );
    const seenKeys = new Set<string>();
    const deduped: NearbyAttraction[] = [];
    for (const item of [...liveResults, ...curatedSuggestions]) {
      const idKey = `id:${item.id.trim().toLowerCase()}`;
      const nameKey = `name:${item.name.trim().toLowerCase()}`;
      if (seenKeys.has(idKey) || seenKeys.has(nameKey)) continue;
      if (existingActivities.some((act) => activityMatchesPlace(act, item.id, item.name))) {
        continue;
      }
      seenKeys.add(idKey);
      seenKeys.add(nameKey);
      deduped.push(item);
    }
    return deduped;
  }, [liveResults, curatedSuggestions, trip.days, mode, targetActivity]);

  const filtered = combined.filter((item) => {
    if (!searchText.trim()) return true;
    const q = searchText.trim().toLowerCase();
    return (
      item.name.toLowerCase().includes(q) ||
      item.categoryLabel.toLowerCase().includes(q) ||
      item.formattedAddress.toLowerCase().includes(q)
    );
  });

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={prefs.reducedMotion ? false : {opacity: 0}}
          animate={{opacity: 1}}
          exit={prefs.reducedMotion ? undefined : {opacity: 0}}
          transition={{duration: prefs.reducedMotion ? 0 : 0.2}}
          className="fixed inset-0 z-[115] flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={
            mode === 'replace'
              ? `Replace ${targetActivity?.title ?? 'attraction'}`
              : `Add nearby attraction to Day ${day.dayNumber}`
          }
        >
          <div
            className="fixed inset-0 bg-slate-950/62 backdrop-blur-md"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            initial={prefs.reducedMotion ? false : {opacity: 0, y: 20, scale: 0.97}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={prefs.reducedMotion ? undefined : {opacity: 0, y: 14, scale: 0.97}}
            transition={
              prefs.reducedMotion ? {duration: 0} : {duration: 0.28, ease: [0.16, 1, 0.3, 1]}
            }
            className="relative z-10 w-full sm:max-w-xl max-h-[88vh] rounded-t-3xl sm:rounded-3xl aevyra-glass-strong aevyra-card-glow border-t sm:border border-[var(--glass-gold-border)] shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0" aria-hidden="true">
              <div className="w-10 h-1.5 rounded-full bg-[var(--glass-border-strong)]" />
            </div>

            <header className="px-5 pt-4 pb-3 border-b border-[var(--glass-border)] flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-medium text-[var(--accent-text)]">
                  Day {day.dayNumber} · {day.destinationName}
                </p>
                <h3 className="font-display text-xl font-semibold text-[var(--text-primary)] truncate">
                  {mode === 'replace'
                    ? `Replace "${targetActivity?.title}"`
                    : 'Add Nearby Attraction'}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close attraction picker"
                className="min-w-[40px] min-h-[40px] rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </header>

            <div className="px-5 py-3 border-b border-[var(--glass-border)] space-y-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search
                    className="w-3.5 h-3.5 text-[var(--accent-text)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Filter attractions by name or category..."
                    aria-label="Filter suggested attractions"
                    className={`${GLASS_INPUT_CLASS} pl-9 py-2 text-xs`}
                  />
                </div>
                {placesLib && (
                  <button
                    type="button"
                    onClick={() => void handleFetchLivePlaces()}
                    disabled={liveLoading}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-full aevyra-glass-inner border border-[var(--glass-gold-border)] hover:border-[var(--primary)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
                  >
                    {liveLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-text)]" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                    )}
                    <span>Fetch Live Nearby</span>
                  </button>
                )}
              </div>
              {liveNotice && <p className="text-[11px] text-[var(--text-muted)]">{liveNotice}</p>}
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3.5 space-y-2.5">
              {filtered.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-8 text-center">
                  No matching attractions found. Try clearing your filter or adding a custom stop.
                </p>
              ) : (
                filtered.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl aevyra-glass-inner hover:border-[var(--glass-gold-border)] p-3.5 flex items-start justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--accent-text)] font-medium">
                        <span>{item.categoryLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{item.distanceKm.toFixed(1)} km</span>
                        {typeof item.rating === 'number' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5 font-mono-tabular">
                              <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                              {item.rating.toFixed(1)}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="text-[var(--text-muted)]">
                          {item.source === 'google_places' ? 'Google Places' : 'Curated Demo'}
                        </span>
                      </div>
                      <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
                        {item.name}
                      </h4>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {item.formattedAddress}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelect(item)}
                      className="aevyra-gold-btn min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{mode === 'replace' ? 'Replace' : 'Add Stop'}</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface CustomInsertModalProps {
  open: boolean;
  kind: 'meal' | 'rest' | 'custom';
  day: ItineraryDay;
  defaultArrival: string;
  onSubmit: (data: {
    title: string;
    location: string;
    arrivalTime: string;
    durationMinutes: number;
    estimatedExpenseInr: number;
    notes: string;
  }) => void;
  onClose: () => void;
}

export function CustomInsertModal({
  open,
  kind,
  day,
  defaultArrival,
  onSubmit,
  onClose,
}: CustomInsertModalProps) {
  const {prefs} = useTheme();
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [arrivalTime, setArrivalTime] = useState(defaultArrival);
  const [durationMinutes, setDurationMinutes] = useState(kind === 'rest' ? 45 : 60);
  const [expense, setExpense] = useState(kind === 'meal' ? 450 : 0);
  const [notes, setNotes] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    setArrivalTime(defaultArrival);
    setLocation(day.destinationName);
    if (kind === 'meal') {
      setTitle(`Regional Lunch / Dining · ${day.destinationName}`);
      setDurationMinutes(60);
      setExpense(450);
      setNotes('Local dining break balanced between sightseeing stops.');
    } else if (kind === 'rest') {
      setTitle(`Afternoon Rest Pause · ${day.destinationName}`);
      setDurationMinutes(45);
      setExpense(0);
      setNotes('Unscheduled recharge pause for tea, shade, or photography.');
    } else {
      setTitle('');
      setDurationMinutes(90);
      setExpense(300);
      setNotes('');
    }
  }, [open, kind, day.destinationName, defaultArrival]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const Icon = kind === 'meal' ? Utensils : kind === 'rest' ? Coffee : Plus;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMessage('Please enter an activity title before saving.');
      return;
    }
    if (parseTimeToMinutes(arrivalTime) === null) {
      setErrorMessage('Please select a valid start time.');
      return;
    }
    const isExactDuplicate = day.activities.some(
      (a) =>
        a.title.trim().toLowerCase() === trimmedTitle.toLowerCase() &&
        a.arrivalTime === arrivalTime,
    );
    if (isExactDuplicate) {
      setErrorMessage('An activity with this title and start time is already scheduled on this day.');
      return;
    }
    setErrorMessage(null);
    onSubmit({
      title: trimmedTitle,
      location: location.trim() || day.destinationName,
      arrivalTime,
      durationMinutes,
      estimatedExpenseInr: Math.max(0, Number(expense) || 0),
      notes: notes.trim(),
    });
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={prefs.reducedMotion ? false : {opacity: 0}}
          animate={{opacity: 1}}
          exit={prefs.reducedMotion ? undefined : {opacity: 0}}
          transition={{duration: prefs.reducedMotion ? 0 : 0.2}}
          className="fixed inset-0 z-[115] flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Insert ${kind} into Day ${day.dayNumber}`}
        >
          <div
            className="fixed inset-0 bg-slate-950/62 backdrop-blur-md"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.form
            onSubmit={handleSave}
            noValidate
            initial={prefs.reducedMotion ? false : {opacity: 0, y: 20, scale: 0.97}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={prefs.reducedMotion ? undefined : {opacity: 0, y: 14, scale: 0.97}}
            transition={
              prefs.reducedMotion ? {duration: 0} : {duration: 0.28, ease: [0.16, 1, 0.3, 1]}
            }
            className="relative z-10 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl aevyra-glass-strong aevyra-card-glow border-t sm:border border-[var(--glass-gold-border)] shadow-2xl p-5 space-y-4"
          >
            <div className="sm:hidden -mt-1 flex justify-center" aria-hidden="true">
              <div className="w-10 h-1.5 rounded-full bg-[var(--glass-border-strong)]" />
            </div>

            <header className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl aevyra-glass-inner border border-[var(--glass-gold-border)] flex items-center justify-center text-[var(--accent-text)]">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-medium text-[var(--accent-text)]">
                    Day {day.dayNumber} · {day.destinationName}
                  </p>
                  <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                    {kind === 'meal'
                      ? 'Add Meal Break'
                      : kind === 'rest'
                        ? 'Add Rest Break'
                        : 'Add Custom Activity'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="w-9 h-9 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </header>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-[var(--text-secondary)] block">Title</span>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="e.g., Sunset Point Walk or Café Pause"
                  className={`${GLASS_INPUT_CLASS} py-2 text-xs`}
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-[var(--text-secondary)] block">Location</span>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className={`${GLASS_INPUT_CLASS} py-2 text-xs`}
                />
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)] block">Start</span>
                  <input
                    type="time"
                    value={arrivalTime}
                    onChange={(e) => {
                      if (e.target.value) setArrivalTime(e.target.value);
                    }}
                    className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)] block">Duration (m)</span>
                  <input
                    type="number"
                    min={15}
                    max={480}
                    step={15}
                    value={durationMinutes}
                    onChange={(e) =>
                      setDurationMinutes(Math.max(15, Math.min(480, Number(e.target.value) || 45)))
                    }
                    className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)] block">Est. ₹</span>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={expense}
                    onChange={(e) => setExpense(Math.max(0, Number(e.target.value) || 0))}
                    className={`${GLASS_INPUT_CLASS} py-2 text-xs font-mono-tabular`}
                  />
                </label>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
                Scheduled window: {arrivalTime} – {computeDepartureTime(arrivalTime, durationMinutes)}
              </p>
              <label className="block space-y-1">
                <span className="font-semibold text-[var(--text-secondary)] block">Notes</span>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional notes..."
                  className={`${GLASS_INPUT_CLASS} py-2 text-xs`}
                />
              </label>

              {errorMessage && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-400/45 bg-red-500/12 px-3 py-2 text-xs text-red-700 dark:text-red-200 flex items-center gap-1.5"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--glass-border)]">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="aevyra-gold-btn min-h-[40px] px-5 py-2 rounded-full text-xs font-semibold cursor-pointer"
              >
                Insert into Day {day.dayNumber}
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmActionModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  onConfirm,
  onCancel,
}: ConfirmActionModalProps) {
  const dialog = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    dialog.current?.querySelector('button')?.focus();
    return () => { if (previous instanceof HTMLElement) previous.focus(); };
  }, [open]);
  const {prefs} = useTheme();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={prefs.reducedMotion ? false : {opacity: 0}}
          animate={{opacity: 1}}
          exit={prefs.reducedMotion ? undefined : {opacity: 0}}
          transition={{duration: prefs.reducedMotion ? 0 : 0.2}}
          className="fixed inset-0 z-[120] flex items-center justify-center p-4"
          ref={dialog}
          role="alertdialog"
          onKeyDown={event => {
            if (event.key !== 'Tab') return;
            const buttons = event.currentTarget.querySelectorAll('button');
            const first = buttons[0], last = buttons[buttons.length - 1];
            if (event.target === (event.shiftKey ? first : last)) {
              event.preventDefault();
              (event.shiftKey ? last : first).focus();
            }
          }}
          aria-modal="true"
          aria-label={title}
        >
          <div
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-md"
            onClick={onCancel}
            aria-hidden="true"
          />
          <motion.div
            initial={prefs.reducedMotion ? false : {opacity: 0, y: 14, scale: 0.96}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={prefs.reducedMotion ? undefined : {opacity: 0, y: 10, scale: 0.97}}
            transition={
              prefs.reducedMotion ? {duration: 0} : {duration: 0.24, ease: [0.16, 1, 0.3, 1]}
            }
            className="relative z-10 w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl aevyra-glass-strong aevyra-card-glow border border-[var(--glass-gold-border)] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl border border-amber-400/50 bg-amber-500/15 flex items-center justify-center text-amber-500 dark:text-amber-300 shrink-0">
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="space-y-1 min-w-0 break-words">
                <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  {title}
                </h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{message}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[var(--glass-border)]">
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirm}
                className="min-h-[44px] px-4 py-2 rounded-full bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
