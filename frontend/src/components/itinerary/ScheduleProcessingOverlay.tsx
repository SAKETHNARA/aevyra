import {AnimatePresence, motion} from 'motion/react';
import {AlertCircle, Compass, RefreshCw, Route, Sparkles, X} from 'lucide-react';
import {DestinationMedia} from '../ui/DestinationMedia';
import {useTheme} from '../../store/themeStore';
import type {Destination} from '../../types';

export interface ScheduleProcessingState {
  active: boolean;
  kind: 'optimize_trip' | 'optimize_day' | 'regenerate_day' | 'verify_routes';
  headline: string;
  detail: string;
  error?: string | null;
}

interface ScheduleProcessingOverlayProps {
  state: ScheduleProcessingState | null;
  destination?: Destination;
  onRetry?: () => void;
  onDismiss: () => void;
}

export function ScheduleProcessingOverlay({
  state,
  destination,
  onRetry,
  onDismiss,
}: ScheduleProcessingOverlayProps) {
  const {prefs} = useTheme();
  const isOpen = Boolean(state && (state.active || state.error));

  const Icon =
    state?.kind === 'verify_routes'
      ? Route
      : state?.kind === 'regenerate_day'
        ? RefreshCw
        : state?.kind === 'optimize_trip' || state?.kind === 'optimize_day'
          ? Sparkles
          : Compass;

  return (
    <AnimatePresence>
      {isOpen && state && (
        <motion.div
          initial={prefs.reducedMotion ? false : {opacity: 0}}
          animate={{opacity: 1}}
          exit={prefs.reducedMotion ? undefined : {opacity: 0}}
          transition={{duration: prefs.reducedMotion ? 0 : 0.2}}
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[118] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md"
        >
          <motion.div
            initial={prefs.reducedMotion ? false : {opacity: 0, y: 14, scale: 0.96}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={prefs.reducedMotion ? undefined : {opacity: 0, y: 10, scale: 0.97}}
            transition={
              prefs.reducedMotion ? {duration: 0} : {duration: 0.28, ease: [0.16, 1, 0.3, 1]}
            }
            className="w-full max-w-md rounded-3xl aevyra-glass-strong aevyra-card-glow border border-[var(--glass-gold-border)] overflow-hidden shadow-2xl"
          >
            {/* Destination Scenic Banner */}
            {destination && (
              <div className="relative h-32 overflow-hidden">
                <DestinationMedia
                  imageUrl={destination.imageUrl}
                  illustrationVariant={destination.illustrationVariant}
                  alt=""
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/20" />
                <div className="absolute bottom-3 left-5 right-5 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--accent-text)] truncate">
                    {destination.name}, {destination.state}
                  </span>
                  {state.error && (
                    <button
                      type="button"
                      onClick={onDismiss}
                      aria-label="Dismiss status dialog"
                      className="w-11 h-11 rounded-full bg-slate-950/60 border border-white/20 flex items-center justify-center text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3.5">
                <div
                  className={`w-11 h-11 rounded-2xl aevyra-glass-inner border flex items-center justify-center shrink-0 ${
                    state.error
                      ? 'border-red-400/50 text-red-500 dark:text-red-300'
                      : 'border-[var(--glass-gold-border)] text-[var(--accent-text)]'
                  }`}
                >
                  {state.error ? (
                    <AlertCircle className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <Icon
                      className={`w-5 h-5 ${
                        !prefs.reducedMotion && state.active ? 'animate-spin' : ''
                      }`}
                      aria-hidden="true"
                    />
                  )}
                </div>
                <div className="min-w-0 space-y-1">
                  <h3 className="font-display text-xl font-semibold text-[var(--text-primary)] leading-tight">
                    {state.error ? 'Schedule Update Interrupted' : state.headline}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {state.error || state.detail}
                  </p>
                </div>
              </div>

              {/* Indeterminate Truthful Progress Bar while active */}
              {state.active && !state.error && (
                <div className="h-1.5 w-full rounded-full bg-[var(--glass-light)] overflow-hidden">
                  <div className="h-full w-full aevyra-shimmer rounded-full" />
                </div>
              )}

              {/* Recovery Actions on Error */}
              {state.error && (
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--glass-border)]">
                  <button
                    type="button"
                    onClick={onDismiss}
                    className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner text-xs font-semibold text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    Dismiss
                  </button>
                  {onRetry && (
                    <button
                      type="button"
                      onClick={onRetry}
                    className="aevyra-gold-btn min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Try Again</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
