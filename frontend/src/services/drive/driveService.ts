import {apiUrl} from '../api/apiBaseUrl';

export interface DriveConnectionState {
  connected: boolean;
  configured: boolean;
  folderName: string | null;
  googleEmail: string | null;
  phaseNote: string;
}

function authHeaders(accessToken?: string): HeadersInit {
  return accessToken ? {Accept: 'application/json', Authorization: `Bearer ${accessToken}`} : {Accept: 'application/json'};
}

export async function getDriveConnectionState(accessToken?: string): Promise<DriveConnectionState> {
  try {
    const response = await fetch(apiUrl('/api/drive/status'), {signal: AbortSignal.timeout(30000), credentials: 'include', headers: authHeaders(accessToken)});
    if (!response.ok) throw new Error('Drive status unavailable');
    const payload = (await response.json()) as {configured?: boolean; connected?: boolean; folderName?: string | null; googleEmail?: string | null; message?: string};
    if (typeof payload.connected !== 'boolean' || typeof payload.configured !== 'boolean') throw new Error('Invalid connection state');
    return {connected: Boolean(payload.connected), configured: Boolean(payload.configured), folderName: payload.folderName ?? null, googleEmail: payload.googleEmail ?? null, phaseNote: payload.message || 'Google Drive is disconnected.'};
  } catch {
    return {connected: false, configured: false, folderName: null, googleEmail: null, phaseNote: 'Google Drive status is unavailable; memories remain private in this browser.'};
  }
}

export async function beginDriveConnection(accessToken: string): Promise<{authorizationUrl?: string; error?: string}> {
  try {
    const response = await fetch(apiUrl('/api/drive/oauth/start?redirect=/memories'), {signal: AbortSignal.timeout(15000), credentials: 'include', headers: authHeaders(accessToken)});
    const payload = await response.json();
    if (!response.ok || typeof payload.authorizationUrl !== 'string') return {error: 'Sign in again and check Drive configuration.'};
    const url = new URL(payload.authorizationUrl);
    if (url.origin !== 'https://accounts.google.com' || url.pathname !== '/o/oauth2/v2/auth' || !url.searchParams.get('state')) {
      return {error: 'Drive returned an invalid authorization link.'};
    }
    return {authorizationUrl: url.href};
  } catch { return {error: 'Drive is unavailable. Check your connection and retry.'}; }
}

export interface DriveUploadProgress { loaded: number; total: number; }
export interface DriveMediaRecord { memoryLocalId: string; driveFileId: string; fileName: string; mimeType: string; byteSize: number; tripLocalId?: string | null; }
export function uploadDriveFile(params: {accessToken: string; file: File; tripId?: string; tripTitle?: string; memoryId: string; signal?: AbortSignal; onProgress?: (progress: DriveUploadProgress) => void}): Promise<{id: string; name: string}> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', apiUrl('/api/drive/files/upload'));
    request.withCredentials = true;
    request.timeout = 180000;
    request.ontimeout = () => reject(new Error('Drive upload timed out. Check your files before retrying.'));
    request.setRequestHeader('X-Aevyra-Header-Encoding', 'percent');
    request.setRequestHeader('Content-Type', params.file.type || 'application/octet-stream');
    request.setRequestHeader('Authorization', `Bearer ${params.accessToken}`);
    request.setRequestHeader('X-Aevyra-File-Name', encodeURIComponent(params.file.name));
    request.setRequestHeader('X-Aevyra-Mime-Type', params.file.type || 'application/octet-stream');
    request.setRequestHeader('X-Aevyra-Memory-Id', params.memoryId);
    if (params.tripId) request.setRequestHeader('X-Aevyra-Trip-Id', params.tripId);
    if (params.tripTitle) request.setRequestHeader('X-Aevyra-Trip-Title', encodeURIComponent(params.tripTitle));
    request.upload.onprogress = (event) => { if (event.lengthComputable) params.onProgress?.({loaded: event.loaded, total: event.total}); };
    request.onload = () => {
      let payload: {id?: string; name?: string; error?: string} = {};
      try { payload = JSON.parse(request.responseText) as typeof payload; } catch { /* handled below */ }
      if (request.status >= 200 && request.status < 300 && payload.id && payload.name) resolve({id: payload.id, name: payload.name});
      else reject(new Error(payload.error || `Drive upload failed (${request.status}).`));
    };
    request.onerror = () => reject(new Error('Drive upload network error.'));
    request.onabort = () => reject(new DOMException('Drive upload cancelled.', 'AbortError'));
    const abort = () => request.abort();
    params.signal?.addEventListener('abort', abort, {once: true});
    request.onloadend = () => params.signal?.removeEventListener('abort', abort);
    if (params.signal?.aborted) { reject(new DOMException('Drive upload cancelled.', 'AbortError')); return; }
    request.send(params.file);
  });
}

export type DriveRevocationResult = 'confirmed' | 'unconfirmed';

export async function disconnectDrive(accessToken: string): Promise<{revocation: DriveRevocationResult; metadataPreserved: boolean}> {
  const response = await fetch(apiUrl('/api/drive/connection'), {method: 'DELETE', signal: AbortSignal.timeout(30000), credentials: 'include', headers: authHeaders(accessToken)});
  const payload = await response.json().catch(() => ({})) as {error?: string; revocation?: string; metadata?: string};
  if (!response.ok) throw new Error(payload.error || 'Unable to disconnect Google Drive.');
  return {
    revocation: payload.revocation === 'confirmed' ? 'confirmed' : 'unconfirmed',
    metadataPreserved: payload.metadata === 'preserved',
  };
}

export async function deleteDriveFile(accessToken: string, driveFileId: string): Promise<void> {
  const response = await fetch(apiUrl(`/api/drive/files/${encodeURIComponent(driveFileId)}`), {method: 'DELETE', signal: AbortSignal.timeout(30000), credentials: 'include', headers: authHeaders(accessToken)});
  if (!response.ok) { const payload = await response.json().catch(() => ({})) as {error?: string}; throw new Error(payload.error || 'Unable to delete the Google Drive file.'); }
}

export async function listDriveMedia(accessToken: string): Promise<DriveMediaRecord[]> {
  const response = await fetch(apiUrl('/api/drive/files'), {signal: AbortSignal.timeout(30000), credentials: 'include', headers: authHeaders(accessToken)});
  const payload = await response.json().catch(() => ({})) as {media?: Array<{memory_local_id?: string; drive_file_id?: string; file_name?: string; mime_type?: string; byte_size?: number; trip_local_id?: string | null}>; error?: string};
  if (!response.ok) throw new Error(payload.error || 'Unable to load Google Drive media.');
  if (!Array.isArray(payload.media)) throw new Error('Invalid Drive media response. Retry before deleting any files.');
  return payload.media.filter((item): item is Required<Pick<typeof item, 'memory_local_id' | 'drive_file_id' | 'file_name' | 'mime_type' | 'byte_size'>> & Pick<typeof item, 'trip_local_id'> => Boolean(item.memory_local_id && item.drive_file_id && item.file_name && item.mime_type && typeof item.byte_size === 'number')).map((item) => ({memoryLocalId: item.memory_local_id, driveFileId: item.drive_file_id, fileName: item.file_name, mimeType: item.mime_type, byteSize: item.byte_size, tripLocalId: item.trip_local_id}));
}

export async function downloadDriveFile(accessToken: string, driveFileId: string): Promise<Blob> {
  const response = await fetch(apiUrl(`/api/drive/files/${encodeURIComponent(driveFileId)}`), {signal: AbortSignal.timeout(30000), credentials: 'include', headers: authHeaders(accessToken)});
  if (!response.ok) { const payload = await response.json().catch(() => ({})) as {error?: string}; throw new Error(payload.error || 'Unable to load the Google Drive file.'); }
  return response.blob();
}
