import React, {useEffect, useRef, useState} from 'react';
import {
  Camera,
  Check,
  Copy,
  Database,
  Eye,
  EyeOff,
  Globe,
  Image as ImageIcon,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import {GLASS_INPUT_CLASS, GlassBadge, GlassPanel} from '../glass';
import {DestinationMedia} from '../ui/DestinationMedia';
import {COLLABORATION_BACKEND_REQUIREMENTS} from '../../services/supabase/collaborationContracts';
import type {
  MemberPermissionMatrix,
  MemoryItem,
  SharedMemoryPermissionConfig,
  SharedTripPrivacySettings,
  TripCollaborator,
  TripItinerary,
} from '../../types';
import type {CollaborationActionFeedback} from '../../store/collaborationStore';

interface TripPrivacyAndMemoriesPanelProps {
  trip: TripItinerary;
  members: TripCollaborator[];
  activeSimulatedMemberId: string;
  actorPermissions: MemberPermissionMatrix;
  privacy: SharedTripPrivacySettings;
  memoryPermissions: SharedMemoryPermissionConfig;
  tripMemories: MemoryItem[];
  canDeleteMemory: (memoryId: string) => boolean;
  onUpdatePrivacy: (patch: Partial<SharedTripPrivacySettings>) => CollaborationActionFeedback;
  onRevokeLink: () => CollaborationActionFeedback;
  onRegenerateLink: () => CollaborationActionFeedback;
  onUpdateMemoryPermissions: (
    patch: Partial<SharedMemoryPermissionConfig>,
  ) => CollaborationActionFeedback;
  onToggleMemoryPublic: (memoryId: string) => CollaborationActionFeedback;
  onAddSimulatedMemory: (input: {location: string; caption: string; mediaType: 'photo' | 'video'}) => void;
  onDeleteMemory: (memoryId: string) => void;
}

export function TripPrivacyAndMemoriesPanel({
  trip,
  members,
  activeSimulatedMemberId,
  actorPermissions,
  privacy,
  memoryPermissions,
  tripMemories,
  canDeleteMemory,
  onUpdatePrivacy,
  onRevokeLink,
  onRegenerateLink,
  onUpdateMemoryPermissions,
  onToggleMemoryPublic,
  onAddSimulatedMemory,
  onDeleteMemory,
}: TripPrivacyAndMemoriesPanelProps) {
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<CollaborationActionFeedback | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);
  const [memLocation, setMemLocation] = useState(trip.destinations[0] || trip.title);
  const [memCaption, setMemCaption] = useState('');
  const [memType, setMemType] = useState<'photo' | 'video'>('photo');

  const activeActor = members.find((m) => m.id === activeSimulatedMemberId) ?? members[0];
  const publicApprovedMemories = tripMemories.filter((m) =>
    memoryPermissions.publicMemoryIds.includes(m.id),
  );

  const sharePreviewUrl = `${
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://aevyra.local'
  }/trips/${encodeURIComponent(trip.id)}/collaborate?public_preview=v${privacy.shareTokenVersion}`;

  const handleCopyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(sharePreviewUrl);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      setFeedback({ok: false, message: 'Unable to access clipboard automatically.'});
    }
  };

  const handleContributeMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!actorPermissions.canContributeExpensesMemories) {
      setFeedback({
        ok: false,
        message: 'Current simulated role is not permitted to upload memories to this trip.',
      });
      return;
    }
    if (!memCaption.trim()) return;
    onAddSimulatedMemory({
      location: memLocation.trim() || trip.title,
      caption: memCaption.trim(),
      mediaType: memType,
    });
    setMemCaption('');
    setFeedback({
      ok: true,
      message: `Added local ${memType} memory as ${activeActor?.name ?? 'member'} (stored in browser).`,
    });
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <p
          role="status"
          className={`text-xs font-medium px-4 py-2.5 rounded-2xl border ${
            feedback.ok
              ? 'border-[var(--glass-gold-border)] aevyra-glass-gold text-[var(--text-primary)]'
              : 'border-red-400/50 bg-red-500/10 text-red-600 dark:text-red-300'
          }`}
        >
          {feedback.message}
        </p>
      )}

      {/* 1. Shared Trip Privacy & Public Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <GlassPanel
          variant="surface"
          goldBorder
          className="lg:col-span-7 p-5 sm:p-6 space-y-5 aevyra-card-glow"
        >
          <div className="space-y-1 border-b border-[var(--glass-border-subtle)] pb-4">
            <p className="text-xs font-medium text-[var(--accent-text)] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Shared Trip Privacy &amp; Governance</span>
            </p>
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              Access, Revocable Sharing &amp; Member Permissions
            </h2>
          </div>

          <div className="space-y-4 text-xs">
            {/* Visibility Controls */}
            <div className="space-y-2">
              <span className="font-semibold text-[var(--text-secondary)] block">
                Trip Visibility
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    {id: 'private', label: 'Private Trip', desc: 'Owner only'},
                    {id: 'invite_only', label: 'Invite-Only', desc: 'Invited members'},
                    {id: 'public_preview', label: 'Public Preview', desc: 'Safe read-only card'},
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!actorPermissions.canManageSharing}
                    aria-pressed={privacy.visibility === opt.id}
                    onClick={() => setFeedback(onUpdatePrivacy({visibility: opt.id}))}
                    className={`rounded-2xl p-3 text-left border transition-colors cursor-pointer disabled:opacity-55 ${
                      privacy.visibility === opt.id
                           ? 'bg-[var(--surface-selected)] border-[var(--accent-primary)]'
                        : 'aevyra-glass-inner hover:bg-[var(--glass-hover)]'
                    }`}
                  >
                    <p className="font-semibold text-[var(--text-primary)]">{opt.label}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Invite-Only Editing Policy */}
            <label className="block space-y-1.5">
              <span className="font-semibold text-[var(--text-secondary)]">
                Itinerary Editing Policy
              </span>
              <select
                disabled={!actorPermissions.canManageSharing}
                value={privacy.editPolicy}
                onChange={(e) =>
                  setFeedback(
                    onUpdatePrivacy({
                      editPolicy: e.target.value as SharedTripPrivacySettings['editPolicy'],
                    }),
                  )
                }
                className={`${GLASS_INPUT_CLASS} [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
              >
                <option value="owner_only">Owner Only (Strict Lock)</option>
                <option value="editors_only">Owner &amp; Approved Editors</option>
                <option value="invite_only_editors">Invite-Only Collaborative Editors</option>
              </select>
            </label>

            {/* Granular Viewer Permissions */}
            <div className="rounded-2xl aevyra-glass-inner p-4 space-y-2.5">
              <p className="font-semibold text-[var(--text-primary)]">Viewer Role Permissions</p>
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-[var(--text-secondary)]">
                  Allow Viewers to participate in group polls
                </span>
                <input
                  type="checkbox"
                  disabled={!actorPermissions.canManagePermissions}
                  checked={privacy.viewerCanVote}
                  onChange={(e) =>
                    setFeedback(onUpdatePrivacy({viewerCanVote: e.target.checked}))
                  }
                  className="w-4 h-4 accent-[var(--primary)]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-[var(--text-secondary)]">
                  Allow Viewers to submit place &amp; schedule suggestions
                </span>
                <input
                  type="checkbox"
                  disabled={!actorPermissions.canManagePermissions}
                  checked={privacy.viewerCanSuggest}
                  onChange={(e) =>
                    setFeedback(onUpdatePrivacy({viewerCanSuggest: e.target.checked}))
                  }
                  className="w-4 h-4 accent-[var(--primary)]"
                />
              </label>
            </div>

            {/* Revocable Sharing Controls */}
            <div className="rounded-2xl aevyra-glass-inner border-[var(--glass-gold-border)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">
                    Revocable Prototype Share Link (v{privacy.shareTokenVersion})
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {privacy.shareLinkActive
                      ? 'Active locally — revoking invalidates previous preview versions.'
                      : 'Currently inactive.'}
                    {privacy.lastRevokedAtIso
                      ? ` Last revoked at ${new Date(privacy.lastRevokedAtIso).toLocaleTimeString('en-IN', {hour: '2-digit', minute: '2-digit'})}.`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!actorPermissions.canManageSharing}
                    onClick={() => setFeedback(onRegenerateLink())}
                 className="min-h-[44px] px-3.5 py-1.5 rounded-full aevyra-glass-inner border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>{privacy.shareLinkActive ? 'Rotate Link' : 'Activate Link'}</span>
                  </button>
                  {privacy.shareLinkActive && (
                    <button
                      type="button"
                      disabled={!actorPermissions.canManageSharing}
                      onClick={() => setFeedback(onRevokeLink())}
                 className="min-h-[44px] px-3.5 py-1.5 rounded-full aevyra-glass-inner hover:border-red-400/50 text-red-600 dark:text-red-300 font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] disabled:opacity-50 transition-colors"
                    >
                      Revoke Share
                    </button>
                  )}
                </div>
              </div>

              {privacy.shareLinkActive && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    readOnly
                    value={sharePreviewUrl}
                    aria-label="Revocable prototype share preview link"
                    className={`${GLASS_INPUT_CLASS} font-mono-tabular text-[11px] flex-1`}
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyShareUrl()}
                 className="min-h-[44px] px-4 py-1.5 rounded-full aevyra-glass-gold border border-[var(--glass-gold-border)] font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] shrink-0"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              )}

              {/* Public Preview Field Toggles */}
              <div className="pt-2 border-t border-[var(--glass-border-subtle)] space-y-1.5">
                <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                  Safe Optional Fields for Public Preview
                </p>
                <div className="flex flex-wrap gap-4">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!actorPermissions.canManageSharing}
                      checked={privacy.publicPreviewFields.includeItineraryStops}
                      onChange={(e) =>
                        setFeedback(
                          onUpdatePrivacy({
                            publicPreviewFields: {
                              ...privacy.publicPreviewFields,
                              includeItineraryStops: e.target.checked,
                            },
                          }),
                        )
                      }
                      className="accent-[var(--primary)]"
                    />
                    <span>Day-by-day stop names</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!actorPermissions.canManageSharing}
                      checked={privacy.publicPreviewFields.includeHighlights}
                      onChange={(e) =>
                        setFeedback(
                          onUpdatePrivacy({
                            publicPreviewFields: {
                              ...privacy.publicPreviewFields,
                              includeHighlights: e.target.checked,
                            },
                          }),
                        )
                      }
                      className="accent-[var(--primary)]"
                    />
                    <span>Trip highlights</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!actorPermissions.canManageSharing}
                      checked={privacy.publicPreviewFields.includeSelectedPublicMedia}
                      onChange={(e) =>
                        setFeedback(
                          onUpdatePrivacy({
                            publicPreviewFields: {
                              ...privacy.publicPreviewFields,
                              includeSelectedPublicMedia: e.target.checked,
                            },
                          }),
                        )
                      }
                      className="accent-[var(--primary)]"
                    />
                    <span>Selected public media ({publicApprovedMemories.length})</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </GlassPanel>

        {/* Clear Preview of Information Intended for Public Sharing */}
        <GlassPanel variant="surface" goldBorder className="lg:col-span-5 p-5 sm:p-6 space-y-4">
          <div className="space-y-1 border-b border-[var(--glass-border-subtle)] pb-3">
            <p className="text-xs font-semibold text-[var(--accent-text)] flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Public Sharing Preview (Sanitized View)</span>
            </p>
            <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              What Public Viewers Would See
            </h3>
          </div>

          {privacy.visibility !== 'public_preview' ? (
            <div className="rounded-2xl aevyra-glass-inner p-4 text-xs text-[var(--text-secondary)] space-y-1">
              <p className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <EyeOff className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Public sharing is currently OFF ({privacy.visibility.replace('_', ' ')})</span>
              </p>
              <p>
                Nothing from this trip is exposed publicly. Preview below shows what would be
                visible if you enable Public Preview:
              </p>
            </div>
          ) : (
            <GlassBadge variant="success" icon={<Eye className="w-3.5 h-3.5" />}>
              Public Preview Enabled (Local Prototype)
            </GlassBadge>
          )}

          {/* Sanitized Card Preview */}
          <div className="rounded-2xl aevyra-glass-inner border-[var(--glass-gold-border)] p-4 space-y-3 text-xs">
            <div>
              <p className="text-[11px] text-[var(--accent-text)] font-medium">
                {trip.destinations.join(' · ')}
              </p>
              <p className="font-display text-xl font-semibold text-[var(--text-primary)]">
                {trip.title}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
                {trip.days.length} {trip.days.length === 1 ? 'Day' : 'Days'} · Public Summary Only
              </p>
            </div>

            {privacy.publicPreviewFields.includeItineraryStops && (
              <div className="space-y-1 pt-2 border-t border-[var(--glass-border-subtle)]">
                <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  Published Stop Overview
                </p>
                <ul className="space-y-1 text-[11px] text-[var(--text-muted)]">
                  {trip.days.slice(0, 3).map((d) => (
                    <li key={d.dayNumber} className="truncate">
                      <strong className="text-[var(--text-primary)]">Day {d.dayNumber}:</strong>{' '}
                      {d.activities.map((a) => a.title).join(', ') || d.title}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {privacy.publicPreviewFields.includeSelectedPublicMedia && (
              <div className="pt-2 border-t border-[var(--glass-border-subtle)]">
                <p className="text-[11px] font-semibold text-[var(--text-secondary)] mb-1.5">
                  Owner-Approved Public Media ({publicApprovedMemories.length})
                </p>
                {publicApprovedMemories.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    No media explicitly selected for public sharing yet.
                  </p>
                ) : (
                  <p className="text-[11px] text-[var(--text-primary)]">
                    {publicApprovedMemories.map((m) => m.location).join(' · ')}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Strictly Excluded Sensitive Data Guarantee */}
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/8 p-3.5 space-y-1.5 text-xs">
            <p className="font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Never Exposed in Public Sharing</span>
            </p>
            <ul className="text-[11px] text-[var(--text-secondary)] space-y-1">
              <li>· Private expenses, budgets &amp; group split balances</li>
              <li>· Member email addresses, phone numbers &amp; contact details</li>
              <li>· Live GPS location, active journey timestamps &amp; private notes</li>
              <li>· Unapproved private photos, videos &amp; personal preferences</li>
            </ul>
          </div>
        </GlassPanel>
      </div>

      {/* 2. Shared Memories Permissions */}
      <GlassPanel variant="surface" goldBorder className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[var(--glass-border-subtle)] pb-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--accent-text)] flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Shared Memories Access Control · Prototype Contract</span>
            </p>
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              Shared Trip Gallery Permissions ({tripMemories.length})
            </h2>
          </div>
          <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium inline-flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Cloud authorization is enforced by Supabase RLS; media storage permissions remain explicit.</span>
          </p>
        </div>

        {/* Permission Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <label className="rounded-2xl aevyra-glass-inner p-3.5 space-y-1.5">
            <span className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Gallery Access</span>
            </span>
            <select
              disabled={!actorPermissions.canManagePermissions}
              value={memoryPermissions.galleryAccess}
              onChange={(e) =>
                setFeedback(
                  onUpdateMemoryPermissions({
                    galleryAccess: e.target.value as SharedMemoryPermissionConfig['galleryAccess'],
                  }),
                )
              }
              className={`${GLASS_INPUT_CLASS} py-2 text-xs [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
            >
              <option value="invited_members_only">Invited Members Only</option>
              <option value="owner_only">Trip Owner Only</option>
            </select>
          </label>

          <label className="rounded-2xl aevyra-glass-inner p-3.5 flex items-start justify-between gap-2 cursor-pointer">
            <span className="space-y-0.5">
              <span className="font-semibold text-[var(--text-primary)] block">
                Member Contributions
              </span>
              <span className="text-[11px] text-[var(--text-muted)] block">
                Allow Editors to upload photos &amp; videos
              </span>
            </span>
            <input
              type="checkbox"
              disabled={!actorPermissions.canManagePermissions}
              checked={memoryPermissions.allowMemberContributions}
              onChange={(e) =>
                setFeedback(
                  onUpdateMemoryPermissions({allowMemberContributions: e.target.checked}),
                )
              }
              className="mt-1 w-4 h-4 accent-[var(--primary)]"
            />
          </label>

          <label className="rounded-2xl aevyra-glass-inner p-3.5 flex items-start justify-between gap-2 cursor-pointer">
            <span className="space-y-0.5">
              <span className="font-semibold text-[var(--text-primary)] block">
                Uploader Deletion Rights
              </span>
              <span className="text-[11px] text-[var(--text-muted)] block">
                Contributors can delete their own uploads
              </span>
            </span>
            <input
              type="checkbox"
              disabled={!actorPermissions.canManagePermissions}
              checked={memoryPermissions.uploaderCanDeleteOwn}
              onChange={(e) =>
                setFeedback(onUpdateMemoryPermissions({uploaderCanDeleteOwn: e.target.checked}))
              }
              className="mt-1 w-4 h-4 accent-[var(--primary)]"
            />
          </label>

          <label className="rounded-2xl aevyra-glass-inner p-3.5 flex items-start justify-between gap-2 cursor-pointer">
            <span className="space-y-0.5">
              <span className="font-semibold text-[var(--text-primary)] block">
                Trip Owner Deletion Rights
              </span>
              <span className="text-[11px] text-[var(--text-muted)] block">
                Owner can moderate &amp; delete any trip media
              </span>
            </span>
            <input
              type="checkbox"
              disabled={!actorPermissions.canManagePermissions}
              checked={memoryPermissions.ownerCanDeleteAny}
              onChange={(e) =>
                setFeedback(onUpdateMemoryPermissions({ownerCanDeleteAny: e.target.checked}))
              }
              className="mt-1 w-4 h-4 accent-[var(--primary)]"
            />
          </label>
        </div>

        {/* Prototype Member Media Contribution Form */}
        <form
          onSubmit={handleContributeMemory}
          className="rounded-2xl aevyra-glass-inner p-4 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs"
        >
          <label className="sm:col-span-3 space-y-1">
            <span className="font-semibold text-[var(--text-secondary)]">Location</span>
            <input
              type="text"
              disabled={!actorPermissions.canContributeExpensesMemories}
              value={memLocation}
              onChange={(e) => setMemLocation(e.target.value)}
              className={GLASS_INPUT_CLASS}
            />
          </label>
          <label className="sm:col-span-5 space-y-1">
            <span className="font-semibold text-[var(--text-secondary)]">
              Memory Caption (Uploading as {activeActor?.name})
            </span>
            <input
              type="text"
              required
              disabled={!actorPermissions.canContributeExpensesMemories}
              value={memCaption}
              onChange={(e) => setMemCaption(e.target.value)}
              placeholder="e.g., Sunset silhouette over tea ridges..."
              className={GLASS_INPUT_CLASS}
            />
          </label>
          <label className="sm:col-span-2 space-y-1">
            <span className="font-semibold text-[var(--text-secondary)]">Type</span>
            <select
              disabled={!actorPermissions.canContributeExpensesMemories}
              value={memType}
              onChange={(e) => setMemType(e.target.value as 'photo' | 'video')}
              className={`${GLASS_INPUT_CLASS} [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
            >
              <option value="photo">Photo</option>
              <option value="video">Video</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={!actorPermissions.canContributeExpensesMemories}
            className="aevyra-gold-btn sm:col-span-2 min-h-[44px] px-4 py-2 rounded-full font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Camera className="w-4 h-4" aria-hidden="true" />
            <span>Add Memory</span>
          </button>
        </form>

        {/* Trip Gallery Items with Public Share Selection & Role-Aware Delete */}
        {tripMemories.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] text-center py-4">
            No memories logged for this trip yet. Add a local prototype memory above or capture one
            in Active Journey Mode.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            {tripMemories.map((mem) => {
              const uploaderId =
                memoryPermissions.uploaderByMemoryId[mem.id] ?? members[0]?.id ?? '';
              const uploader = members.find((m) => m.id === uploaderId);
              const isPublicSelected = memoryPermissions.publicMemoryIds.includes(mem.id);
              const deletable = !mem.isSampleDemo && canDeleteMemory(mem.id);

              return (
                <article
                  key={mem.id}
                  className="rounded-2xl overflow-hidden aevyra-glass-inner flex flex-col justify-between"
                >
                  <div className="relative h-36 w-full overflow-hidden">
                    <DestinationMedia
                      imageUrl={mem.imageUrl}
                      illustrationVariant={mem.illustrationVariant}
                      alt={mem.location}
                      className="w-full h-full object-cover"
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-slate-950/82 via-transparent to-transparent"
                      aria-hidden="true"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-3 text-[#F5F2EC]">
                      <p className="font-semibold truncate">{mem.location}</p>
                      <p className="text-[11px] text-[#F5F2EC]/80 truncate">
                        Uploaded by {uploader?.name ?? 'Trip Owner'} · {mem.mediaType}
                      </p>
                    </div>
                  </div>

                  <div className="p-3 space-y-2.5">
                    <p className="text-[var(--text-secondary)] line-clamp-2">{mem.caption}</p>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--glass-border-subtle)]">
                      <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!actorPermissions.canManageSharing}
                          checked={isPublicSelected}
                          onChange={() => setFeedback(onToggleMemoryPublic(mem.id))}
                          className="accent-[var(--primary)]"
                        />
                        <span className="text-[var(--text-primary)]">Allow in Public Preview</span>
                      </label>

                      {deletable ? (
                        <button
                          type="button"
                          onClick={() => onDeleteMemory(mem.id)}
                          aria-label={`Delete ${mem.location} memory`}
                          className="min-w-[34px] min-h-[34px] rounded-full aevyra-glass-inner hover:border-red-400/50 flex items-center justify-center text-red-600 dark:text-red-300 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span className="text-[10px] text-[var(--text-muted)]">
                          {mem.isSampleDemo ? 'Sample' : 'Protected'}
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </GlassPanel>

      {/* 3. Explicit Supabase & Auth Requirements Matrix */}
      <GlassPanel variant="surface" className="p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h3 className="font-display text-xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <Database className="w-5 h-5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Supabase Integration &amp; Backend Requirements</span>
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            All local workspaces use stable IDs and GuestSyncMetadata for seamless guest-data
            merging after future sign-in. The capabilities below require a real Supabase backend:
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {COLLABORATION_BACKEND_REQUIREMENTS.map((row) => (
            <div
              key={row.area}
              className="rounded-2xl aevyra-glass-inner p-4 space-y-1.5"
            >
              <p className="font-semibold text-sm text-[var(--text-primary)]">{row.area}</p>
              <p className="text-[var(--text-muted)]">
                <strong className="text-[var(--text-secondary)]">Now (Local Prototype):</strong>{' '}
                {row.prototypeState}
              </p>
              <p className="text-[var(--text-secondary)]">
                <strong className="text-[var(--accent-text)]">Cloud backend:</strong>{' '}
                {row.requiredInPhase2}
              </p>
            </div>
          ))}
        </div>
      </GlassPanel>
    </div>
  );
}
