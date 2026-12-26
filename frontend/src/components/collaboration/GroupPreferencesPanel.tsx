import {useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  EyeOff,
  Heart,
  Shield,
  SlidersHorizontal,
} from 'lucide-react';
import {GLASS_INPUT_CLASS, GlassPanel} from '../glass';
import {MemberAvatar} from './TripMembersSection';
import {analyzeGroupPreferences} from '../../services/supabase/collaborationContracts';
import type {
  MemberTravelPreferences,
  SurpriseTravelPace,
  TripCollaborator,
} from '../../types';
import type {CollaborationActionFeedback} from '../../store/collaborationStore';

const INTEREST_OPTIONS = [
  'Mountains & Passes',
  'Heritage & Architecture',
  'Lakes & Coastline',
  'Tea & Coffee Estates',
  'Local Culinary',
  'Slow Walks',
  'Photography',
];

const PACES: SurpriseTravelPace[] = ['Relaxed', 'Balanced', 'Fast-paced'];

interface GroupPreferencesPanelProps {
  members: TripCollaborator[];
  activeSimulatedMemberId: string;
  onUpdatePreferences: (
    memberId: string,
    patch: Partial<MemberTravelPreferences>,
  ) => CollaborationActionFeedback;
}

export function GroupPreferencesPanel({
  members,
  activeSimulatedMemberId,
  onUpdatePreferences,
}: GroupPreferencesPanelProps) {
  const [selectedMemberId, setSelectedMemberId] = useState(activeSimulatedMemberId);
  const [mustVisitInput, setMustVisitInput] = useState('');
  const [feedback, setFeedback] = useState<CollaborationActionFeedback | null>(null);

  const activeActor = members.find((m) => m.id === activeSimulatedMemberId) ?? members[0];
  const editingMember =
    members.find((m) => m.id === selectedMemberId) ?? activeActor ?? members[0];
  const canEditSelected =
    editingMember.id === activeSimulatedMemberId || activeActor?.role === 'owner';

  const analysis = useMemo(() => analyzeGroupPreferences(members), [members]);

  const toggleInterest = (interest: string) => {
    const cur = editingMember.preferences.interests;
    const next = cur.includes(interest)
      ? cur.filter((i) => i !== interest)
      : [...cur, interest];
    setFeedback(onUpdatePreferences(editingMember.id, {interests: next}));
  };

  const handleAddMustVisit = () => {
    const clean = mustVisitInput.trim();
    if (!clean) return;
    const next = Array.from(new Set([...editingMember.preferences.mustVisitAttractions, clean]));
    setFeedback(onUpdatePreferences(editingMember.id, {mustVisitAttractions: next}));
    setMustVisitInput('');
  };

  return (
    <div className="space-y-6">
      {/* Group Consensus & Conflict Summary (Respecting Member Privacy) */}
      <GlassPanel variant="surface" goldBorder className="p-5 sm:p-6 space-y-5 aevyra-card-glow">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--glass-border-subtle)] pb-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--accent-text)] flex items-center gap-1.5">
              <Heart className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Group Preference Alignment · Privacy-First Summary</span>
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              Shared Interests &amp; Preference Conflicts
            </h2>
          </div>
          <span className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Private member fields stay hidden unless opted in</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {/* Shared Interests */}
          <div className="rounded-2xl aevyra-glass-inner p-4 space-y-2.5">
            <h3 className="font-semibold text-sm text-[var(--text-primary)]">Shared Interests</h3>
            {analysis.sharedInterests.length === 0 ? (
              <p className="text-[var(--text-muted)]">
                Add member interests below to see common themes.
              </p>
            ) : (
              <ul className="space-y-1.5 text-[var(--text-secondary)]">
                {analysis.sharedInterests.map((item) => (
                  <li key={item.interest} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0"
                        aria-hidden="true"
                      />
                      <span>{item.interest}</span>
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                      {item.memberCount}/{members.length}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Shared Budget & Must-Visit */}
          <div className="rounded-2xl aevyra-glass-inner p-4 space-y-2.5">
            <h3 className="font-semibold text-sm text-[var(--text-primary)]">
              Shared Budget &amp; Must-Visits
            </h3>
            {analysis.sharedBudgetRangeInr ? (
              <p className="font-mono-tabular text-[var(--accent-text)] font-semibold">
                ₹{analysis.sharedBudgetRangeInr.min.toLocaleString('en-IN')} – ₹
                {analysis.sharedBudgetRangeInr.max.toLocaleString('en-IN')} / person
                {analysis.sharedBudgetRangeInr.hiddenCount > 0 && (
                  <span className="block text-[11px] font-normal text-[var(--text-muted)] font-sans mt-0.5">
                    ({analysis.sharedBudgetRangeInr.hiddenCount} member
                    {analysis.sharedBudgetRangeInr.hiddenCount === 1 ? ' keeps' : 's keep'} budget
                    private)
                  </span>
                )}
              </p>
            ) : (
              <p className="text-[var(--text-muted)] inline-flex items-center gap-1">
                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span>All member budgets are currently private.</span>
              </p>
            )}

            {analysis.sharedMustVisits.length > 0 && (
              <div className="pt-2 border-t border-[var(--glass-border-subtle)] space-y-1">
                <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                  Must-Visit Mentions
                </p>
                <p className="text-[var(--text-secondary)]">
                  {analysis.sharedMustVisits.join(' · ')}
                </p>
              </div>
            )}
          </div>

          {/* Detected Conflicts */}
          <div className="rounded-2xl aevyra-glass-inner p-4 space-y-2.5">
            <h3 className="font-semibold text-sm text-[var(--text-primary)]">
              Potential Preference Conflicts ({analysis.conflicts.length})
            </h3>
            {analysis.conflicts.length === 0 ? (
              <p className="text-emerald-700 dark:text-emerald-300 font-medium">
                No major preference conflicts detected across shared settings.
              </p>
            ) : (
              <ul className="space-y-2">
                {analysis.conflicts.map((c) => (
                  <li key={c.id} className="space-y-0.5">
                    <p className="font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{c.title}</span>
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      {c.detail}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </GlassPanel>

      {/* Per-Member Preference Editor */}
      <GlassPanel variant="surface" className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--glass-border-subtle)] pb-4">
          <div className="space-y-0.5">
            <h3 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <SlidersHorizontal className="w-5 h-5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Member Travel Preferences</span>
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Select a member to review shared preferences or edit your own profile.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {members.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMemberId(m.id)}
                         className={`min-h-[44px] px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors ${
                  editingMember.id === m.id
                    ? 'aevyra-gold-btn'
                    : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <MemberAvatar initials={m.avatarInitials} toneIndex={m.avatarToneIndex} size="sm" />
                <span>{m.name}</span>
              </button>
            ))}
          </div>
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

        <div className="space-y-5 text-xs">
          {/* Interests */}
          <div className="space-y-2">
            <span className="font-semibold text-[var(--text-secondary)] block">Interests</span>
            <div className="flex flex-wrap gap-1.5">
              {INTEREST_OPTIONS.map((interest) => {
                const active = editingMember.preferences.interests.includes(interest);
                return (
                  <button
                    key={interest}
                    type="button"
                    disabled={!canEditSelected}
                    aria-pressed={active}
                    onClick={() => toggleInterest(interest)}
                         className={`min-h-[44px] px-3.5 py-1.5 rounded-full font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] disabled:opacity-60 transition-colors ${
                      active
                         ? 'bg-[var(--surface-selected)] border border-[var(--glass-gold-border)] text-[var(--text-primary)] font-semibold'
                        : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {interest}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pace, Budget, Food, Accessibility */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <span className="font-semibold text-[var(--text-secondary)] block">
                Preferred Travel Pace
              </span>
              <div className="flex flex-wrap gap-1.5">
                {PACES.map((pace) => (
                  <button
                    key={pace}
                    type="button"
                    disabled={!canEditSelected}
                    aria-pressed={editingMember.preferences.travelPace === pace}
                    onClick={() =>
                      setFeedback(onUpdatePreferences(editingMember.id, {travelPace: pace}))
                    }
                         className={`min-h-[44px] px-3.5 py-1.5 rounded-full font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] disabled:opacity-60 transition-colors ${
                      editingMember.preferences.travelPace === pace
                        ? 'aevyra-gold-btn'
                        : 'aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {pace}
                  </button>
                ))}
              </div>
            </div>

            <label className="block space-y-1.5">
              <span className="font-semibold text-[var(--text-secondary)]">Food Preferences</span>
              <input
                type="text"
                disabled={!canEditSelected}
                value={editingMember.preferences.foodPreference}
                onChange={(e) =>
                  onUpdatePreferences(editingMember.id, {foodPreference: e.target.value})
                }
                placeholder="e.g., Vegetarian, Jain, Coastal Seafood"
                className={GLASS_INPUT_CLASS}
              />
            </label>

            {/* Budget with Privacy Guard */}
            <div className="space-y-2 rounded-2xl aevyra-glass-inner p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-secondary)]">
                  Budget Comfort (₹ / person)
                </span>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEditSelected}
                    checked={editingMember.preferences.shareBudgetWithGroup}
                    onChange={(e) =>
                      setFeedback(
                        onUpdatePreferences(editingMember.id, {
                          shareBudgetWithGroup: e.target.checked,
                        }),
                      )
                    }
                    className="accent-[var(--primary)]"
                  />
                  <span>Share with group</span>
                </label>
              </div>

              {canEditSelected || editingMember.preferences.shareBudgetWithGroup ? (
                <input
                  type="number"
                  min={2000}
                  step={1000}
                  disabled={!canEditSelected}
                  value={editingMember.preferences.budgetComfortInr}
                  onChange={(e) =>
                    onUpdatePreferences(editingMember.id, {
                      budgetComfortInr: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className={`${GLASS_INPUT_CLASS} font-mono-tabular`}
                />
              ) : (
                <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 py-2">
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Hidden by member privacy preference</span>
                </p>
              )}
            </div>

            {/* Accessibility with Privacy Guard */}
            <div className="space-y-2 rounded-2xl aevyra-glass-inner p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-secondary)]">
                  Accessibility Requirements
                </span>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEditSelected}
                    checked={editingMember.preferences.shareAccessibilityWithGroup}
                    onChange={(e) =>
                      setFeedback(
                        onUpdatePreferences(editingMember.id, {
                          shareAccessibilityWithGroup: e.target.checked,
                        }),
                      )
                    }
                    className="accent-[var(--primary)]"
                  />
                  <span>Share with group</span>
                </label>
              </div>

              {canEditSelected || editingMember.preferences.shareAccessibilityWithGroup ? (
                <input
                  type="text"
                  disabled={!canEditSelected}
                  value={editingMember.preferences.accessibilityNeeds}
                  onChange={(e) =>
                    onUpdatePreferences(editingMember.id, {accessibilityNeeds: e.target.value})
                  }
                  placeholder="e.g., Step-free routes, ground-floor stay, none"
                  className={GLASS_INPUT_CLASS}
                />
              ) : (
                <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 py-2">
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Hidden by member privacy preference</span>
                </p>
              )}
            </div>
          </div>

          {/* Must-Visit Attractions */}
          <div className="space-y-2">
            <span className="font-semibold text-[var(--text-secondary)] block">
              Must-Visit Attractions
            </span>
            <div className="flex flex-wrap gap-1.5">
              {editingMember.preferences.mustVisitAttractions.map((spot) => (
                <span
                  key={spot}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full aevyra-glass-inner text-[var(--text-primary)]"
                >
                  <span>{spot}</span>
                  {canEditSelected && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePreferences(editingMember.id, {
                          mustVisitAttractions:
                            editingMember.preferences.mustVisitAttractions.filter((s) => s !== spot),
                        })
                      }
                      aria-label={`Remove ${spot}`}
                      className="text-[var(--text-muted)] hover:text-red-500 cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
            {canEditSelected && (
              <div className="flex gap-2 max-w-md">
                <input
                  type="text"
                  value={mustVisitInput}
                  onChange={(e) => setMustVisitInput(e.target.value)}
                  placeholder="Add a must-visit spot..."
                  className={`${GLASS_INPUT_CLASS} flex-1`}
                />
                <button
                  type="button"
                  onClick={handleAddMustVisit}
                 className="min-h-[44px] px-4 py-1.5 rounded-full aevyra-glass-inner border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)] font-semibold text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors"
                >
                  Add
                </button>
              </div>
            )}
          </div>
        </div>
      </GlassPanel>
    </div>
  );
}
