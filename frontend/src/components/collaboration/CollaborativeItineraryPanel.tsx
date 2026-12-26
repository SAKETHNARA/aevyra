import React, {useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  Clock,
  ExternalLink,
  GitPullRequest,
  History,
  Info,
  MessageSquare,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {GLASS_INPUT_CLASS, GlassBadge, GlassPanel} from '../glass';
import {MemberAvatar} from './TripMembersSection';
import type {
  ActivityComment,
  MemberPermissionMatrix,
  PendingChangeKind,
  PendingItineraryChange,
  TripChangeHistoryItem,
  TripCollaborator,
  TripItinerary,
} from '../../types';
import type {CollaborationActionFeedback} from '../../store/collaborationStore';

interface CollaborativeItineraryPanelProps {
  trip: TripItinerary;
  members: TripCollaborator[];
  activeSimulatedMemberId: string;
  lastEditedByMemberId: string;
  lastEditedAtIso: string;
  actorPermissions: MemberPermissionMatrix;
  pendingChanges: PendingItineraryChange[];
  comments: ActivityComment[];
  history: TripChangeHistoryItem[];
  onProposeChange: (input: {
    kind: PendingChangeKind;
    title: string;
    summary: string;
    targetDayNumber: number;
    targetActivityId?: string;
    proposedArrivalTime?: string;
    proposedDurationMinutes?: number;
    estimatedExpenseInr?: number;
  }) => CollaborationActionFeedback;
  onResolveChange: (
    changeId: string,
    decision: 'approved' | 'rejected',
  ) => CollaborationActionFeedback;
  onAddComment: (activityId: string, body: string) => CollaborationActionFeedback;
  onDeleteComment: (commentId: string) => CollaborationActionFeedback;
}

export function CollaborativeItineraryPanel({
  trip,
  members,
  activeSimulatedMemberId,
  lastEditedByMemberId,
  lastEditedAtIso,
  actorPermissions,
  pendingChanges,
  comments,
  history,
  onProposeChange,
  onResolveChange,
  onAddComment,
  onDeleteComment,
}: CollaborativeItineraryPanelProps) {
  const [kind, setKind] = useState<PendingChangeKind>('update_time');
  const [targetDayNumber, setTargetDayNumber] = useState(1);
  const [targetActivityId, setTargetActivityId] = useState<string>(
    trip.days[0]?.activities[0]?.id ?? '',
  );
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [proposedArrivalTime, setProposedArrivalTime] = useState('09:00');
  const [selectedActivityForComment, setSelectedActivityForComment] = useState<string>(
    trip.days[0]?.activities[0]?.id ?? '',
  );
  const [commentBody, setCommentBody] = useState('');
  const [feedback, setFeedback] = useState<CollaborationActionFeedback | null>(null);

  const memberById = (id: string) => members.find((m) => m.id === id);
  const lastEditor = memberById(lastEditedByMemberId);
  const activeActor = memberById(activeSimulatedMemberId);

  const allActivities = useMemo(
    () =>
      trip.days.flatMap((d) =>
        d.activities.map((a) => ({
          dayNumber: d.dayNumber,
          activity: a,
        })),
      ),
    [trip.days],
  );

  const dayActivities = useMemo(
    () => trip.days.find((d) => d.dayNumber === targetDayNumber)?.activities ?? [],
    [trip.days, targetDayNumber],
  );

  const handleProposeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onProposeChange({
      kind,
      title,
      summary,
      targetDayNumber,
      targetActivityId: kind === 'add_activity' ? undefined : targetActivityId || undefined,
      proposedArrivalTime:
        kind === 'update_time' || kind === 'add_activity' ? proposedArrivalTime : undefined,
      proposedDurationMinutes: 90,
    });
    setFeedback(res);
    if (res.ok) {
      setTitle('');
      setSummary('');
    }
  };

  const handleCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedActivityForComment) return;
    const res = onAddComment(selectedActivityForComment, commentBody);
    setFeedback(res);
    if (res.ok) setCommentBody('');
  };

  const openProposals = pendingChanges.filter(
    (c) => c.status === 'pending' || c.status === 'conflict',
  );
  const resolvedProposals = pendingChanges.filter(
    (c) => c.status === 'approved' || c.status === 'rejected',
  );

  return (
    <div className="space-y-6">
      {/* Last Edited Attribution + Honest Sync Status Banner */}
      <GlassPanel variant="surface" goldBorder className="p-5 sm:p-6 space-y-4 aevyra-card-glow">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--accent-text)] flex items-center gap-1.5">
              <GitPullRequest className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Collaborative Itinerary Queue · Revision #{trip.revision}</span>
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              Pending Changes, Comments &amp; Activity Feed
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Last edited locally by{' '}
              <strong className="text-[var(--text-primary)]">{lastEditor?.name ?? 'Trip Owner'}</strong>{' '}
              ·{' '}
              <span className="font-mono-tabular">
                {new Date(lastEditedAtIso).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </p>
          </div>

          <Link
            to={`/plan?trip=${encodeURIComponent(trip.id)}`}
            className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap self-start lg:self-auto transition-colors"
          >
            <span>Open Itinerary Builder</span>
            <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
          </Link>
        </div>

        <div className="rounded-2xl aevyra-glass-inner p-3.5 flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
          <Info className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            <strong className="text-[var(--text-primary)]">No Live Multi-User Sync Active:</strong>{' '}
            Live presence, real-time cursors, and multi-device conflict sync require a Phase 2
            Supabase Realtime backend. Proposals, conflict flags, comments, and history below run
            deterministically in your browser using stable trip, day, and activity IDs.
          </p>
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
      </GlassPanel>

      {/* Main 2-Column Collaborative Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 7 cols: Pending Changes & Proposal Form */}
        <div className="lg:col-span-7 space-y-6">
          <GlassPanel variant="surface" className="p-5 sm:p-6 space-y-4">
            <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              Propose an Itinerary Change
            </h3>
            <form onSubmit={handleProposeSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="block space-y-1">
                  <span className="font-semibold text-[var(--text-secondary)]">Change Type</span>
                  <select
                    value={kind}
                    disabled={!actorPermissions.canSuggestChanges}
                    onChange={(e) => setKind(e.target.value as PendingChangeKind)}
                    className={`${GLASS_INPUT_CLASS} [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
                  >
                    <option value="update_time">Update Activity Time</option>
                    <option value="add_activity">Add Activity</option>
                    <option value="move_day">Move to Another Day</option>
                    <option value="remove_activity">Propose Removal</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-semibold text-[var(--text-secondary)]">Target Day</span>
                  <select
                    value={targetDayNumber}
                    disabled={!actorPermissions.canSuggestChanges}
                    onChange={(e) => {
                      const nextDay = Number(e.target.value);
                      setTargetDayNumber(nextDay);
                      const firstInDay = trip.days.find((d) => d.dayNumber === nextDay)?.activities[0];
                      setTargetActivityId(firstInDay?.id ?? '');
                    }}
                    className={`${GLASS_INPUT_CLASS} font-mono-tabular [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
                  >
                    {trip.days.map((d) => (
                      <option key={d.dayNumber} value={d.dayNumber}>
                        Day {d.dayNumber} · {d.destinationName}
                      </option>
                    ))}
                  </select>
                </label>

                {kind !== 'add_activity' ? (
                  <label className="block space-y-1">
                    <span className="font-semibold text-[var(--text-secondary)]">Target Activity</span>
                    <select
                      value={targetActivityId}
                      disabled={!actorPermissions.canSuggestChanges || dayActivities.length === 0}
                      onChange={(e) => setTargetActivityId(e.target.value)}
                      className={`${GLASS_INPUT_CLASS} [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
                    >
                      {dayActivities.length === 0 ? (
                        <option value="">No stops in Day {targetDayNumber}</option>
                      ) : (
                        dayActivities.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.arrivalTime} · {a.title}
                          </option>
                        ))
                      )}
                    </select>
                  </label>
                ) : (
                  <label className="block space-y-1">
                    <span className="font-semibold text-[var(--text-secondary)]">Proposed Time</span>
                    <input
                      type="time"
                      disabled={!actorPermissions.canSuggestChanges}
                      value={proposedArrivalTime}
                      onChange={(e) => setProposedArrivalTime(e.target.value)}
                      className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
                    />
                  </label>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <label className="block space-y-1 sm:col-span-8">
                  <span className="font-semibold text-[var(--text-secondary)]">Proposal Title</span>
                  <input
                    type="text"
                    required
                    disabled={!actorPermissions.canSuggestChanges}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Shift morning temple visit to 07:30 for cooler weather"
                    className={GLASS_INPUT_CLASS}
                  />
                </label>

                {kind === 'update_time' && (
                  <label className="block space-y-1 sm:col-span-4">
                    <span className="font-semibold text-[var(--text-secondary)]">New Arrival</span>
                    <input
                      type="time"
                      disabled={!actorPermissions.canSuggestChanges}
                      value={proposedArrivalTime}
                      onChange={(e) => setProposedArrivalTime(e.target.value)}
                      className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
                    />
                  </label>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
                <label className="block space-y-1 flex-1">
                  <span className="font-semibold text-[var(--text-secondary)]">Reason / Context</span>
                  <input
                    type="text"
                    disabled={!actorPermissions.canSuggestChanges}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="Explain how this improves pacing or avoids crowds..."
                    className={GLASS_INPUT_CLASS}
                  />
                </label>
                <button
                  type="submit"
                  disabled={!actorPermissions.canSuggestChanges}
                  className="aevyra-gold-btn min-h-[44px] px-4 py-2 rounded-full font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Propose Change</span>
                </button>
              </div>
            </form>
          </GlassPanel>

          {/* Pending & Conflicting Proposals Queue */}
          <GlassPanel variant="surface" className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                Pending Itinerary Changes ({openProposals.length})
              </h3>
              <span className="text-xs text-[var(--text-muted)] font-mono-tabular">
                {resolvedProposals.length} resolved
              </span>
            </div>

            {openProposals.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                No pending itinerary changes right now.
              </p>
            ) : (
              <div className="space-y-3">
                {openProposals.map((chg) => {
                  const proposer = memberById(chg.proposedByMemberId);
                  const isConflict = chg.status === 'conflict';
                  return (
                    <article
                      key={chg.id}
                      className={`rounded-2xl p-4 space-y-2.5 border text-xs ${
                        isConflict
                          ? 'border-amber-400/60 bg-amber-500/10'
                          : 'aevyra-glass-inner'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--accent-text)]">
                          Day {chg.targetDayNumber} · {chg.kind.replace('_', ' ')}
                        </span>
                        {isConflict ? (
                          <GlassBadge
                            variant="warning"
                            icon={<AlertTriangle className="w-3 h-3" />}
                          >
                            Conflict Requires Resolution
                          </GlassBadge>
                        ) : (
                          <GlassBadge variant="neutral">Awaiting review</GlassBadge>
                        )}
                      </div>

                      <h4 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                        {chg.title}
                      </h4>
                      <p className="text-[var(--text-secondary)] leading-relaxed">{chg.summary}</p>

                      {chg.conflictDetail && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                          Conflict note: {chg.conflictDetail}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--glass-border-subtle)]">
                        <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                          {proposer && (
                            <>
                              <MemberAvatar
                                initials={proposer.avatarInitials}
                                toneIndex={proposer.avatarToneIndex}
                                size="sm"
                              />
                              <span>Proposed by {proposer.name}</span>
                            </>
                          )}
                        </div>

                        {actorPermissions.canEditItinerary ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setFeedback(onResolveChange(chg.id, 'approved'))}
                         className="aevyra-gold-btn min-h-[44px] px-3.5 py-1 rounded-full font-semibold inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{isConflict ? 'Resolve & Apply' : 'Approve & Apply'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setFeedback(onResolveChange(chg.id, 'rejected'))}
                         className="min-h-[44px] px-3 py-1 rounded-full aevyra-glass-inner hover:border-red-400/50 text-red-600 dark:text-red-300 font-medium inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Reject</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[var(--text-muted)]">
                            Owner/Editor required to apply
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

        {/* Right 5 cols: Activity Comments + Trip Activity Feed / Change History */}
        <div className="lg:col-span-5 space-y-6">
          {/* Activity Comments */}
          <GlassPanel variant="surface" className="p-5 sm:p-6 space-y-4">
            <h3 className="font-display text-xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Activity Comments ({comments.length})</span>
            </h3>

            <form onSubmit={handleCommentSubmit} className="space-y-2.5 text-xs">
              <select
                value={selectedActivityForComment}
                onChange={(e) => setSelectedActivityForComment(e.target.value)}
                aria-label="Choose itinerary stop to comment on"
                className={`${GLASS_INPUT_CLASS} [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
              >
                {allActivities.length === 0 ? (
                  <option value="">No itinerary activities yet</option>
                ) : (
                  allActivities.map(({dayNumber, activity}) => (
                    <option key={activity.id} value={activity.id}>
                      Day {dayNumber} · {activity.title}
                    </option>
                  ))
                )}
              </select>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={commentBody}
                  disabled={allActivities.length === 0}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder={`Comment as ${activeActor?.name ?? 'member'}...`}
                  className={`${GLASS_INPUT_CLASS} flex-1`}
                />
                <button
                  type="submit"
                  disabled={allActivities.length === 0}
                  aria-label="Post activity comment"
                  className="aevyra-gold-btn min-w-[44px] min-h-[44px] px-3.5 rounded-full inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </form>

            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {comments.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] text-center py-4">
                  No activity comments yet.
                </p>
              ) : (
                comments.map((cmt) => {
                  const author = memberById(cmt.authorMemberId);
                  const matched = allActivities.find((x) => x.activity.id === cmt.activityId);
                  const canDelete =
                    cmt.authorMemberId === activeSimulatedMemberId ||
                    activeActor?.role === 'owner';

                  return (
                    <div
                      key={cmt.id}
                      className="rounded-xl aevyra-glass-inner p-3 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {author && (
                            <MemberAvatar
                              initials={author.avatarInitials}
                              toneIndex={author.avatarToneIndex}
                              size="sm"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--text-primary)] truncate">
                              {author?.name ?? 'Member'}
                            </p>
                            <p className="text-[10px] text-[var(--accent-text)] truncate">
                              {matched
                                ? `Day ${matched.dayNumber} · ${matched.activity.title}`
                                : 'Itinerary stop'}
                            </p>
                          </div>
                        </div>

                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setFeedback(onDeleteComment(cmt.id))}
                            aria-label="Delete comment"
                            className="min-w-[34px] min-h-[34px] rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 dark:hover:text-red-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-[var(--text-secondary)] leading-relaxed">{cmt.body}</p>
                    </div>
                  );
                })
              )}
            </div>
          </GlassPanel>

          {/* Change History & Trip Activity Feed */}
          <GlassPanel variant="surface" className="p-5 sm:p-6 space-y-3.5">
            <h3 className="font-display text-xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <History className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Trip Activity Feed &amp; Change History</span>
            </h3>

            <ol className="space-y-2.5 max-h-72 overflow-y-auto pr-1 text-xs">
              {history.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl aevyra-glass-inner p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                    <span className="font-semibold text-[var(--text-primary)]">{item.actorName}</span>
                    <span className="font-mono-tabular inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      {new Date(item.createdAtIso).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-[var(--text-secondary)]">{item.summary}</p>
                </li>
              ))}
            </ol>
          </GlassPanel>
        </div>
      </div>
    </div>
  );
}
