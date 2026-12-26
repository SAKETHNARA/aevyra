import {useState} from 'react';
import {Cloud, X} from 'lucide-react';
import {GlassButton, GlassPanel} from '../glass';
import {useAuth} from '../../store/authStore';
import {getAuthGeneration, isCurrentAccountRequest} from '../../store/authRequestIdentity';
import {readStorage} from '../../store/storage';
import {workspacePrefix} from '../../store/workspaceScope';
import {migrateGuestData, type GuestMigrationPayload} from '../../services/supabase/cloudRepository';

export function GuestMigrationPrompt() {
  const {user} = useAuth();
  const [guest] = useState((): GuestMigrationPayload | null => {
    const key = 'aevyra_trips_workspace_v2';
    const prefix = workspacePrefix(readStorage(key));
    const load = (name: string) => JSON.parse(readStorage(prefix + name) ?? 'null');
    try {
      const workspace = load(key);
      if (!workspace?.guestMeta?.guestId || workspace.guestMeta.ownerAccountId) return null;
      const trips = (workspace.trips as GuestMigrationPayload['trips']).filter(t => !t.cloudOwnerId && !t.isSampleDemo && !(t.id === 'trip-current-draft' && t.revision === 1));
      if (!trips.length) return null;
      return {
        guestId: workspace.guestMeta.guestId, schemaVersion: workspace.guestMeta.schemaVersion,
        trips, expenses: load('aevyra_expenses_v1') ?? [],
        memories: (load('aevyra_memories_v1') ?? [] as GuestMigrationPayload['memories']).filter((m: GuestMigrationPayload['memories'][number]) => !m.isSampleDemo),
        savedDestinations: Object.values(load('aevyra_saved_destinations_v1')?.snapshots ?? {}),
      };
    } catch { return null; }
  });
  const [dismissed, setDismissed] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!user || dismissed || !guest) return null;

  const migrate = async () => {
    if (!user) return;
    const requestUserId = user.id;
    const requestGeneration = getAuthGeneration();
    setWorking(true);
    const result = await migrateGuestData(requestUserId, guest, () => isCurrentAccountRequest(requestUserId, requestGeneration));
    setWorking(false);
    if (!isCurrentAccountRequest(requestUserId, requestGeneration)) return;
    if (result.ok) {
      setCompleted(true);
      window.dispatchEvent(new Event('aevyra-refresh-owned-trips'));
      setFeedback(`${result.data?.migratedTripCount ?? 0} trip(s) are now safely associated with your account. Your local copy remains available.`);
    } else {
      setFeedback('Migration could not be completed. Your guest data is still on this device. Check your connection and retry.');
    }
  };

  return (
    <div className="fixed inset-x-0 bottom-4 z-[70] px-4 pointer-events-none">
      <GlassPanel variant="medium" goldBorder className="max-w-2xl mx-auto p-4 pointer-events-auto shadow-2xl">
        <div className="flex items-start gap-3">
          <Cloud className="w-5 h-5 mt-0.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-sm font-semibold text-[var(--text-primary)]">Save your guest journeys to this account?</p>
            <p className="text-xs text-[var(--text-secondary)]">Aevyra will copy trips, expenses, memories and saved places. Nothing will be deleted locally, and simulated collaborators will not become authenticated users.</p>
            {feedback && <p className="text-xs text-[var(--accent-text)]" role="status">{feedback}</p>}
            {!completed && <GlassButton type="button" size="sm" onClick={() => void migrate()} disabled={working}>{working ? 'Saving…' : 'Save to my account'}</GlassButton>}
          </div>
          <button type="button" onClick={() => setDismissed(true)} aria-label="Dismiss guest migration prompt" className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"><X className="w-4 h-4" aria-hidden="true" /></button>
        </div>
      </GlassPanel>
    </div>
  );
}
