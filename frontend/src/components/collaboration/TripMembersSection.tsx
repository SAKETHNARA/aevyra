import {
  CheckCircle2,
  Crown,
  Edit3,
  Eye,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {GlassBadge, GlassPanel} from '../glass';
import type {
  CollaborationRole,
  MemberPermissionMatrix,
  TripCollaborator,
  TripInvitation,
} from '../../types';

const AVATAR_TONE_CLASSES = [
  'bg-[var(--accent-primary)] text-white',
  'bg-emerald-700/85 text-white',
  'bg-sky-700/85 text-white',
  'bg-amber-700/85 text-white',
  'bg-rose-700/85 text-white',
];

export function MemberAvatar({
  initials,
  toneIndex,
  size = 'md',
}: {
  initials: string;
  toneIndex: number;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'sm'
      ? 'w-7 h-7 text-[10px]'
      : size === 'lg'
        ? 'w-11 h-11 text-sm'
        : 'w-9 h-9 text-xs';
  const tone = AVATAR_TONE_CLASSES[Math.abs(toneIndex) % AVATAR_TONE_CLASSES.length];
  return (
    <span
      className={`${sizeClass} ${tone} rounded-full inline-flex items-center justify-center font-semibold tracking-wide border border-white/25 shadow-sm shrink-0 select-none`}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export function StackedMemberAvatars({
  members,
  maxVisible = 4,
  size = 'sm',
}: {
  members: Array<{id: string; name: string; avatarInitials: string; avatarToneIndex: number}>;
  maxVisible?: number;
  size?: 'sm' | 'md';
}) {
  const visible = members.slice(0, maxVisible);
  const overflow = Math.max(0, members.length - visible.length);
  return (
    <div className="inline-flex items-center -space-x-2" aria-label={`${members.length} trip members`}>
      {visible.map((m) => (
        <span key={m.id} title={m.name} className="inline-flex rounded-full ring-2 ring-[var(--background)]">
          <MemberAvatar initials={m.avatarInitials} toneIndex={m.avatarToneIndex} size={size} />
        </span>
      ))}
      {overflow > 0 && (
        <span
          className={`${
            size === 'sm' ? 'w-7 h-7 text-[10px]' : 'w-9 h-9 text-xs'
          } rounded-full aevyra-glass-strong border border-[var(--glass-gold-border)] text-[var(--text-primary)] font-mono-tabular font-semibold inline-flex items-center justify-center ring-2 ring-[var(--background)]`}
        >
          +{overflow}
        </span>
      )}
    </div>
  );
}

const ROLE_META: Record<
  CollaborationRole,
  {label: string; icon: typeof Crown; summary: string; capabilities: string[]}
> = {
  owner: {
    label: 'Owner',
    icon: Crown,
    summary: 'Full trip governance, sharing, and member permissions.',
    capabilities: [
      'Manage trip settings & sharing privacy',
      'Invite, change roles & remove members',
      'Edit itinerary & approve group suggestions',
      'Manage shared media & owner deletion rights',
    ],
  },
  editor: {
    label: 'Editor',
    icon: Edit3,
    summary: 'Collaborative planning, voting, expenses, and memories.',
    capabilities: [
      'Add & edit permitted itinerary activities',
      'Suggest destinations, stays & schedule updates',
      'Participate in all group polls',
      'Contribute expenses & trip memories',
    ],
  },
  viewer: {
    label: 'Viewer',
    icon: Eye,
    summary: 'Read-only access with optional poll & suggestion rights.',
    capabilities: [
      'View permitted trip schedule & highlights',
      'Participate in polls when allowed by Owner',
      'Suggest places or changes when allowed by Owner',
      'Cannot alter trip settings or other members',
    ],
  },
};

interface TripMembersSectionProps {
  members: TripCollaborator[];
  pendingInvitations: TripInvitation[];
  activeSimulatedMemberId: string;
  actorPermissions: MemberPermissionMatrix;
  onSelectSimulatedActor: (memberId: string) => void;
  onOpenInviteModal: () => void;
  onChangeRole: (memberId: string, role: CollaborationRole) => void;
  onRemoveMember: (memberId: string) => void;
  cloudMode?: boolean;
}

export function TripMembersSection({
  members,
  pendingInvitations,
  activeSimulatedMemberId,
  actorPermissions,
  onSelectSimulatedActor,
  onOpenInviteModal,
  onChangeRole,
  onRemoveMember,
  cloudMode = false,
}: TripMembersSectionProps) {
  const activeActor = members.find((m) => m.id === activeSimulatedMemberId) ?? members[0];
  const ownerCount = members.filter((m) => m.role === 'owner').length;

  return (
    <div className="space-y-6">
      {/* Prototype Role Switcher & Invite Trigger */}
      <GlassPanel variant="surface" goldBorder className="p-5 sm:p-6 space-y-5 aevyra-card-glow">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--glass-border-subtle)] pb-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--accent-text)] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Trip Members · {members.length} Active
                {pendingInvitations.length > 0
                  ? ` · ${pendingInvitations.length} Pending Invite${pendingInvitations.length === 1 ? '' : 's'}`
                  : ''}
              </span>
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
              Travel Group &amp; Role Permissions
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <StackedMemberAvatars members={members} size="md" />
            <button
              type="button"
              onClick={onOpenInviteModal}
               className="aevyra-gold-btn min-h-[44px] px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
            >
              <UserPlus className="w-4 h-4" aria-hidden="true" />
              <span>Invite &amp; Manage</span>
            </button>
          </div>
        </div>

      {/* Local Prototype Simulated Member Switcher */}
        {!cloudMode && <div className="rounded-2xl aevyra-glass-inner border-[var(--glass-gold-border)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <p className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Local Prototype Role Switcher (Simulated Member)</span>
            </p>
            <p className="text-[var(--text-secondary)]">
              Switch active simulated member to test Owner, Editor, and Viewer permissions, voting
              deduplication, and media deletion rules. Cloud authorization is enforced by the
              authenticated Supabase session and Row Level Security policies.
            </p>
          </div>

          <label className="shrink-0 flex items-center gap-2">
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">Acting as:</span>
            <select
              value={activeActor?.id ?? ''}
              onChange={(e) => onSelectSimulatedActor(e.target.value)}
              aria-label="Switch simulated trip member"
               className="min-h-[44px] px-3.5 py-2 rounded-full aevyra-glass-inner border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] cursor-pointer [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]"
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({ROLE_META[m.role].label})
                </option>
              ))}
            </select>
          </label>
        </div>}

        {/* Premium Glass Member Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {members.map((member) => {
            const roleInfo = ROLE_META[member.role];
            const RoleIcon = roleInfo.icon;
            const isSimulatedSelf = member.id === activeSimulatedMemberId;
            const canModifyThisMember =
              actorPermissions.canManagePermissions &&
              !(member.role === 'owner' && ownerCount <= 1);

            const inviteStatusText =
              member.invitationStatus === 'accepted'
                ? 'Accepted'
                : member.invitationStatus === 'pending'
                  ? 'Pending'
                  : member.invitationStatus === 'declined'
                    ? 'Declined'
                    : 'Cancelled';

            const participationText =
              member.participationStatus === 'active_contributor'
                ? 'Active Contributor'
                : member.participationStatus === 'invited'
                  ? 'Invited'
                  : 'Observing';

            return (
              <article
                key={member.id}
                className={`rounded-2xl p-4 space-y-3.5 border transition-colors ${
                  isSimulatedSelf
                     ? 'bg-[var(--surface-selected)] border-[var(--glass-gold-border)]'
                    : 'aevyra-glass-inner'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <MemberAvatar
                      initials={member.avatarInitials}
                      toneIndex={member.avatarToneIndex}
                      size="lg"
                    />
                    <div className="min-w-0 space-y-1">
                      <h3 className="font-display text-lg font-semibold text-[var(--text-primary)] truncate">
                        {member.name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <GlassBadge
                          variant={member.role === 'owner' ? 'accent' : 'neutral'}
                          icon={<RoleIcon className="w-3 h-3" />}
                        >
                          {roleInfo.label}
                        </GlassBadge>
                        {isSimulatedSelf && <GlassBadge variant="success">{cloudMode ? 'Authenticated session' : 'Active View'}</GlassBadge>}
                      </div>
                    </div>
                  </div>

                  {actorPermissions.canInviteRemoveMembers && canModifyThisMember && (
                    <button
                      type="button"
                      onClick={() => onRemoveMember(member.id)}
                      aria-label={`Remove ${member.name} from trip`}
                       className="min-w-[44px] min-h-[44px] rounded-full aevyra-glass-inner hover:border-red-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 dark:hover:text-red-300 cursor-pointer shrink-0 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Unboxed Status Metadata */}
                <div className="text-xs text-[var(--text-secondary)] space-y-1 pt-2 border-t border-[var(--glass-border-subtle)]">
                  <p>
                    <span className="text-[var(--text-muted)]">Invitation:</span>{' '}
                    <span className="font-medium text-[var(--text-primary)]">{inviteStatusText}</span>
                  </p>
                  <p>
                    <span className="text-[var(--text-muted)]">Participation:</span>{' '}
                    <span className="font-medium text-[var(--text-primary)]">{participationText}</span>
                  </p>
                </div>

                {/* Role Management Control (Owner-only) */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--glass-border-subtle)]">
                  {actorPermissions.canManagePermissions ? (
                    <label className="flex items-center justify-between w-full gap-2 text-xs">
                      <span className="text-[var(--text-muted)]">Role</span>
                      <select
                        value={member.role}
                        disabled={!canModifyThisMember}
                        onChange={(e) =>
                          onChangeRole(member.id, e.target.value as CollaborationRole)
                        }
                        aria-label={`Change role for ${member.name}`}
                         className="min-h-[44px] px-3 py-1 rounded-full aevyra-glass-inner text-xs font-semibold text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] disabled:opacity-60 cursor-pointer [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]"
                      >
                        <option value="owner">Owner</option>
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                      </select>
                    </label>
                  ) : (
                    <p className="text-[11px] text-[var(--text-muted)]">{roleInfo.summary}</p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </GlassPanel>

      {/* Role Capability Contracts (Prepared for Future Server-Side RLS) */}
      <GlassPanel variant="surface" className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="font-display text-xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>Role Permission Contracts</span>
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              These permissions mirror the server-side Supabase Row Level Security enforcement.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {(['owner', 'editor', 'viewer'] as CollaborationRole[]).map((r) => {
            const meta = ROLE_META[r];
            const Icon = meta.icon;
            return (
              <div
                key={r}
                className="rounded-2xl aevyra-glass-inner p-4 space-y-2.5"
              >
                <p className="font-semibold text-sm text-[var(--text-primary)] flex items-center gap-1.5">
                  <Icon className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>{meta.label}</span>
                </p>
                <ul className="space-y-1.5 text-[var(--text-secondary)]">
                  {meta.capabilities.map((cap) => (
                    <li key={cap} className="flex items-start gap-1.5">
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </GlassPanel>
    </div>
  );
}
