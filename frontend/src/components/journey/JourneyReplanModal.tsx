import {AlertTriangle, ArrowRight, Check, Lock, Sparkles} from 'lucide-react';
import {GlassModal} from '../glass';
import type {JourneyReplanProposal} from '../../types';

interface JourneyReplanModalProps {
  proposal: JourneyReplanProposal | null;
  onApprove: (proposal: JourneyReplanProposal) => void;
  onDismiss: () => void;
}

export function JourneyReplanModal({
  proposal,
  onApprove,
  onDismiss,
}: JourneyReplanModalProps) {
  return (
    <GlassModal
      open={Boolean(proposal)}
      onClose={onDismiss}
      size="md"
      subtitle={
        proposal ? `Dynamic Replan Suggestion · Day ${proposal.dayNumber}` : undefined
      }
      title={
        proposal
          ? proposal.triggerType === 'delay'
            ? 'Review Delay Schedule Adjustments'
            : 'Review Freed-Time Schedule Adjustments'
          : undefined
      }
    >
      {proposal && (
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" aria-hidden="true" />
            <span>{proposal.summary}</span>
          </p>

          {proposal.preservedCount > 0 && (
            <div className="rounded-xl aevyra-glass-inner px-3.5 py-2.5 text-xs text-[var(--text-secondary)] flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
              <span>
                {proposal.preservedCount} completed, arrived, or locked{' '}
                {proposal.preservedCount === 1 ? 'stop is' : 'stops are'} preserved untouched.
              </span>
            </div>
          )}

          {proposal.overflowWarning && (
            <div className="rounded-xl border border-amber-400/45 bg-amber-500/12 px-3.5 py-2.5 text-xs text-[var(--text-primary)] flex items-start gap-2">
              <AlertTriangle
                className="w-4 h-4 text-amber-500 dark:text-amber-300 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{proposal.overflowWarning}</span>
            </div>
          )}

          {/* Proposed Changes List */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Proposed Planned Times ({proposal.changes.length})
            </p>
            <div className="divide-y divide-[var(--glass-border-subtle)] rounded-2xl aevyra-glass-inner overflow-hidden">
              {proposal.changes.map((chg) => (
                <div
                  key={chg.activityId}
                  className="px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                >
                  <span className="font-semibold text-[var(--text-primary)] truncate">
                    {chg.title}
                  </span>
                  <span className="font-mono-tabular inline-flex items-center gap-2 text-[11px] shrink-0">
                    <span className="text-[var(--text-muted)] line-through">
                      {chg.oldArrival}–{chg.oldDeparture}
                    </span>
                    <ArrowRight className="w-3 h-3 text-[var(--accent-text)]" aria-hidden="true" />
                    <span className="font-semibold text-[var(--accent-text)]">
                      {chg.newArrival}–{chg.newDeparture}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-[var(--text-muted)]">
            Calculated deterministically from planned durations and 15-minute transition buffers.
            Live weather, road closures, and traffic are not assumed unless verified externally.
          </p>

          <div className="flex flex-wrap justify-end gap-2.5 pt-2 border-t border-[var(--glass-border-subtle)]">
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-[var(--glass-gold-border)] text-xs sm:text-sm font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              Keep Current Schedule
            </button>
            <button
              type="button"
              onClick={() => onApprove(proposal)}
              className="aevyra-gold-btn min-h-[44px] px-5 py-2 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>Approve &amp; Apply Changes</span>
            </button>
          </div>
        </div>
      )}
    </GlassModal>
  );
}
