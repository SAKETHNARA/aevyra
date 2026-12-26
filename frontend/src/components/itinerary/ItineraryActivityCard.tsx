import React, {useEffect, useRef, useState} from 'react';
import {safeExternalHttpUrl} from '../../utils/safeUrl';
import {AnimatePresence, motion} from 'motion/react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Check,
  Clock,
  Coffee,
  Compass,
  Copy,
  Edit3,
  ExternalLink,
  GripVertical,
  Info,
  Lock,
  MapPin,
  Pin,
  Plus,
  RefreshCw,
  Route,
  Sparkles,
  Trash2,
  Unlock,
  Utensils,
} from 'lucide-react';
import {SAMPLE_DESTINATIONS} from '../../data/destinations';
import {GLASS_INPUT_CLASS, GlassCard} from '../glass';
import {MOTION_SPRING, MOTION_TRANSITION} from '../../motion';
import type {ActivityUpdatePatch} from '../../store/itineraryStore';
import type {
  ActivityPriority,
  ItineraryActivity,
  ItineraryDay,
  ItineraryIssue,
  TransportMode,
} from '../../types';

const TRANSPORT_OPTIONS: TransportMode[] = ['Car', 'Train', 'Flight', 'Bike', 'Bus'];

const PRIORITY_OPTIONS: Array<{value: ActivityPriority; label: string}> = [
  {value: 'must_visit', label: 'Must Visit'},
  {value: 'high', label: 'High'},
  {value: 'normal', label: 'Normal'},
  {value: 'optional', label: 'Optional'},
];

interface ItineraryActivityCardProps {
  activity: ItineraryActivity;
  index: number;
  totalInDay: number;
  dayNumber: number;
  allDays: ItineraryDay[];
  issues: ItineraryIssue[];
  isSelected: boolean;
  reducedMotion?: boolean;
  onSelect: () => void;
  onUpdate: (patch: ActivityUpdatePatch) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onMoveToDay: (targetDayNumber: number) => void;
  onDuplicate: () => void;
  onReplace: () => void;
  onRemove: () => void;
  onViewPlaceInfo: () => void;
  onInsertBelow: (kind: 'nearby' | 'meal' | 'rest' | 'custom') => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  onTouchDragStart?: (e: React.TouchEvent) => void;
  onTouchDragMove?: (e: React.TouchEvent) => void;
  onTouchDragEnd?: (e: React.TouchEvent) => void;
  isDragging?: boolean;
  isDragTarget?: boolean;
}

export function ItineraryActivityCard({
  activity,
  index,
  totalInDay,
  dayNumber,
  allDays,
  issues,
  isSelected,
  reducedMotion = false,
  onSelect,
  onUpdate,
  onMoveUp,
  onMoveDown,
  onMoveToDay,
  onDuplicate,
  onReplace,
  onRemove,
  onViewPlaceInfo,
  onInsertBelow,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onTouchDragStart,
  onTouchDragMove,
  onTouchDragEnd,
  isDragging = false,
  isDragTarget = false,
}: ItineraryActivityCardProps) {
  const [expandedEditor, setExpandedEditor] = useState(false);
  const [showInsertBar, setShowInsertBar] = useState(false);
  const [titleDraft, setTitleDraft] = useState(activity.title);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setTitleDraft(activity.title);
  }, [activity.title]);

  const matchedPhoto = SAMPLE_DESTINATIONS.find((d) =>
    `${activity.title} ${activity.location}`.toLowerCase().includes(d.name.toLowerCase()),
  )?.imageUrl;

  useEffect(() => {
    setImgError(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setImgLoaded(true);
    } else {
      setImgLoaded(false);
    }
  }, [matchedPhoto]);

  const isLocked = Boolean(activity.locked);
  const isFixedTime = Boolean(activity.fixedTime);
  const isMandatory = Boolean(activity.mandatory || activity.priority === 'must_visit');
  const isCompleted = Boolean(activity.completed);

  const primaryIssue = issues[0];

  const handleDragKeyDown = (e: React.KeyboardEvent) => {
    if (e.altKey && e.key === 'ArrowUp' && index > 0) {
      e.preventDefault();
      onMoveUp();
    } else if (e.altKey && e.key === 'ArrowDown' && index < totalInDay - 1) {
      e.preventDefault();
      onMoveDown();
    }
  };

  return (
    <motion.div
      layout={reducedMotion ? false : 'position'}
      transition={
        reducedMotion ? MOTION_TRANSITION.instant : {layout: MOTION_SPRING.itineraryReorder}
      }
      className="space-y-2"
    >
      {/* Transfer Leg Connector between consecutive stops */}
      {index > 0 && (
        <div className="flex items-center gap-2.5 pl-4 sm:pl-6 text-[11px] text-[var(--text-muted)]">
          <div className="flex flex-col items-center" aria-hidden="true">
            <span className="w-px h-4 bg-gradient-to-b from-[var(--primary)]/70 to-[var(--glass-border)]" />
          </div>
          <Route className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
          {activity.travelDataSource === 'verified_route' &&
          typeof activity.travelFromPrevKm === 'number' &&
          typeof activity.travelFromPrevMinutes === 'number' ? (
            <span className="font-mono-tabular text-[var(--text-secondary)]">
              Verified route · {activity.travelFromPrevKm} km · {activity.travelFromPrevMinutes} min
              {activity.transportMode ? ` (${activity.transportMode})` : ''}
            </span>
          ) : (
            <span>
              {activity.transportMode ? `${activity.transportMode} transfer` : 'Transfer to next stop'}{' '}
              · Road time not yet verified
            </span>
          )}
        </div>
      )}

      {/* Valid Drop Target Indicator Bar */}
      {isDragTarget && !isDragging && (
        <div
          aria-hidden="true"
          className="h-1.5 rounded-full mx-2 transition-all"
          style={{background: 'var(--gold-gradient)'}}
        />
      )}

      {/* Draggable Card Shell */}
      <div
        draggable
        data-stop-day={dayNumber}
        data-stop-index={index}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onDragEnd={onDragEnd}
        onKeyDown={handleDragKeyDown}
        className={`relative rounded-[var(--radius-glass)] ${
          reducedMotion ? '' : 'transition-all duration-200'
        } ${isDragging ? 'opacity-45 scale-[0.985]' : 'hover:-translate-y-0.5'} ${
          isDragTarget
            ? 'ring-2 ring-[var(--border-focus)] shadow-[0_0_32px_-8px_var(--gold-glow)]'
            : ''
        }`}
      >
        <GlassCard
          variant={isSelected ? 'gold' : 'medium'}
          className={`p-4 sm:p-5 space-y-3.5 ${
            isSelected
              ? 'border-[var(--primary)]'
              : 'hover:border-[var(--glass-gold-border)]'
          } ${isCompleted ? 'opacity-80' : ''}`}
        >
          {/* Card Header Row */}
          <div className="flex items-start gap-2.5 sm:gap-3.5">
            {/* Drag Handle + Animated Completion Checkbox */}
            <div className="flex flex-col items-center gap-2 pt-0.5 shrink-0">
              <button
                type="button"
                onTouchStart={onTouchDragStart}
                onTouchMove={onTouchDragMove}
                onTouchEnd={onTouchDragEnd}
                title="Drag to reorder or press Alt + Up/Down"
                aria-label={`Drag handle for ${activity.title}. Use Alt+ArrowUp or Alt+ArrowDown or Move Up/Down buttons to reorder.`}
                className="min-w-[44px] min-h-[44px] rounded-xl aevyra-glass-inner hover:border-[var(--glass-gold-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-text)] cursor-grab active:cursor-grabbing touch-none transition-colors"
              >
                <GripVertical className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onUpdate({completed: !isCompleted})}
                aria-pressed={isCompleted}
                aria-label={
                  isCompleted
                    ? `Mark ${activity.title} incomplete`
                    : `Mark ${activity.title} complete`
                }
                className={`w-11 h-11 rounded-full border flex items-center justify-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                  isCompleted
                    ? 'aevyra-gold-btn border-transparent'
                    : 'aevyra-glass-inner border-[var(--glass-border)] text-transparent hover:border-[var(--glass-gold-border)]'
                }`}
              >
                <motion.span
                  key={isCompleted ? 'done' : 'todo'}
                  initial={reducedMotion ? false : {scale: 0.7}}
                  animate={{scale: 1}}
                  transition={reducedMotion ? MOTION_TRANSITION.instant : MOTION_SPRING.microPop}
                  className="inline-flex items-center justify-center"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                </motion.span>
              </button>
            </div>

            {/* Compact Destination Photography Thumbnail */}
            {matchedPhoto && (
              <button
                type="button"
                onClick={onSelect}
                className="relative hidden sm:block w-16 h-16 rounded-xl overflow-hidden border border-[var(--glass-border)] shrink-0 cursor-pointer bg-[var(--glass-light)] group"
                aria-label={`Focus ${activity.title} on map`}
              >
                {!imgLoaded && !imgError && (
                  <div className="absolute inset-0 aevyra-shimmer" aria-hidden="true" />
                )}
                {!imgError ? (
                  <img
                    ref={imgRef}
                    src={matchedPhoto}
                    alt={activity.title}
                    referrerPolicy="no-referrer"
                    onLoad={() => setImgLoaded(true)}
                    onError={() => setImgError(true)}
                    className={`w-full h-full object-cover transition-all duration-300 group-hover:scale-105 ${
                      imgLoaded ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[var(--accent-text)]">
                    <Compass className="w-5 h-5" aria-hidden="true" />
                  </div>
                )}
              </button>
            )}

            {/* Main Info & Clean Unboxed Status Metadata */}
            <div className="min-w-0 flex-1 space-y-1 cursor-pointer" onClick={onSelect}>
              <div className="text-xs text-[var(--accent-text)] font-medium flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <span className="font-mono-tabular font-semibold">Stop {index + 1}</span>
                <span aria-hidden="true">·</span>
                <span>{activity.category}</span>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[200px] text-[var(--text-secondary)]">
                  {activity.location}
                </span>
                {isMandatory && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--primary)] font-semibold">Anchor</span>
                  </>
                )}
                {isLocked && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--text-primary)] font-semibold">Locked</span>
                  </>
                )}
                {isFixedTime && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--text-secondary)]">Fixed Time</span>
                  </>
                )}
              </div>

              <h4
                className={`font-display text-lg sm:text-xl font-semibold text-[var(--text-primary)] leading-snug ${
                  isCompleted ? 'line-through opacity-75' : ''
                }`}
              >
                {activity.title}
              </h4>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[var(--text-muted)] font-mono-tabular">
                <span>
                  {activity.arrivalTime} – {activity.departureTime} ({activity.durationMinutes}m)
                </span>
                {activity.transportMode && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{activity.transportMode}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="text-[var(--text-secondary)]">
                  Est. ₹{(activity.estimatedExpenseInr || 0).toLocaleString('en-IN')}
                </span>
                {activity.addedFrom && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>via {activity.addedFrom}</span>
                  </>
                )}
              </div>
            </div>

            {/* Right Quick Controls */}
            <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onUpdate({locked: !isLocked})}
                aria-pressed={isLocked}
                title={isLocked ? 'Unlock activity' : 'Lock activity against auto rearrangement'}
                aria-label={isLocked ? `Unlock ${activity.title}` : `Lock ${activity.title}`}
                className={`min-h-[44px] min-w-[44px] px-2.5 rounded-full flex items-center justify-center gap-1 text-xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                  isLocked
                    ? 'aevyra-glass-inner border border-[var(--glass-gold-border)] text-[var(--accent-text)]'
                    : 'aevyra-glass-inner text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--glass-gold-border)]'
                }`}
              >
                {isLocked ? (
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setExpandedEditor((v) => !v)}
                aria-expanded={expandedEditor}
                aria-label={`Edit details for ${activity.title}`}
                className={`min-h-[44px] px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                  expandedEditor
                    ? 'aevyra-gold-btn'
                    : 'aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[var(--text-primary)]'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{expandedEditor ? 'Done' : 'Edit'}</span>
              </button>

              <button
                type="button"
                onClick={onViewPlaceInfo}
                aria-label={`Full place information for ${activity.title}`}
                className="min-h-[44px] px-3 py-1.5 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Info className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                <span className="hidden md:inline">Info</span>
              </button>
            </div>
          </div>

          {/* Issue Notice inside card if present */}
          {primaryIssue && (
            <div
              className={`rounded-xl px-3 py-2 text-[11px] flex items-start gap-2 border ${
                primaryIssue.severity === 'error'
                  ? 'border-red-400/50 bg-red-500/12 text-[var(--text-primary)]'
                  : primaryIssue.severity === 'warning'
                    ? 'border-amber-400/50 bg-amber-500/12 text-[var(--text-primary)]'
                    : 'border-[var(--glass-border)] aevyra-glass-inner text-[var(--text-secondary)]'
              }`}
            >
              <AlertTriangle
                className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                  primaryIssue.severity === 'error'
                    ? 'text-red-500 dark:text-red-300'
                    : 'text-amber-500 dark:text-amber-300'
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <span className="font-semibold">{primaryIssue.title}</span>{' '}
                <span className="text-[11px] opacity-80">
                  ({primaryIssue.basis === 'verified' ? 'Verified' : 'Estimate'})
                </span>
                <span className="block text-[var(--text-secondary)]">{primaryIssue.message}</span>
              </div>
            </div>
          )}

          {/* Notes */}
          {activity.notes && (
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{activity.notes}</p>
          )}

          {/* Inline Synchronized Timing & Cost Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2.5 border-t border-[var(--glass-border)] text-xs">
            <label className="space-y-1">
              <span className="text-[11px] text-[var(--text-muted)] block">Arrival</span>
              <input
                type="time"
                value={activity.arrivalTime}
                onChange={(e) => {
                  if (e.target.value) onUpdate({arrivalTime: e.target.value});
                }}
              className={`${GLASS_INPUT_CLASS} min-h-[44px] py-1.5 px-2.5 text-xs font-mono-tabular`}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[var(--text-muted)] block">Departure</span>
              <input
                type="time"
                value={activity.departureTime}
                onChange={(e) => {
                  if (e.target.value) onUpdate({departureTime: e.target.value});
                }}
              className={`${GLASS_INPUT_CLASS} min-h-[44px] py-1.5 px-2.5 text-xs font-mono-tabular`}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[var(--text-muted)] block">Duration (min)</span>
              <div className="relative">
                <Clock
                  className="w-3.5 h-3.5 text-[var(--accent-text)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="number"
                  min={15}
                  max={720}
                  step={15}
                  value={activity.durationMinutes}
                  onChange={(e) =>
                    onUpdate({
                      durationMinutes: Math.max(15, Math.min(720, Number(e.target.value) || 60)),
                    })
                  }
                  className={`${GLASS_INPUT_CLASS} min-h-[44px] py-1.5 pl-8 pr-2 text-xs font-mono-tabular`}
                />
              </div>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[var(--text-muted)] block">Est. Cost (₹)</span>
              <input
                type="number"
                min={0}
                step={50}
                value={activity.estimatedExpenseInr}
                onChange={(e) =>
                  onUpdate({estimatedExpenseInr: Math.max(0, Number(e.target.value) || 0)})
                }
                className={`${GLASS_INPUT_CLASS} min-h-[44px] py-1.5 px-2.5 text-xs font-mono-tabular`}
              />
            </label>
          </div>

          {/* Animated Expanded Editor Drawer */}
          <AnimatePresence initial={false}>
            {expandedEditor && (
              <motion.div
                initial={reducedMotion ? false : {opacity: 0, y: -6}}
                animate={{opacity: 1, y: 0}}
                exit={reducedMotion ? undefined : {opacity: 0, y: -6}}
                transition={reducedMotion ? MOTION_TRANSITION.instant : MOTION_TRANSITION.layout}
                className="pt-3 border-t border-[var(--glass-border)] space-y-3 text-xs"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">
                      Activity Title
                    </span>
                    <input
                      type="text"
                      value={titleDraft}
                      onChange={(e) => {
                        const next = e.target.value;
                        setTitleDraft(next);
                        if (next.trim().length > 0) {
                          onUpdate({title: next});
                        }
                      }}
                      onBlur={() => {
                        if (!titleDraft.trim()) {
                          setTitleDraft(activity.title);
                        } else if (titleDraft !== titleDraft.trim()) {
                          const trimmed = titleDraft.trim();
                          setTitleDraft(trimmed);
                          onUpdate({title: trimmed});
                        }
                      }}
                      className={`${GLASS_INPUT_CLASS} py-1.5 px-2.5 text-xs`}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">Location</span>
                    <input
                      type="text"
                      value={activity.location}
                      onChange={(e) => onUpdate({location: e.target.value})}
                      className={`${GLASS_INPUT_CLASS} py-1.5 px-2.5 text-xs`}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">
                      Transport Mode
                    </span>
                    <select
                      value={activity.transportMode ?? 'Car'}
                      onChange={(e) => onUpdate({transportMode: e.target.value as TransportMode})}
                      className={`${GLASS_INPUT_CLASS} py-1.5 px-2.5 text-xs [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
                    >
                      {TRANSPORT_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">Priority</span>
                    <select
                      value={activity.priority ?? (activity.mandatory ? 'must_visit' : 'normal')}
                      onChange={(e) =>
                        onUpdate({
                          priority: e.target.value as ActivityPriority,
                          mandatory: e.target.value === 'must_visit',
                        })
                      }
                      className={`${GLASS_INPUT_CLASS} py-1.5 px-2.5 text-xs [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
                    >
                      {PRIORITY_OPTIONS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)] block">Personal Notes</span>
                  <textarea
                    rows={2}
                    value={activity.notes}
                    onChange={(e) => onUpdate({notes: e.target.value})}
                    placeholder="Entry timings, dress code, ticket info, lunch spot..."
                    className={`${GLASS_INPUT_CLASS} py-1.5 px-2.5 text-xs resize-none`}
                  />
                </label>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onUpdate({fixedTime: !isFixedTime})}
                    aria-pressed={isFixedTime}
                    className={`min-h-[44px] px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                      isFixedTime
                        ? 'aevyra-gold-btn font-semibold'
                        : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Pin className="w-3 h-3" aria-hidden="true" />
                    <span>{isFixedTime ? 'Fixed Time Slot' : 'Pin Visit Time'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({
                        mandatory: !isMandatory,
                        priority: !isMandatory ? 'must_visit' : 'normal',
                      })
                    }
                    aria-pressed={isMandatory}
                    className={`min-h-[44px] px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] ${
                      isMandatory
                        ? 'aevyra-gold-btn font-semibold'
                        : 'aevyra-glass-inner text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    <span>{isMandatory ? 'Mandatory Anchor' : 'Mark Mandatory'}</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Bottom Action Strip: Accessible Reorder + Move Day + Directions + Duplicate + Replace + Remove */}
          <div className="pt-2.5 border-t border-[var(--glass-border)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onMoveUp}
                disabled={index === 0}
                aria-label={`Move ${activity.title} up`}
                className="min-h-[40px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[var(--text-primary)] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <ArrowUp className="w-3 h-3" aria-hidden="true" />
                <span>Up</span>
              </button>

              <button
                type="button"
                onClick={onMoveDown}
                disabled={index >= totalInDay - 1}
                aria-label={`Move ${activity.title} down`}
                className="min-h-[40px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[var(--text-primary)] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <ArrowDown className="w-3 h-3" aria-hidden="true" />
                <span>Down</span>
              </button>

              {allDays.length > 1 && (
                <label className="inline-flex items-center gap-1 min-h-[40px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] transition-colors">
                  <ArrowRightLeft className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                  <select
                    value={dayNumber}
                    aria-label={`Move ${activity.title} to another day`}
                    onChange={(e) => {
                      const target = Number(e.target.value);
                      if (target !== dayNumber) onMoveToDay(target);
                    }}
                    className="bg-transparent text-[var(--text-primary)] font-medium focus:outline-none cursor-pointer [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]"
                  >
                    {allDays.map((d) => (
                      <option key={d.dayNumber} value={d.dayNumber}>
                        Day {d.dayNumber}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {safeExternalHttpUrl(activity.googleMapsUrl) && (
                <a
                  href={safeExternalHttpUrl(activity.googleMapsUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 transition-colors"
                >
                  <ExternalLink className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Directions</span>
                </a>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onDuplicate}
                aria-label={`Duplicate ${activity.title}`}
                className="min-h-[40px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>Duplicate</span>
              </button>

              <button
                type="button"
                onClick={onReplace}
                aria-label={`Replace ${activity.title} with another attraction`}
                className="min-h-[40px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                <span>Replace</span>
              </button>

              <button
                type="button"
                onClick={() => setShowInsertBar((v) => !v)}
                aria-expanded={showInsertBar}
                className="min-h-[40px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[var(--accent-text)] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                <span>Insert Below</span>
              </button>

              <button
                type="button"
                onClick={onRemove}
                aria-label={`Remove ${activity.title}`}
                className="min-h-[40px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-full aevyra-glass-inner text-[var(--text-muted)] hover:text-red-500 dark:hover:text-red-300 hover:border-red-400/50 inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                <span className="hidden sm:inline">Remove</span>
              </button>
            </div>
          </div>

          {/* Animated Inline Insert-Between-Stops Quick Menu */}
          <AnimatePresence initial={false}>
            {showInsertBar && (
              <motion.div
                initial={reducedMotion ? false : {opacity: 0, y: -4}}
                animate={{opacity: 1, y: 0}}
                exit={reducedMotion ? undefined : {opacity: 0, y: -4}}
                transition={reducedMotion ? MOTION_TRANSITION.instant : MOTION_TRANSITION.micro}
                className="pt-2.5 border-t border-dashed border-[var(--glass-gold-border)] flex flex-wrap items-center gap-2 text-xs"
              >
                <span className="text-[11px] text-[var(--text-muted)]">
                  Insert after Stop {index + 1}:
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowInsertBar(false);
                    onInsertBelow('nearby');
                  }}
                  className="min-h-[34px] px-3 py-1 rounded-full aevyra-gold-btn text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <MapPin className="w-3 h-3" aria-hidden="true" />
                  <span>Nearby Attraction</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowInsertBar(false);
                    onInsertBelow('meal');
                  }}
                  className="min-h-[34px] px-3 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Utensils className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Meal Break</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowInsertBar(false);
                    onInsertBelow('rest');
                  }}
                  className="min-h-[34px] px-3 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Coffee className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Rest Break</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowInsertBar(false);
                    onInsertBelow('custom');
                  }}
                  className="min-h-[34px] px-3 py-1 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Custom Activity</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </GlassCard>
      </div>
    </motion.div>
  );
}
