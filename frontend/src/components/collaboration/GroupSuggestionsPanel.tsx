import React, {useState} from 'react';
import {
  Calendar,
  Check,
  Lightbulb,
  MapPin,
  Plus,
  Vote,
  Wallet,
  X,
} from 'lucide-react';
import {GLASS_INPUT_CLASS, GlassBadge, GlassEmptyState, GlassPanel} from '../glass';
import {MemberAvatar} from './TripMembersSection';
import type {
  MemberPermissionMatrix,
  SuggestionCategory,
  SuggestionStatus,
  TripCollaborator,
  TripSuggestion,
} from '../../types';
import type {CollaborationActionFeedback} from '../../store/collaborationStore';

const CATEGORY_OPTIONS: Array<{id: SuggestionCategory; label: string}> = [
  {id: 'destination', label: 'Destination'},
  {id: 'attraction', label: 'Attraction'},
  {id: 'restaurant', label: 'Restaurant'},
  {id: 'hotel', label: 'Hotel / Stay'},
  {id: 'activity', label: 'Activity'},
  {id: 'schedule_change', label: 'Schedule Change'},
];

const STATUS_META: Record<
  SuggestionStatus,
  {label: string; variant: 'warning' | 'success' | 'error' | 'accent'}
> = {
  pending: {label: 'Pending Review', variant: 'warning'},
  approved: {label: 'Approved', variant: 'success'},
  rejected: {label: 'Rejected', variant: 'error'},
  sent_to_poll: {label: 'In Group Vote', variant: 'accent'},
};

interface GroupSuggestionsPanelProps {
  tripDaysCount: number;
  defaultLocation: string;
  suggestions: TripSuggestion[];
  members: TripCollaborator[];
  actorPermissions: MemberPermissionMatrix;
  onAddSuggestion: (input: {
    category: SuggestionCategory;
    placeName: string;
    locationLabel: string;
    reason: string;
    estimatedExpenseInr: number;
    preferredDayNumber: number;
  }) => CollaborationActionFeedback;
  onReviewSuggestion: (
    suggestionId: string,
    decision: Exclude<SuggestionStatus, 'pending'>,
    opts?: {alsoAddToItinerary?: boolean},
  ) => CollaborationActionFeedback;
  onJumpToPolls?: () => void;
}

export function GroupSuggestionsPanel({
  tripDaysCount,
  defaultLocation,
  suggestions,
  members,
  actorPermissions,
  onAddSuggestion,
  onReviewSuggestion,
  onJumpToPolls,
}: GroupSuggestionsPanelProps) {
  const [category, setCategory] = useState<SuggestionCategory>('attraction');
  const [placeName, setPlaceName] = useState('');
  const [locationLabel, setLocationLabel] = useState(defaultLocation);
  const [reason, setReason] = useState('');
  const [estimatedExpenseInr, setEstimatedExpenseInr] = useState(800);
  const [preferredDayNumber, setPreferredDayNumber] = useState(1);
  const [statusFilter, setStatusFilter] = useState<'all' | SuggestionStatus>('all');
  const [feedback, setFeedback] = useState<CollaborationActionFeedback | null>(null);

  const memberById = (id: string) => members.find((m) => m.id === id);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onAddSuggestion({
      category,
      placeName,
      locationLabel,
      reason,
      estimatedExpenseInr,
      preferredDayNumber,
    });
    setFeedback(res);
    if (res.ok) {
      setPlaceName('');
      setReason('');
    }
  };

  const filtered =
    statusFilter === 'all'
      ? suggestions
      : suggestions.filter((s) => s.status === statusFilter);

  return (
    <div className="space-y-6">
      {/* Suggestion Submission Form */}
      <GlassPanel variant="surface" goldBorder className="p-5 sm:p-6 space-y-4 aevyra-card-glow">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--glass-border-subtle)] pb-3.5">
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-[var(--accent-text)] flex items-center gap-1.5">
              <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Collaborative Idea Board · Local Prototype</span>
            </p>
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              Suggest a Place or Schedule Change
            </h2>
          </div>
          {!actorPermissions.canSuggestChanges && (
            <GlassBadge variant="warning">
              Role cannot submit suggestions
            </GlassBadge>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Suggestion category">
            {CATEGORY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={category === opt.id}
                onClick={() => setCategory(opt.id)}
                 className={`min-h-[44px] px-3.5 py-1.5 rounded-full font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors ${
                  category === opt.id
                    ? 'aevyra-gold-btn'
                    : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block space-y-1 lg:col-span-2">
              <span className="font-semibold text-[var(--text-secondary)]">Suggested Place / Change</span>
              <input
                type="text"
                required
                disabled={!actorPermissions.canSuggestChanges}
                value={placeName}
                onChange={(e) => setPlaceName(e.target.value)}
                placeholder="e.g., Sunset Point Cafe, Heritage Haveli, Move Fort to Morning"
                className={GLASS_INPUT_CLASS}
              />
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">Area / City</span>
              <input
                type="text"
                disabled={!actorPermissions.canSuggestChanges}
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="e.g., Munnar, Kerala"
                className={GLASS_INPUT_CLASS}
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">Est. Expense (₹)</span>
                <input
                  type="number"
                  min={0}
                  step={100}
                  disabled={!actorPermissions.canSuggestChanges}
                  value={estimatedExpenseInr}
                  onChange={(e) => setEstimatedExpenseInr(Math.max(0, Number(e.target.value) || 0))}
                  className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
                />
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">Preferred Day</span>
                <select
                  disabled={!actorPermissions.canSuggestChanges}
                  value={preferredDayNumber}
                  onChange={(e) => setPreferredDayNumber(Number(e.target.value))}
                  className={`${GLASS_INPUT_CLASS} font-mono-tabular [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
                >
                  {Array.from({length: Math.max(1, tripDaysCount)}, (_, idx) => idx + 1).map((d) => (
                    <option key={d} value={d}>
                      Day {d}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
            <label className="block space-y-1 flex-1">
              <span className="font-semibold text-[var(--text-secondary)]">Why do you recommend this?</span>
              <input
                type="text"
                disabled={!actorPermissions.canSuggestChanges}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Share timing benefits, food notes, or scenery highlights..."
                className={GLASS_INPUT_CLASS}
              />
            </label>

            <button
              type="submit"
              disabled={!actorPermissions.canSuggestChanges}
               className="aevyra-gold-btn min-h-[44px] px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] disabled:opacity-50"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Submit Suggestion</span>
            </button>
          </div>
        </form>

        {feedback && (
          <p
            role="status"
            className={`text-xs font-medium px-3.5 py-2 rounded-xl border ${
              feedback.ok
                ? 'border-[var(--glass-gold-border)] aevyra-glass-gold text-[var(--text-primary)]'
                : 'border-red-400/50 bg-red-500/10 text-red-600 dark:text-red-300'
            }`}
          >
            {feedback.message}
          </p>
        )}
      </GlassPanel>

      {/* Suggestions List */}
      <GlassPanel variant="surface" className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
            Group Suggestions ({filtered.length})
          </h3>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {(['all', 'pending', 'sent_to_poll', 'approved', 'rejected'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                 className={`min-h-[44px] px-3.5 py-1 rounded-full capitalize font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors ${
                  statusFilter === st
                     ? 'bg-[var(--surface-selected)] border border-[var(--glass-gold-border)] text-[var(--text-primary)] font-semibold'
                    : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)]'
                }`}
              >
                {st.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <GlassEmptyState
            icon={<Lightbulb className="w-5 h-5" aria-hidden="true" />}
            title="No Suggestions in This View"
            description="Add a destination, restaurant, hotel, or schedule idea above to start collaborating with your group."
            className="border-0 shadow-none"
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filtered.map((sug) => {
              const author = memberById(sug.suggestedByMemberId);
              const statusInfo = STATUS_META[sug.status];
              const catLabel =
                CATEGORY_OPTIONS.find((c) => c.id === sug.category)?.label ?? sug.category;

              return (
                <article
                  key={sug.id}
                  className="rounded-2xl aevyra-glass-inner p-4 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--accent-text)]">
                        {catLabel} · Day {sug.preferredDayNumber}
                      </span>
                      <GlassBadge variant={statusInfo.variant}>{statusInfo.label}</GlassBadge>
                    </div>

                    <div className="space-y-1">
                      <h4 className="font-display text-xl font-semibold text-[var(--text-primary)] leading-snug">
                        {sug.placeName}
                      </h4>
                      <p className="text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                          <span>{sug.locationLabel}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono-tabular">
                          <Wallet className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                          <span>Est. ₹{sug.estimatedExpenseInr.toLocaleString('en-IN')}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono-tabular">
                          <Calendar className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                          <span>Preferred Day {sug.preferredDayNumber}</span>
                        </span>
                      </p>
                    </div>

                    <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                      “{sug.reason}”
                    </p>

                    {author && (
                      <div className="flex items-center gap-2 pt-1 text-xs text-[var(--text-muted)]">
                        <MemberAvatar
                          initials={author.avatarInitials}
                          toneIndex={author.avatarToneIndex}
                          size="sm"
                        />
                        <span>
                          Suggested by <strong className="text-[var(--text-primary)]">{author.name}</strong>
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Review Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--glass-border-subtle)] text-xs">
                    {sug.status === 'pending' && actorPermissions.canEditItinerary && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setFeedback(
                              onReviewSuggestion(sug.id, 'approved', {alsoAddToItinerary: true}),
                            )
                          }
                           className="aevyra-gold-btn min-h-[44px] px-3.5 py-1.5 rounded-full font-semibold inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Accept &amp; Add</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const res = onReviewSuggestion(sug.id, 'sent_to_poll');
                            setFeedback(res);
                          }}
                           className="min-h-[44px] px-3.5 py-1.5 rounded-full aevyra-glass-inner border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors"
                        >
                          <Vote className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                          <span>Add to Vote</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFeedback(onReviewSuggestion(sug.id, 'rejected'))}
                           className="min-h-[44px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-red-400/50 text-red-600 dark:text-red-300 font-medium inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Reject</span>
                        </button>
                      </>
                    )}

                    {sug.status === 'sent_to_poll' && onJumpToPolls && (
                      <button
                        type="button"
                        onClick={onJumpToPolls}
                         className="min-h-[44px] px-3.5 py-1.5 rounded-full aevyra-glass-gold border border-[var(--glass-gold-border)] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      >
                        <Vote className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                        <span>Open Group Vote</span>
                      </button>
                    )}

                    {sug.status === 'pending' && !actorPermissions.canEditItinerary && (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Waiting for Owner or Editor review.
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </GlassPanel>
    </div>
  );
}
