import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {AnimatePresence, motion} from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  Clock,
  Compass,
  Info,
  MapPin,
  Plus,
  RotateCcw,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import {useItineraryStops} from '../../store/itineraryStore';
import {useSavedDestinations} from '../../store/savedStore';
import {useTheme} from '../../store/themeStore';
import {GLASS_INPUT_CLASS} from '../glass';
import {
  analyzeScheduling,
  computeDepartureTime,
  detectDuplicatesInTrip,
  findAllPlaceOccurrences,
  parseTimeToMinutes,
  suggestOpenTimeSlot,
  validateIndiaLocationInput,
} from '../../services/itinerary/schedulingAssistant';
import {toLocalIsoDate} from '../../utils/common';
import type {DuplicateItineraryMatch} from '../../types';

const DURATION_PRESETS = [
  {label: '30m', minutes: 30},
  {label: '1h', minutes: 60},
  {label: '1.5h', minutes: 90},
  {label: '2h', minutes: 120},
  {label: '3h', minutes: 180},
  {label: 'Half Day', minutes: 240},
];

export function AddToItineraryModal() {
  const {
    trips,
    activeTrip,
    modalCandidate,
    closeAddToItineraryModal,
    executeAddToItinerary,
    removeActivityFromDay,
  } = useItineraryStops();
  const {preferredStartLocation} = useSavedDestinations();
  const {prefs} = useTheme();

  const defaultDraftTrip = useMemo(
    () => trips.find((t) => t.isCurrentDraft) ?? activeTrip ?? trips[0],
    [trips, activeTrip],
  );

  const [targetMode, setTargetMode] = useState<'draft' | 'existing' | 'new'>('draft');
  const [existingTripId, setExistingTripId] = useState<string>(defaultDraftTrip?.id ?? '');
  const [selectedDayNum, setSelectedDayNum] = useState<number>(1);
  const [createNewDay, setCreateNewDay] = useState(false);
  const [newDayTitle, setNewDayTitle] = useState('');

  // New trip fields
  const [newTripTitle, setNewTripTitle] = useState('');
  const [newTripStartLocation, setNewTripStartLocation] = useState(
    preferredStartLocation || 'Hyderabad',
  );
  const [newTripStartDate, setNewTripStartDate] = useState('');
  const [newTripEndDate, setNewTripEndDate] = useState('');

  // Scheduling & details
  const [arrivalTime, setArrivalTime] = useState('10:00');
  const [durationMinutes, setDurationMinutes] = useState(90);
  const [estimatedExpenseInr, setEstimatedExpenseInr] = useState(0);
  const [notes, setNotes] = useState('');
  const [mandatory, setMandatory] = useState(false);
  const [duplicateMode, setDuplicateMode] = useState<'add_new' | 'move_existing'>('add_new');
  const [moveTargetMatch, setMoveTargetMatch] = useState<DuplicateItineraryMatch | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  // Determine active target trip object when mode is draft or existing
  const targetTrip = useMemo(() => {
    if (targetMode === 'new') return undefined;
    if (targetMode === 'draft') return defaultDraftTrip;
    return trips.find((t) => t.id === existingTripId) ?? defaultDraftTrip;
  }, [targetMode, defaultDraftTrip, trips, existingTripId]);

  const latestContextRef = useRef({trips, activeTrip, preferredStartLocation});
  latestContextRef.current = {trips, activeTrip, preferredStartLocation};

  // Reset modal form smoothly ONLY when a new candidate is opened
  useEffect(() => {
    if (!modalCandidate) return;
    const {
      trips: currentTrips,
      activeTrip: currentActiveTrip,
      preferredStartLocation: currentStartLocation,
    } = latestContextRef.current;
    const now = new Date();
    const startIso = toLocalIsoDate(
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7),
    );
    const endIso = toLocalIsoDate(
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + 10),
    );

    const baseTrip =
      currentTrips.find((t) => t.isCurrentDraft) ?? currentActiveTrip ?? currentTrips[0];
    const firstDay = baseTrip?.days[0];
    const defaultDuration = modalCandidate.recommendedDurationMinutes ?? 90;
    const suggestedSlot = firstDay
      ? suggestOpenTimeSlot(
          firstDay.activities,
          defaultDuration,
          baseTrip.dailyStartTime,
          baseTrip.dailyEndTime,
        )
      : null;

    setTargetMode('draft');
    setExistingTripId(baseTrip?.id ?? '');
    setSelectedDayNum(firstDay?.dayNumber ?? 1);
    setCreateNewDay(!firstDay);
    setNewDayTitle(`${modalCandidate.name} Exploration`);
    setNewTripTitle(`${modalCandidate.name} Journey`);
    setNewTripStartLocation(currentStartLocation || 'Hyderabad');
    setNewTripStartDate(startIso);
    setNewTripEndDate(endIso);
    setDurationMinutes(defaultDuration);
    setArrivalTime(suggestedSlot?.arrivalTime ?? '10:00');
    setEstimatedExpenseInr(modalCandidate.estimatedExpenseInr ?? 0);
    setNotes(modalCandidate.notes || modalCandidate.location || '');
    setMandatory(false);
    setDuplicateMode('add_new');
    setMoveTargetMatch(null);
    setFormError(null);
    setIsSubmitting(false);
  }, [modalCandidate]);

  // Re-suggest an open slot when user switches target trip or day
  const handleSelectTripOrDay = (nextTripId: string, nextDay: number, isNewDay: boolean) => {
    const tripObj = trips.find((t) => t.id === nextTripId);
    const dayObj = isNewDay ? undefined : tripObj?.days.find((d) => d.dayNumber === nextDay);
    const slot = dayObj
      ? suggestOpenTimeSlot(
          dayObj.activities,
          durationMinutes,
          tripObj?.dailyStartTime,
          tripObj?.dailyEndTime,
        )
      : null;
    if (slot) {
      setArrivalTime(slot.arrivalTime);
    } else if (isNewDay) {
      setArrivalTime(tripObj?.dailyStartTime || '09:00');
    }
  };

  // Close on Escape
  useEffect(() => {
    if (!modalCandidate) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAddToItineraryModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalCandidate, closeAddToItineraryModal]);

  useEffect(() => {
    if (!modalCandidate || typeof document === 'undefined') return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.requestAnimationFrame(() => dialogRef.current?.focus());
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [modalCandidate]);

  const targetTripDuplicates = useMemo(() => {
    if (!modalCandidate || !targetTrip) return [];
    return detectDuplicatesInTrip(targetTrip, modalCandidate);
  }, [modalCandidate, targetTrip]);

  const allWorkspaceOccurrences = useMemo(() => {
    if (!modalCandidate) return [];
    return findAllPlaceOccurrences(trips, modalCandidate.placeId, modalCandidate.name);
  }, [modalCandidate, trips]);

  const effectiveDayNumber =
    targetMode === 'new'
      ? 1
      : createNewDay
        ? (targetTrip?.days.length ?? 0) + 1
        : selectedDayNum;

  const warnings = useMemo(() => {
    if (!modalCandidate) return [];
    return analyzeScheduling({
      trip: targetTrip,
      dayNumber: effectiveDayNumber,
      arrivalTime,
      durationMinutes,
      candidate: modalCandidate,
      creatingNewDay: createNewDay || targetMode === 'new',
      ignoreActivityId:
        duplicateMode === 'move_existing' && moveTargetMatch
          ? moveTargetMatch.activityId
          : undefined,
    });
  }, [
    modalCandidate,
    targetTrip,
    effectiveDayNumber,
    arrivalTime,
    durationMinutes,
    createNewDay,
    targetMode,
    duplicateMode,
    moveTargetMatch,
  ]);

  const computedDeparture = computeDepartureTime(arrivalTime, durationMinutes);

  const handleAutoFindSlot = () => {
    if (!targetTrip || createNewDay) {
      setArrivalTime(targetTrip?.dailyStartTime || '09:00');
      return;
    }
    const dayObj = targetTrip.days.find((d) => d.dayNumber === selectedDayNum);
    if (!dayObj) return;
    const slot = suggestOpenTimeSlot(
      dayObj.activities,
      durationMinutes,
      targetTrip.dailyStartTime,
      targetTrip.dailyEndTime,
      duplicateMode === 'move_existing' && moveTargetMatch
        ? new Set([moveTargetMatch.activityId])
        : undefined,
    );
    if (slot) {
      setArrivalTime(slot.arrivalTime);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalCandidate || isSubmitting) return;
    if (parseTimeToMinutes(arrivalTime) === null) {
      setFormError('Please select a valid arrival time.');
      return;
    }
    if (targetMode === 'new') {
      if (!newTripTitle.trim()) {
        setFormError('Please enter a title for the new trip.');
        return;
      }
      if (newTripStartLocation.trim()) {
        const originCheck = validateIndiaLocationInput(newTripStartLocation);
        if (!originCheck.valid) {
          setFormError(originCheck.reason || 'Please enter an origin city within India.');
          return;
        }
      }
      const todayIso = toLocalIsoDate(new Date());
      if (newTripStartDate && newTripStartDate < todayIso) {
        setFormError('New trip start date cannot be earlier than today.');
        return;
      }
      if (newTripEndDate && newTripStartDate) {
        if (newTripEndDate < newTripStartDate) {
          setFormError('New trip end date must be on or after the start date.');
          return;
        }
        const s = new Date(`${newTripStartDate}T00:00:00`);
        const eDate = new Date(`${newTripEndDate}T00:00:00`);
        const span = Math.round((eDate.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
        if (span > 60) {
          setFormError('Trip length cannot exceed 60 days in this planner.');
          return;
        }
      }
    }

    setFormError(null);
    setIsSubmitting(true);
    executeAddToItinerary({
      candidate: modalCandidate,
      targetMode,
      existingTripId: targetMode === 'existing' ? existingTripId : undefined,
      newTripTitle: targetMode === 'new' ? newTripTitle.trim() : undefined,
      newTripStartLocation: targetMode === 'new' ? newTripStartLocation.trim() : undefined,
      newTripStartDate: targetMode === 'new' ? newTripStartDate : undefined,
      newTripEndDate: targetMode === 'new' ? newTripEndDate : undefined,
      dayNumber: selectedDayNum,
      createNewDay: createNewDay || targetMode === 'new',
      newDayTitle: createNewDay ? newDayTitle.trim() : undefined,
      arrivalTime,
      durationMinutes,
      notes,
      mandatory,
      estimatedExpenseInr,
      duplicateResolution:
        duplicateMode === 'move_existing' && moveTargetMatch ? 'move_existing' : 'add_new',
      moveActivityId:
        duplicateMode === 'move_existing' && moveTargetMatch
          ? moveTargetMatch.activityId
          : undefined,
    });
  };

  return (
    <AnimatePresence>
      {modalCandidate && (
        <div
          className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Schedule ${modalCandidate.name} in itinerary`}
        >
          {/* Backdrop */}
          <motion.div
            initial={prefs.reducedMotion ? {opacity: 1} : {opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            transition={{duration: prefs.reducedMotion ? 0 : 0.2}}
        className="fixed inset-0 bg-slate-950/60"
            onClick={closeAddToItineraryModal}
            aria-hidden="true"
          />

          {/* Frosted Glass Dialog / Mobile Sheet */}
          <motion.div
            initial={prefs.reducedMotion ? false : {opacity: 0, y: 20, scale: 0.97}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={prefs.reducedMotion ? {opacity: 0} : {opacity: 0, y: 16, scale: 0.98}}
            transition={
              prefs.reducedMotion ? {duration: 0} : {duration: 0.28, ease: [0.16, 1, 0.3, 1]}
            }
            ref={dialogRef}
            tabIndex={-1}
            className="relative z-10 w-full sm:max-w-xl max-h-[92vh] rounded-t-3xl sm:rounded-3xl aevyra-glass-strong aevyra-card-glow border-t sm:border border-[var(--glass-gold-border)] shadow-2xl flex flex-col overflow-hidden focus-visible:outline-none"
          >
            {/* Mobile Pull Pill */}
            <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0" aria-hidden="true">
              <span className="w-10 h-1.5 rounded-full bg-[var(--text-muted)]/40" />
            </div>

        {/* Header */}
        <header className="px-5 pt-3 sm:pt-5 pb-3.5 border-b border-[var(--glass-border-subtle)] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-[var(--accent-text)] flex flex-wrap items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Smart Itinerary Scheduling</span>
              {modalCandidate.sourceSurface && (
                <span className="text-[var(--text-muted)]">· {modalCandidate.sourceSurface}</span>
              )}
            </p>
            <h2 id="add-itinerary-dialog-title" className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] leading-tight truncate">
              {modalCandidate.name}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5 truncate">
              <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span className="truncate">
                {modalCandidate.category} · {modalCandidate.location}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={closeAddToItineraryModal}
            aria-label="Close add to itinerary dialog"
            className="min-w-[44px] min-h-[44px] rounded-full aevyra-glass-inner hover:border-[var(--glass-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto overscroll-contain scroll-pb-28 px-5 py-4 space-y-4">
          {/* Existing Occurrences Notice */}
          {allWorkspaceOccurrences.length > 0 && (
            <div className="rounded-2xl aevyra-glass-gold border border-[var(--glass-gold-border)] p-3.5 space-y-2 text-xs">
              <div className="flex items-start gap-2">
                <Info className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-semibold text-[var(--text-primary)]">
                    Already scheduled in {allWorkspaceOccurrences.length}{' '}
                    {allWorkspaceOccurrences.length === 1 ? 'itinerary slot' : 'itinerary slots'}
                  </p>
                  <ul className="space-y-1 text-[11px] text-[var(--text-secondary)]">
                    {allWorkspaceOccurrences.slice(0, 3).map((occ) => (
                      <li
                        key={`${occ.tripId}-${occ.activityId}`}
                        className="flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="truncate">
                          {occ.tripTitle} · Day {occ.dayNumber} ({occ.arrivalTime}–{occ.departureTime})
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {targetTrip?.id === occ.tripId && (
                            <button
                              type="button"
                              onClick={() => {
                                setDuplicateMode('move_existing');
                                setMoveTargetMatch(occ);
                              }}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer ${
                                duplicateMode === 'move_existing' &&
                                moveTargetMatch?.activityId === occ.activityId
                                  ? 'aevyra-gold-btn'
                                  : 'aevyra-glass-light text-[var(--text-primary)] hover:border-[var(--glass-gold-border)]'
                              }`}
                            >
                              {duplicateMode === 'move_existing' &&
                              moveTargetMatch?.activityId === occ.activityId
                                ? 'Moving This Slot'
                                : 'Move Here'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              removeActivityFromDay(occ.tripId, occ.dayNumber, occ.activityId)
                            }
                            className="px-2 py-0.5 rounded-full aevyra-glass-light text-[10px] font-medium text-red-500 dark:text-red-300 hover:border-red-400/60 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {duplicateMode === 'move_existing' && moveTargetMatch && (
                    <button
                      type="button"
                      onClick={() => {
                        setDuplicateMode('add_new');
                        setMoveTargetMatch(null);
                      }}
                      className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                    >
                      Keep existing slot &amp; add a repeat visit instead
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Target Mode Switch with Animated Active Highlight */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-[var(--text-secondary)] block">
              Destination Trip
            </span>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-full aevyra-glass-inner">
              {[
                {id: 'draft' as const, label: 'Current Draft'},
                {id: 'existing' as const, label: 'Existing Trip'},
                {id: 'new' as const, label: 'New Trip'},
              ].map((opt) => {
                const active = targetMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setTargetMode(opt.id);
                      setDuplicateMode('add_new');
                      setMoveTargetMatch(null);
                      if (opt.id === 'draft' && defaultDraftTrip) {
                        const dNum = defaultDraftTrip.days[0]?.dayNumber ?? 1;
                        setSelectedDayNum(dNum);
                        setCreateNewDay(defaultDraftTrip.days.length === 0);
                        handleSelectTripOrDay(
                          defaultDraftTrip.id,
                          dNum,
                          defaultDraftTrip.days.length === 0,
                        );
                      } else if (opt.id === 'existing') {
                        const chosen =
                          trips.find((t) => t.id === existingTripId) ?? defaultDraftTrip;
                        if (chosen) {
                          setExistingTripId(chosen.id);
                          const dNum = chosen.days[0]?.dayNumber ?? 1;
                          setSelectedDayNum(dNum);
                          setCreateNewDay(chosen.days.length === 0);
                          handleSelectTripOrDay(chosen.id, dNum, chosen.days.length === 0);
                        }
                      }
                    }}
                    className={`relative min-h-[44px] px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                      active
                        ? 'text-[var(--text-on-gold)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={prefs.reducedMotion ? undefined : 'add-itinerary-mode-pill'}
                        transition={
                          prefs.reducedMotion
                            ? {duration: 0}
                            : {type: 'spring', stiffness: 420, damping: 32}
                        }
                        className="absolute inset-0 rounded-full aevyra-gold-btn"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selectable Glass Trip Cards for Existing Trip Mode */}
          {targetMode === 'existing' && (
            <div className="space-y-2">
              <span className="text-xs font-semibold text-[var(--text-secondary)] block">
                Choose Trip
              </span>
              <div
                className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-0.5"
                role="radiogroup"
                aria-label="Choose an existing trip"
              >
                {trips.map((t) => {
                  const selectedTrip = existingTripId === t.id;
                  const totalStops = t.days.reduce((sum, d) => sum + d.activities.length, 0);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={selectedTrip}
                      onClick={() => {
                        setExistingTripId(t.id);
                        setDuplicateMode('add_new');
                        setMoveTargetMatch(null);
                        const dNum = t.days[0]?.dayNumber ?? 1;
                        const isNew = t.days.length === 0;
                        setSelectedDayNum(dNum);
                        setCreateNewDay(isNew);
                        handleSelectTripOrDay(t.id, dNum, isNew);
                      }}
                      className={`text-left rounded-2xl p-3 border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-start justify-between gap-2 ${
                        selectedTrip
                          ? 'aevyra-glass-gold border-[var(--primary-light)] shadow-[0_0_24px_-8px_var(--gold-glow)]'
                          : 'aevyra-glass-inner hover:border-[var(--glass-border-strong)]'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {t.title}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] font-mono-tabular truncate">
                          {t.days.length} {t.days.length === 1 ? 'day' : 'days'} · {totalStops}{' '}
                          {totalStops === 1 ? 'stop' : 'stops'}
                          {t.isSampleDemo ? ' · Sample' : ''}
                        </p>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 border ${
                          selectedTrip
                            ? 'bg-[var(--primary)] border-[var(--primary-light)] text-[var(--text-on-gold)]'
                            : 'border-[var(--glass-border)]'
                        }`}
                        aria-hidden="true"
                      >
                        {selectedTrip && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {targetMode === 'new' && (
            <div className="rounded-2xl aevyra-glass-inner p-3.5 space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[var(--text-secondary)] block">
                  New Trip Title
                </span>
                <input
                  type="text"
                  value={newTripTitle}
                  onChange={(e) => setNewTripTitle(e.target.value)}
                  placeholder="e.g., Hyderabad Heritage Weekend"
                  className={`${GLASS_INPUT_CLASS} text-xs py-2`}
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--text-muted)] block">
                    Origin City
                  </span>
                  <input
                    type="text"
                    value={newTripStartLocation}
                    onChange={(e) => setNewTripStartLocation(e.target.value)}
                    className={`${GLASS_INPUT_CLASS} text-xs py-2`}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--text-muted)] block">
                    Start Date
                  </span>
                  <input
                    type="date"
                    value={newTripStartDate}
                    onChange={(e) => setNewTripStartDate(e.target.value)}
                    className={`${GLASS_INPUT_CLASS} text-xs py-2 font-mono-tabular`}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--text-muted)] block">
                    End Date
                  </span>
                  <input
                    type="date"
                    min={newTripStartDate}
                    value={newTripEndDate}
                    onChange={(e) => setNewTripEndDate(e.target.value)}
                    className={`${GLASS_INPUT_CLASS} text-xs py-2 font-mono-tabular`}
                  />
                </label>
              </div>
            </div>
          )}

          {/* Day Selection (for existing/draft trip) */}
          {targetMode !== 'new' && targetTrip && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Select Day in &ldquo;{targetTrip.title}&rdquo;
                </span>
                {targetTripDuplicates.length > 0 && duplicateMode !== 'move_existing' && (
                  <span className="text-[11px] font-medium text-[var(--accent-text)]">
                    Duplicate check: in Day {targetTripDuplicates[0].dayNumber}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {targetTrip.days.map((d) => {
                  const active = !createNewDay && selectedDayNum === d.dayNumber;
                  return (
                    <button
                      key={d.id ?? d.dayNumber}
                      type="button"
                      onClick={() => {
                        setCreateNewDay(false);
                        setSelectedDayNum(d.dayNumber);
                        handleSelectTripOrDay(targetTrip.id, d.dayNumber, false);
                      }}
                      className={`min-h-[44px] px-3 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                        active
                          ? 'aevyra-gold-btn font-semibold'
                          : 'aevyra-glass-light text-[var(--text-secondary)] hover:border-[var(--glass-gold-border)]'
                      }`}
                    >
                      Day {d.dayNumber} · {d.destinationName} ({d.activities.length})
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setCreateNewDay(true);
                    handleSelectTripOrDay(targetTrip.id, targetTrip.days.length + 1, true);
                  }}
                  className={`min-h-[44px] px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                    createNewDay
                      ? 'aevyra-gold-btn font-semibold'
                      : 'aevyra-glass-light border-dashed border-[var(--glass-gold-border)] text-[var(--accent-text)]'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>New Day {targetTrip.days.length + 1}</span>
                </button>
              </div>
              {createNewDay && (
                <input
                  type="text"
                  value={newDayTitle}
                  onChange={(e) => setNewDayTitle(e.target.value)}
                  placeholder="Optional title for new day..."
                  aria-label="New day title"
                  className={`${GLASS_INPUT_CLASS} text-xs py-2`}
                />
              )}
            </div>
          )}

          {/* Arrival Time & Visit Duration */}
          <div className="space-y-2.5 pt-1 border-t border-[var(--glass-border)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Time Slot &amp; Visit Duration
              </span>
              <button
                type="button"
                onClick={handleAutoFindSlot}
                className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Auto-Find Open Slot</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] text-[var(--text-muted)] block">Arrival Time</span>
                <input
                  type="time"
                  value={arrivalTime}
                  onChange={(e) => {
                    if (e.target.value) setArrivalTime(e.target.value);
                  }}
                  className={`${GLASS_INPUT_CLASS} text-xs py-2 font-mono-tabular`}
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-[var(--text-muted)] block">
                  Duration (min)
                </span>
                <input
                  type="number"
                  min={15}
                  max={720}
                  step={15}
                  value={durationMinutes}
                  onChange={(e) =>
                    setDurationMinutes(Math.max(15, Math.min(720, Number(e.target.value) || 60)))
                  }
                  className={`${GLASS_INPUT_CLASS} text-xs py-2 font-mono-tabular`}
                />
              </label>

              <div className="rounded-xl aevyra-glass-inner px-3 py-2 flex flex-col justify-center">
                <span className="text-[11px] text-[var(--text-muted)]">Scheduled Window</span>
                <span className="text-xs font-semibold font-mono-tabular text-[var(--text-primary)] inline-flex items-center gap-1 mt-0.5">
                  <Clock className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>
                    {arrivalTime} – {computedDeparture}
                  </span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {DURATION_PRESETS.map((preset) => (
                <button
                  key={preset.minutes}
                  type="button"
                  onClick={() => setDurationMinutes(preset.minutes)}
                  className={`min-h-[44px] px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                    durationMinutes === preset.minutes
                      ? 'aevyra-glass-gold text-[var(--text-primary)] font-semibold'
                      : 'aevyra-glass-inner text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Scheduling Warnings */}
          {warnings.length > 0 && (
            <div className="space-y-2" role="status">
              {warnings.map((warn, idx) => (
                <div
                  key={`${warn.code}-${idx}`}
                  className={`rounded-xl p-3 text-xs flex items-start gap-2.5 border ${
                    warn.severity === 'warning'
                      ? 'border-amber-400/50 bg-amber-500/12 text-[var(--text-primary)]'
                      : 'border-[var(--glass-border)] aevyra-glass-light text-[var(--text-secondary)]'
                  }`}
                >
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      warn.severity === 'warning'
                        ? 'text-amber-500 dark:text-amber-300'
                        : 'text-[var(--accent-text)]'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-semibold text-[var(--text-primary)]">{warn.title}</p>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      {warn.message}
                    </p>
                    {warn.suggestedArrivalTime && (
                      <button
                        type="button"
                        onClick={() => setArrivalTime(warn.suggestedArrivalTime!)}
                        className="mt-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-full aevyra-gold-btn text-[11px] font-semibold cursor-pointer"
                      >
                        <Check className="w-3 h-3" aria-hidden="true" />
                        <span>
                          Use Suggested Slot ({warn.suggestedArrivalTime}–
                          {warn.suggestedDepartureTime})
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Notes, Budget Estimate & Mandatory Toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-[var(--glass-border)]">
            <label className="sm:col-span-2 space-y-1">
              <span className="text-xs font-semibold text-[var(--text-secondary)] block">
                Visitor Notes
              </span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Tickets, sunset timing, dress code..."
                className={`${GLASS_INPUT_CLASS} text-xs py-2`}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold text-[var(--text-secondary)] block">
                Est. Cost (₹)
              </span>
              <input
                type="number"
                min={0}
                step={50}
                value={estimatedExpenseInr}
                onChange={(e) => setEstimatedExpenseInr(Math.max(0, Number(e.target.value) || 0))}
                className={`${GLASS_INPUT_CLASS} text-xs py-2 font-mono-tabular`}
              />
            </label>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={mandatory}
              onChange={(e) => setMandatory(e.target.checked)}
              className="w-4 h-4 accent-[var(--primary)] rounded cursor-pointer"
            />
            <span>Mark as a must-visit anchor stop for this day</span>
          </label>

          {formError && (
            <p role="alert" className="text-xs text-red-500 dark:text-red-300 font-medium">
              {formError}
            </p>
          )}

          {/* Sticky Footer Actions */}
          <div className="pt-2 border-t border-[var(--glass-border)] flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={closeAddToItineraryModal}
              className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-light hover:border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="aevyra-gold-btn min-h-[44px] px-5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {duplicateMode === 'move_existing' && moveTargetMatch
                  ? 'Move to This Day & Time'
                  : targetMode === 'new'
                    ? 'Create Trip & Add Stop'
                    : `Add to Day ${createNewDay ? (targetTrip?.days.length ?? 0) + 1 : selectedDayNum}`}
              </span>
            </button>
          </div>
        </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function ItineraryActionToast() {
  const {toastState, dismissToast, undoLastItineraryAction} = useItineraryStops();
  const {prefs} = useTheme();

  return (
    <AnimatePresence>
      {toastState && (
        <motion.div
          key={`${toastState.tripId}-${toastState.placeName}-${toastState.actionType}`}
          initial={prefs.reducedMotion ? false : {opacity: 0, y: 16, scale: 0.97}}
          animate={{opacity: 1, y: 0, scale: 1}}
          exit={prefs.reducedMotion ? {opacity: 0} : {opacity: 0, y: 12, scale: 0.97}}
          transition={
            prefs.reducedMotion ? {duration: 0} : {duration: 0.24, ease: [0.16, 1, 0.3, 1]}
          }
          className="fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto sm:w-[420px] z-[105]"
          role="status"
          aria-live="polite"
        >
          <div className="rounded-2xl aevyra-glass-strong aevyra-card-glow border border-[var(--glass-gold-border)] shadow-2xl p-3.5 flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl aevyra-glass-gold flex items-center justify-center text-[var(--accent-text)] shrink-0">
              <Compass className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-xs font-semibold text-[var(--text-primary)] leading-snug">
                {toastState.actionType === 'moved'
                  ? `Moved ${toastState.placeName} to Day ${toastState.dayNumber}`
                  : toastState.actionType === 'created_trip'
                    ? `Created "${toastState.tripTitle}" with ${toastState.placeName}`
                    : `Added ${toastState.placeName} to Day ${toastState.dayNumber}`}
              </p>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                Trip: {toastState.tripTitle}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <Link
                  to={`/plan?trip=${encodeURIComponent(toastState.tripId)}&day=${toastState.dayNumber}`}
                  onClick={dismissToast}
                  className="aevyra-gold-btn min-h-[32px] px-3 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <span>View in Planner</span>
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={undoLastItineraryAction}
                  className="min-h-[32px] px-3 py-1 rounded-full aevyra-glass-light hover:border-[var(--glass-gold-border)] text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Undo2 className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Undo</span>
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Dismiss itinerary notification"
              className="min-w-[30px] min-h-[30px] rounded-full hover:bg-[var(--glass-light)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
