import React, {useEffect, useRef, useState} from 'react';
import {
  Check,
  Copy,
  Info,
  Link2,
  Mail,
  RefreshCw,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {GLASS_INPUT_CLASS, GlassModal} from '../glass';
import {MemberAvatar} from './TripMembersSection';
import type {
  CollaborationRole,
  MemberPermissionMatrix,
  TripCollaborator,
  TripInvitation,
} from '../../types';
import type {CollaborationActionFeedback} from '../../store/collaborationStore';

interface InviteMemberModalProps {
  open: boolean;
  tripId: string;
  tripTitle: string;
  shareTokenVersion: number;
  members: TripCollaborator[];
  invitations: TripInvitation[];
  actorPermissions: MemberPermissionMatrix;
  onClose: () => void;
  onInviteByEmail: (email: string, role: CollaborationRole) => CollaborationActionFeedback;
  onResendInvite: (invitationId: string) => CollaborationActionFeedback;
  onCancelInvite: (invitationId: string) => CollaborationActionFeedback;
  onSimulateAccept: (invitationId: string) => CollaborationActionFeedback;
  onRemoveMember: (memberId: string) => CollaborationActionFeedback;
  cloudMode?: boolean;
}

export function InviteMemberModal({
  open,
  tripId,
  tripTitle,
  shareTokenVersion,
  members,
  invitations,
  actorPermissions,
  onClose,
  onInviteByEmail,
  onResendInvite,
  onCancelInvite,
  onSimulateAccept,
  onRemoveMember,
  cloudMode = false,
}: InviteMemberModalProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<CollaborationRole>('editor');
  const [linkRole, setLinkRole] = useState<CollaborationRole>('editor');
  const [generatedLink, setGeneratedLink] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<CollaborationActionFeedback | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onCloudInvitation = (event: Event) => {
      const detail = (event as CustomEvent<{url?: string; expiresAt?: string}>).detail;
      if (detail?.url) {
        setGeneratedLink(detail.url);
        setFeedback({ok: true, message: `Secure invitation created${detail.expiresAt ? ` · expires ${new Date(detail.expiresAt).toLocaleDateString()}` : ''}. Share the link with the registered account.`});
      }
    };
    window.addEventListener('aevyra-cloud-invitation-created', onCloudInvitation);
    return () => {
      window.removeEventListener('aevyra-cloud-invitation-created', onCloudInvitation);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleSubmitEmail = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onInviteByEmail(email, role);
    setFeedback(res);
    if (res.ok) setEmail('');
  };

  const handleGeneratePrototypeLink = () => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://aevyra.local';
    // Clearly labeled non-authenticated prototype preview URL — never pretends to be an auth token
    const url = `${origin}/trips/${encodeURIComponent(tripId)}/collaborate?prototype_invite=local_v${shareTokenVersion}&role=${linkRole}`;
    setGeneratedLink(url);
    setCopied(false);
    setFeedback({
      ok: true,
      message: 'Generated local prototype invitation preview link (no live account access).',
    });
  };

  const handleCopyLink = async () => {
    if (!generatedLink) return;
    try {
      await navigator.clipboard.writeText(generatedLink);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2200);
    } catch {
      setFeedback({ok: false, message: 'Could not copy automatically — select and copy the link.'});
    }
  };

  const pendingInvites = invitations.filter((inv) => inv.status === 'pending');
  const ownerCount = members.filter((m) => m.role === 'owner').length;

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      size="lg"
      subtitle={`${cloudMode ? 'Secure Supabase Invitations' : 'Prototype Invitation Interface'} · ${tripTitle}`}
      title="Invite & Manage Collaborators"
    >
      <div className="space-y-5">
        {/* Honest Prototype Notice */}
        {!cloudMode && <div className="rounded-2xl border border-amber-400/45 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
          <Info className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="text-[var(--text-primary)]">Local Prototype Functionality:</strong>{' '}
            Invitations and generated preview links are stored in this browser only. No emails are
            dispatched and no real account access is granted until Supabase Auth &amp; signed invite
            tokens are connected in Phase 2.
          </p>
        </div>}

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

        {/* Invite by Email */}
        <form onSubmit={handleSubmitEmail} className="space-y-3 text-xs">
          <h3 className="font-semibold text-sm text-[var(--text-primary)] flex items-center gap-1.5">
            <Mail className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Invite by Email ({cloudMode ? 'Supabase' : 'Prototype Queue'})</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={!actorPermissions.canInviteRemoveMembers}
              placeholder="companion@example.com"
              aria-label="Companion email address"
              className={`${GLASS_INPUT_CLASS} sm:col-span-6`}
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as CollaborationRole)}
              disabled={!actorPermissions.canInviteRemoveMembers}
              aria-label="Member role for email invitation"
              className={`${GLASS_INPUT_CLASS} sm:col-span-3 [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
            >
              <option value="editor">Editor</option>
              <option value="viewer">Viewer</option>
              <option value="owner">Owner</option>
            </select>
            <button
              type="submit"
              disabled={!actorPermissions.canInviteRemoveMembers}
               className="aevyra-gold-btn sm:col-span-3 min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] disabled:opacity-50"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Send Invite</span>
            </button>
          </div>
          {!actorPermissions.canInviteRemoveMembers && (
            <p className="text-[11px] text-[var(--text-muted)]">
              Switch the simulated member to the Trip Owner to send or manage invitations.
            </p>
          )}
        </form>

        {!cloudMode && <>
        {/* Generate Prototype Invitation Link */}
        <div className="space-y-3 pt-4 border-t border-[var(--glass-border-subtle)] text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-sm text-[var(--text-primary)] flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Generate Prototype Invitation Link</span>
            </h3>
            <div className="flex items-center gap-2">
              <select
                value={linkRole}
                onChange={(e) => setLinkRole(e.target.value as CollaborationRole)}
                disabled={!actorPermissions.canInviteRemoveMembers}
                aria-label="Role for invitation link"
                 className="min-h-[44px] px-3 py-1 rounded-full aevyra-glass-inner text-xs text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]"
              >
                <option value="editor">Editor role</option>
                <option value="viewer">Viewer role</option>
              </select>
              <button
                type="button"
                disabled={!actorPermissions.canInviteRemoveMembers}
                onClick={handleGeneratePrototypeLink}
                 className="min-h-[44px] px-3.5 py-1.5 rounded-full aevyra-glass-inner border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)] font-semibold text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] disabled:opacity-50 transition-colors"
              >
                Generate Preview Link
              </button>
            </div>
          </div>

          {generatedLink && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                readOnly
                value={generatedLink}
                aria-label="Generated prototype invitation link"
                className={`${GLASS_INPUT_CLASS} font-mono-tabular text-[11px] flex-1`}
              />
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                 className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-gold border border-[var(--glass-gold-border)] font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] shrink-0"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          )}
        </div></>}

        {cloudMode && generatedLink && (
          <div className="space-y-2 pt-4 border-t border-[var(--glass-border-subtle)] text-xs">
            <p className="font-semibold text-[var(--text-primary)]">Secure invitation link</p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input readOnly value={generatedLink} aria-label="Secure invitation link" className={`${GLASS_INPUT_CLASS} font-mono-tabular text-[11px] flex-1`} />
              <button type="button" onClick={() => void handleCopyLink()} className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-gold border border-[var(--glass-gold-border)] font-semibold text-[var(--text-primary)]">{copied ? 'Copied' : 'Copy Link'}</button>
            </div>
          </div>
        )}

        {/* Pending Invitations */}
        <div className="space-y-2.5 pt-4 border-t border-[var(--glass-border-subtle)] text-xs">
          <h3 className="font-semibold text-sm text-[var(--text-primary)]">
            Pending Invitations ({pendingInvites.length})
          </h3>
          {pendingInvites.length === 0 ? (
            <p className="text-[var(--text-muted)]">No pending invitations.</p>
          ) : (
            <div className="space-y-2">
              {pendingInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="rounded-xl aevyra-glass-inner p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--text-primary)] truncate">{inv.email}</p>
                    <p className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
                      Role: {inv.role} · Prototype code: {inv.prototypeCode}
                      {inv.resentCount > 0 ? ` · Resent ${inv.resentCount}×` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {!cloudMode && <button
                      type="button"
                      onClick={() => setFeedback(onSimulateAccept(inv.id))}
                       className="min-h-[44px] px-3 py-1 rounded-full aevyra-glass-gold border border-[var(--glass-gold-border)] text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                    >
                      <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Simulate Accept</span>
                    </button>}
                    {actorPermissions.canInviteRemoveMembers && (
                      <>
                        <button
                          type="button"
                          onClick={() => setFeedback(onResendInvite(inv.id))}
                           className="min-h-[44px] px-3 py-1 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors"
                        >
                          <RefreshCw className="w-3 h-3" aria-hidden="true" />
                          <span>Resend</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFeedback(onCancelInvite(inv.id))}
                           className="min-h-[44px] px-3 py-1 rounded-full aevyra-glass-inner hover:border-red-400/50 text-[11px] font-medium text-red-600 dark:text-red-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Active Members Quick Removal */}
        <div className="space-y-2.5 pt-4 border-t border-[var(--glass-border-subtle)] text-xs">
          <h3 className="font-semibold text-sm text-[var(--text-primary)]">
            Current Members ({members.length})
          </h3>
          <div className="space-y-2">
            {members.map((m) => {
              const lockedSoleOwner = m.role === 'owner' && ownerCount <= 1;
              return (
                <div
                  key={m.id}
                  className="rounded-xl aevyra-glass-inner p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MemberAvatar initials={m.avatarInitials} toneIndex={m.avatarToneIndex} size="sm" />
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--text-primary)] truncate">{m.name}</p>
                      <p className="text-[11px] text-[var(--text-muted)] capitalize">{m.role}</p>
                    </div>
                  </div>
                  {actorPermissions.canInviteRemoveMembers && !lockedSoleOwner && (
                    <button
                      type="button"
                      onClick={() => setFeedback(onRemoveMember(m.id))}
                       className="min-h-[44px] px-3 py-1 rounded-full aevyra-glass-inner hover:border-red-400/50 text-[11px] text-red-600 dark:text-red-300 inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] transition-colors"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </GlassModal>
  );
}
