import React, {useState} from 'react';
import {motion} from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Plus,
  Scale,
  Unlock,
  Users,
  Vote,
} from 'lucide-react';
import {GLASS_INPUT_CLASS, GlassBadge, GlassEmptyState, GlassPanel} from '../glass';
import {DestinationMedia} from '../ui/DestinationMedia';
import {StackedMemberAvatars} from './TripMembersSection';
import {SAMPLE_DESTINATIONS} from '../../data/destinations';
import {evaluatePollResults} from '../../services/supabase/collaborationContracts';
import {useTheme} from '../../store/themeStore';
import type {
  MemberPermissionMatrix,
  PollTopic,
  TripCollaborator,
  TripPoll,
} from '../../types';
import type {CollaborationActionFeedback} from '../../store/collaborationStore';

const POLL_TEMPLATES: Array<{topic: PollTopic; label: string; question: string}> = [
  {topic: 'destination', label: 'Destination', question: 'Which destination should we visit?'},
  {topic: 'hotel', label: 'Hotel / Stay', question: 'Which hotel should we choose?'},
  {topic: 'dining', label: 'Dining', question: 'Where should we eat?'},
  {topic: 'attraction', label: 'Attraction', question: 'Which attraction should we add?'},
  {topic: 'transport', label: 'Transport', question: 'Which transport option should we use?'},
  {topic: 'dates', label: 'Travel Dates', question: 'Which travel date works best?'},
];

function matchDestinationPhoto(label: string, subtitle?: string) {
  const hay = `${label} ${subtitle ?? ''}`.toLowerCase();
  return SAMPLE_DESTINATIONS.find(
    (d) => hay.includes(d.name.toLowerCase()) || hay.includes(d.state.toLowerCase()),
  );
}

interface GroupVotingPanelProps {
  polls: TripPoll[];
  members: TripCollaborator[];
  activeSimulatedMemberId: string;
  actorPermissions: MemberPermissionMatrix;
  onCreatePoll: (input: {
    topic: PollTopic;
    question: string;
    mode: 'single' | 'multiple';
    deadlineIso?: string;
    options: Array<{label: string; subtitle?: string; estimatedExpenseInr?: number}>;
  }) => CollaborationActionFeedback;
  onCastVote: (pollId: string, optionId: string) => CollaborationActionFeedback;
  onTogglePollStatus: (pollId: string) => CollaborationActionFeedback;
  onResolveTie: (
    pollId: string,
    winningOptionId: string,
    note?: string,
  ) => CollaborationActionFeedback;
}

export function GroupVotingPanel({
  polls,
  members,
  activeSimulatedMemberId,
  actorPermissions,
  onCreatePoll,
  onCastVote,
  onTogglePollStatus,
  onResolveTie,
}: GroupVotingPanelProps) {
  const {prefs} = useTheme();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [topic, setTopic] = useState<PollTopic>('destination');
  const [question, setQuestion] = useState(POLL_TEMPLATES[0].question);
  const [mode, setMode] = useState<'single' | 'multiple'>('single');
  const [deadlineLocal, setDeadlineLocal] = useState('');
  const [optionInputs, setOptionInputs] = useState<string[]>(['', '', '']);
  const [feedback, setFeedback] = useState<CollaborationActionFeedback | null>(null);

  const activeActor = members.find((m) => m.id === activeSimulatedMemberId) ?? members[0];
  const activeMemberCount = members.filter((m) => m.invitationStatus !== 'cancelled').length;

  const handleSelectTemplate = (tpl: (typeof POLL_TEMPLATES)[number]) => {
    setTopic(tpl.topic);
    setQuestion(tpl.question);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let deadlineIso: string | undefined;
    if (deadlineLocal) {
      const parsed = new Date(deadlineLocal);
      if (Number.isNaN(parsed.getTime())) {
        setFeedback({ok: false, message: 'Enter a valid poll deadline date and time.'});
        return;
      }
      deadlineIso = parsed.toISOString();
    }
    const res = onCreatePoll({
      topic,
      question,
      mode,
      deadlineIso,
      options: optionInputs
        .map((label) => label.trim())
        .filter(Boolean)
        .map((label) => ({label})),
    });
    setFeedback(res);
    if (res.ok) {
      setOptionInputs(['', '', '']);
      setDeadlineLocal('');
      setShowCreateForm(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Create Poll Drawer */}
      <GlassPanel variant="surface" goldBorder className="p-5 sm:p-6 space-y-4 aevyra-card-glow">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-[var(--accent-text)] flex items-center gap-1.5">
              <Vote className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Group Decision Polls · Voting as{' '}
                <strong className="text-[var(--text-primary)]">{activeActor?.name}</strong>
              </span>
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              Group Voting ({polls.length})
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            disabled={!actorPermissions.canEditItinerary && !actorPermissions.canSuggestChanges}
               className="aevyra-gold-btn min-h-[44px] px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] disabled:opacity-50"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{showCreateForm ? 'Hide Poll Creator' : 'New Group Poll'}</span>
          </button>
        </div>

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

        {showCreateForm && (
          <form
            onSubmit={handleCreateSubmit}
            className="rounded-2xl aevyra-glass-inner border-[var(--glass-gold-border)] p-4 sm:p-5 space-y-4 text-xs"
          >
            <div className="space-y-1.5">
              <span className="font-semibold text-[var(--text-secondary)] block">
                Quick Poll Templates
              </span>
              <div className="flex flex-wrap gap-1.5">
                {POLL_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.topic}
                    type="button"
                    onClick={() => handleSelectTemplate(tpl)}
                     className={`min-h-[44px] px-3.5 py-1 rounded-full font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors ${
                      topic === tpl.topic
                        ? 'aevyra-gold-btn'
                        : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <label className="block space-y-1 md:col-span-6">
                <span className="font-semibold text-[var(--text-secondary)]">Poll Question</span>
                <input
                  type="text"
                  required
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  className={GLASS_INPUT_CLASS}
                />
              </label>

              <label className="block space-y-1 md:col-span-3">
                <span className="font-semibold text-[var(--text-secondary)]">Voting Mode</span>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as 'single' | 'multiple')}
                  className={`${GLASS_INPUT_CLASS} [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
                >
                  <option value="single">Single-choice</option>
                  <option value="multiple">Multiple-choice</option>
                </select>
              </label>

              <label className="block space-y-1 md:col-span-3">
                <span className="font-semibold text-[var(--text-secondary)]">
                  Optional Deadline
                </span>
                <input
                  type="datetime-local"
                  value={deadlineLocal}
                  onChange={(e) => setDeadlineLocal(e.target.value)}
                  className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--text-secondary)]">
                  Options (minimum 2)
                </span>
                <button
                  type="button"
                  onClick={() => setOptionInputs((prev) => [...prev, ''])}
                  className="text-[var(--accent-text)] font-semibold hover:underline cursor-pointer"
                >
                  + Add Option
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {optionInputs.map((val, idx) => (
                  <input
                    key={idx}
                    type="text"
                    value={val}
                    onChange={(e) =>
                      setOptionInputs((prev) =>
                        prev.map((item, i) => (i === idx ? e.target.value : item)),
                      )
                    }
                    placeholder={`Option ${idx + 1}`}
                    aria-label={`Poll option ${idx + 1}`}
                    className={GLASS_INPUT_CLASS}
                  />
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                 className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                 className="aevyra-gold-btn min-h-[44px] px-5 py-2 rounded-full font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                Create Poll
              </button>
            </div>
          </form>
        )}
      </GlassPanel>

      {/* Poll Cards */}
      {polls.length === 0 ? (
        <GlassEmptyState
          icon={<Vote className="w-6 h-6" aria-hidden="true" />}
          title="No Group Polls Yet"
          description="Create a poll above to decide on destinations, hotels, dining, transport, attractions, or travel dates together."
          action={
            (actorPermissions.canEditItinerary || actorPermissions.canSuggestChanges) && (
              <button
                type="button"
                onClick={() => setShowCreateForm(true)}
                 className="aevyra-gold-btn min-h-[44px] px-5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Create First Poll</span>
              </button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {polls.map((poll) => {
            const evalRes = evaluatePollResults(poll, activeMemberCount);
            const isClosed = evalRes.effectiveStatus === 'closed';
            const creator = members.find((m) => m.id === poll.createdByMemberId);
            const tiedOptions = evalRes.isTied
              ? poll.options.filter((o) => evalRes.leadingOptionIds.includes(o.id))
              : [];

            return (
              <GlassPanel
                key={poll.id}
                variant="surface"
                goldBorder={!isClosed}
                className="p-5 sm:p-6 space-y-4 flex flex-col justify-between aevyra-card-glow"
              >
                <div className="space-y-4">
                  {/* Poll Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <GlassBadge variant={isClosed ? 'neutral' : 'success'}>
                          {isClosed ? 'Closed' : 'Open Poll'}
                        </GlassBadge>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                          {poll.mode === 'single' ? 'Single Choice' : 'Multiple Choice'}
                        </span>
                        {poll.deadlineIso && (
                          <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] text-[var(--text-muted)]">
                            <Clock className="w-3 h-3" aria-hidden="true" />
                            {new Date(poll.deadlineIso).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                            })}
                          </span>
                        )}
                      </div>
                      <h3 className="font-display text-xl font-semibold text-[var(--text-primary)] leading-snug">
                        {poll.question}
                      </h3>
                      {creator && (
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Created by {creator.name}
                        </p>
                      )}
                    </div>

                    {actorPermissions.canEditItinerary && (
                      <button
                        type="button"
                        onClick={() => setFeedback(onTogglePollStatus(poll.id))}
                         className="min-h-[44px] px-3 py-1 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors"
                      >
                        {poll.status === 'open' ? (
                          <>
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            <span>Close</span>
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3 h-3" aria-hidden="true" />
                            <span>Reopen</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Animated Voting Bars (Photographic Enrichment when Destination Matched) */}
                  <div className="space-y-2.5">
                    {evalRes.options.map(({option, voteCount, percentage, isLeading, isTieWinner}) => {
                      const hasVoted = option.voterMemberIds.includes(activeSimulatedMemberId);
                      const voters = members.filter((m) => option.voterMemberIds.includes(m.id));
                      const matchedDest = matchDestinationPhoto(option.label, option.subtitle);

                      return (
                        <button
                          key={option.id}
                          type="button"
                          disabled={isClosed || !actorPermissions.canVoteInPolls}
                          onClick={() => setFeedback(onCastVote(poll.id, option.id))}
                          aria-pressed={hasVoted}
                          className={`relative w-full text-left rounded-2xl overflow-hidden border p-3.5 transition-all cursor-pointer disabled:cursor-not-allowed ${
                            hasVoted
                               ? 'border-[var(--accent-primary)] bg-[var(--surface-selected)] shadow-[0_0_0_1px_var(--glass-gold-border)]'
                              : 'aevyra-glass-inner hover:border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)]'
                          }`}
                        >
                          {/* Animated Fill Bar */}
                          <motion.div
                            initial={false}
                            animate={{width: `${percentage}%`}}
                            transition={
                              prefs.reducedMotion
                                ? {duration: 0}
                                : {duration: 0.45, ease: [0.16, 1, 0.3, 1]}
                            }
                             className="absolute inset-y-0 left-0 bg-[var(--accent-primary)]/16 pointer-events-none"
                            aria-hidden="true"
                          />

                          <div className="relative z-10 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              {matchedDest && (
                                <div className="w-12 h-12 rounded-xl overflow-hidden border border-[var(--glass-border-subtle)] shrink-0">
                                  <DestinationMedia
                                    imageUrl={matchedDest.imageUrl}
                                    illustrationVariant={matchedDest.illustrationVariant}
                                    alt={option.label}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              )}
                              <div className="space-y-0.5 min-w-0">
                                <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                                  {hasVoted && (
                                    <CheckCircle2
                                      className="w-4 h-4 text-[var(--accent-text)] shrink-0"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span className="truncate">{option.label}</span>
                                </p>
                                {option.subtitle && (
                                  <p className="text-[11px] text-[var(--text-muted)] line-clamp-1">
                                    {option.subtitle}
                                  </p>
                                )}
                                {typeof option.estimatedExpenseInr === 'number' &&
                                  option.estimatedExpenseInr > 0 && (
                                    <p className="text-[11px] font-mono-tabular text-[var(--accent-text)]">
                                      Est. ₹{option.estimatedExpenseInr.toLocaleString('en-IN')}
                                    </p>
                                  )}
                              </div>
                            </div>

                            <div className="text-right shrink-0 space-y-0.5">
                              <p className="text-xs sm:text-sm font-bold font-mono-tabular text-[var(--text-primary)]">
                                {percentage}%
                              </p>
                              <p className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                                {voteCount} {voteCount === 1 ? 'vote' : 'votes'}
                              </p>
                            </div>
                          </div>

                          {(voters.length > 0 || isTieWinner || (isLeading && isClosed)) && (
                            <div className="relative z-10 mt-2.5 flex items-center justify-between gap-2">
                              <StackedMemberAvatars members={voters} size="sm" maxVisible={4} />
                              {(isTieWinner || (isLeading && isClosed && !evalRes.isTied)) && (
                                <GlassBadge variant="accent">
                                  {isTieWinner ? 'Selected (Tiebreaker)' : 'Winning Choice'}
                                </GlassBadge>
                              )}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Tie Handling Banner */}
                  {evalRes.isTied && (
                    <div className="rounded-2xl border border-amber-400/45 bg-amber-500/10 p-3.5 space-y-2.5 text-xs">
                      <p className="font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                        <Scale className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          Current Tie ({evalRes.maxVotes} votes each between{' '}
                          {tiedOptions.map((o) => `"${o.label}"`).join(' & ')})
                        </span>
                      </p>
                      {actorPermissions.canEditItinerary ? (
                        <div className="flex flex-wrap gap-1.5">
                          {tiedOptions.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setFeedback(onResolveTie(poll.id, opt.id))}
                               className="min-h-[44px] px-3 py-1 rounded-full aevyra-glass-inner border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)] text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors"
                            >
                              Pick “{opt.label}”
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          Waiting for remaining members to vote or the Trip Owner to break the tie.
                        </p>
                      )}
                    </div>
                  )}

                  {poll.tieResolutionNote && (
                    <p className="text-xs text-[var(--accent-text)] font-medium">
                      ✓ {poll.tieResolutionNote}
                    </p>
                  )}
                </div>

                {/* Footer: Participation & Permission Status */}
                <div className="pt-3 border-t border-[var(--glass-border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5 font-mono-tabular">
                    <Users className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>
                      {evalRes.uniqueVoterIds.length}/{activeMemberCount} members voted (
                      {evalRes.participationPercent}%)
                    </span>
                  </span>
                  {!actorPermissions.canVoteInPolls ? (
                    <span className="text-amber-600 dark:text-amber-300 inline-flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                      <span>Viewer voting disabled</span>
                    </span>
                  ) : (
                    <span>Duplicate votes prevented per member</span>
                  )}
                </div>
              </GlassPanel>
            );
          })}
        </div>
      )}
    </div>
  );
}
