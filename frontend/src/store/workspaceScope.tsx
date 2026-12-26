import {createContext, useContext, useMemo, useState, useLayoutEffect, type ReactNode} from 'react';
import {useAuth} from './authStore';
import {readStorage} from './storage';

const Scope = createContext('');
export const useWorkspaceScope = () => useContext(Scope);

// Leave pre-upgrade keys in place. Never assign ambiguous mixed-account data.
export function workspacePrefix(raw: string | null, account?: string): string {
  const isolated = account ? 'account:' + account + ':' : 'guest:';
  try {
    const workspace = JSON.parse(raw ?? '{"trips":[]}');
    const owners = new Set<string>(workspace.trips.map((t: {cloudOwnerId?: string}) => t.cloudOwnerId).filter(Boolean));
    if (workspace.guestMeta?.ownerAccountId) owners.add(workspace.guestMeta.ownerAccountId);
    if (workspace.storageAccountId) owners.add(workspace.storageAccountId);
    if (owners.size === 0) return account ? isolated : '';
    if (owners.size === 1 && account && owners.has(account)) return '';
  } catch { /* Preserve unreadable legacy data for recovery. */ }
  return isolated;
}

export function WorkspaceScope({children}: {children: ReactNode}) {
  const {user, loading} = useAuth();
  const prefix = useMemo(() => workspacePrefix(readStorage('aevyra_trips_workspace_v2'), user?.id), [user?.id, loading]);
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    const warn = () => setFailed(true);
    window.addEventListener('aevyra-storage-failed', warn);
    return () => window.removeEventListener('aevyra-storage-failed', warn);
  }, []);
  if (loading) return <p role="status">Opening your workspace…</p>;
  return <Scope.Provider key={user?.id ?? 'guest'} value={prefix}>
    {failed && <div role="alert" className="fixed top-0 inset-x-0 z-[200] bg-red-900 text-white p-3 text-center">Device save failed. Keep this tab open and check browser storage before leaving.</div>}
    {children}
  </Scope.Provider>;
}
