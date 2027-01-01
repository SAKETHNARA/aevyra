import {config as loadEnv} from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import {createCipheriv, createDecipheriv, randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import express, {type Request, type Response} from 'express';
import {createDriveOAuthState, isDriveOAuthStateValid, type DriveOAuthState} from '../../shared/driveContracts.ts';
import {parseAiJson, validateAiItineraryDraft} from '../../shared/aiResponseValidation.ts';
import {frontendCallbackUrl, isAllowedOrigin, listenHost} from './deploymentConfig.ts';
import {createNominatimSearchService, NominatimSearchError} from './services/geocoding/nominatim.ts';
import {createOverpassNearbyService, OverpassNearbyError} from './services/places/overpassNearby.ts';
import {createTripDiscoveryService, TripDiscoveryInputError} from './services/places/tripDiscoveryService.ts';
import {createGroundedItineraryService, GroundedItineraryInputError} from './services/itinerary/groundedItineraryService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../..');
loadEnv({path: path.join(PROJECT_ROOT, '.env.local')});
loadEnv();
const PORT = process.env.PORT === '0' ? 0 : Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

interface GroundingReviewSnippetPayload {
  title?: string;
  uri?: string;
  snippet?: string;
}

interface GroundingPlacePayload {
  title: string;
  uri: string;
  placeId?: string;
  reviewSnippets: GroundingReviewSnippetPayload[];
}

function sanitizeHttpUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function extractGroundingErrorInfo(err: unknown): {
  statusCode: number;
  statusText: string;
  message: string;
} {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  ) {
    return {
      statusCode: 429,
      statusText: 'RESOURCE_EXHAUSTED',
      message: 'Live Maps grounding quota limit reached. Please retry shortly.',
    };
  }

  if (lower.includes('groq_401') || lower.includes('groq_403')) {
    return {statusCode: 502, statusText: 'GROQ_AUTH_FAILED', message: 'Groq rejected the server credential. Verify the key and organization access.'};
  }
  if (lower.includes('groq_404')) {
    return {statusCode: 502, statusText: 'GROQ_MODEL_NOT_FOUND', message: 'Groq rejected the selected model. Choose a model returned by the Groq models endpoint.'};
  }
  if (lower.includes('groq_400')) {
    return {statusCode: 502, statusText: 'GROQ_INVALID_REQUEST', message: 'Groq rejected the request shape or selected model configuration.'};
  }

  if (
    lower.includes('403') ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid')
  ) {
    return {
      statusCode: 403,
      statusText: 'PERMISSION_DENIED',
        message: 'Groq API permission issue. Verify GROQ_API_KEY on the server.',
    };
  }

  if (
    lower.includes('timeout') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('aborted')
  ) {
    return {
      statusCode: 504,
      statusText: 'DEADLINE_EXCEEDED',
      message: 'Live AI request timed out. Please retry in a moment.',
    };
  }

  return {
    statusCode: 502,
    statusText: 'UPSTREAM_ERROR',
    message: 'Unable to fetch live Google Maps grounding insights right now.',
  };
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('UPSTREAM_TIMEOUT')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

interface GroqResponse { choices?: Array<{message?: {content?: string}}> }
interface GroqGroundingChunk { maps?: {uri?: unknown; title?: unknown; placeId?: unknown; placeAnswerSources?: {reviewSnippets?: Array<{googleMapsUri?: unknown; title?: unknown; review?: unknown}>}}; web?: {uri?: unknown; title?: unknown} }
interface GroqCandidate { groundingMetadata?: {groundingChunks?: GroqGroundingChunk[]; googleMapsWidgetContextToken?: unknown} }
interface GroqAI { models: {generateContent: (request: {model?: string; contents: string; config?: {responseMimeType?: string; tools?: unknown[]; toolConfig?: unknown}}) => Promise<{text: string; candidates: GroqCandidate[]}>} }
function createAiClient(): GroqAI {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('MISSING_GROQ_API_KEY');
  }
  const model = process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b';
  return {models: {generateContent: async ({model: requestedModel, contents, config}) => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}`},
        body: JSON.stringify({model: requestedModel || model, messages: [{role: 'user', content: contents}], temperature: 0.2, response_format: config?.responseMimeType === 'application/json' ? {type: 'json_object'} : undefined}),
        signal: AbortSignal.timeout(15_000),
      });
      if (response.ok) {
        const payload = (await response.json()) as GroqResponse;
        return {text: payload.choices?.[0]?.message?.content?.trim() || '', candidates: []};
      }
      if (attempt === 0 && (response.status === 429 || response.status >= 500)) { await new Promise((resolve) => setTimeout(resolve, 150)); continue; }
      let upstreamCode = 'unknown';
      try { const detail = await response.json() as {error?: {code?: unknown; type?: unknown}}; upstreamCode = typeof detail.error?.code === 'string' ? detail.error.code : typeof detail.error?.type === 'string' ? detail.error.type : 'unknown'; } catch { /* sanitized status is sufficient */ }
      throw new Error(`GROQ_${response.status}_${upstreamCode.slice(0, 64)}`);
    }
    throw new Error('GROQ_RETRY_EXHAUSTED');
  }}};
}

const API_RATE_WINDOW_MS = 60_000;
const API_RATE_MAX_REQUESTS = 30;
const API_RATE_MAX_TRACKED_IPS = 2_000;
const apiRateStore = new Map<string, {count: number; resetAt: number}>();
const driveOAuthStates = new Map<string, DriveOAuthState>();

interface AuthenticatedRequest { userId: string; accessToken: string; }
interface DriveConnectionRow { id: string; user_id: string; google_email?: string; encrypted_refresh_token: string; encrypted_access_token?: string; access_token_expires_at?: string; root_folder_id: string; root_folder_name: string; }
interface DriveMediaRow { id: string; drive_file_id: string; file_name: string; mime_type: string; byte_size: number; trip_local_id?: string; memory_local_id: string; }
interface DriveMappingRow { drive_file_id?: string; folder_id?: string; }
interface DriveConnectionIdentityRow { google_email?: string; root_folder_id?: string; root_folder_name?: string; }
interface DriveObjectMetadata { id?: string; name?: string; mimeType?: string; parents?: string[]; owners?: Array<{emailAddress?: string}>; trashed?: boolean; }
interface DriveMappingIds { mediaFileIds: string[]; tripFolderIds: string[]; }

const SUPPORTED_DRIVE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif', 'video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v']);
// Keep buffering bounded for the free-hosting target. Original-quality files
// are still sent to Drive; the limit is enforced before the body is accepted.
export const MAX_DRIVE_UPLOAD_BYTES = 100 * 1024 * 1024;
const MAX_CONCURRENT_DRIVE_UPLOADS = 2;
let activeDriveUploads = 0;

function reserveDriveUploadSlot(_req: Request, res: Response, next: () => void): void {
  if (activeDriveUploads >= MAX_CONCURRENT_DRIVE_UPLOADS) {
    res.status(429).json({error: 'Too many Drive uploads are in progress. Retry shortly.', status: 'DRIVE_UPLOAD_BUSY'});
    return;
  }
  activeDriveUploads += 1;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    activeDriveUploads = Math.max(0, activeDriveUploads - 1);
  };
  res.once('finish', release);
  res.once('close', release);
  next();
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  return typeof header === 'string' && /^Bearer\s+\S+$/i.test(header) ? header.replace(/^Bearer\s+/i, '').trim() : null;
}

function supabaseConfig(): {url: string; key: string} | null {
  const url = process.env.VITE_SUPABASE_URL?.trim();
  const key = (process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  return url && key ? {url: url.replace(/\/$/, ''), key} : null;
}

function supabaseServerConfig(): {url: string; key: string} | null {
  const url = process.env.VITE_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return url && key ? {url: url.replace(/\/$/, ''), key} : null;
}

async function authenticateSupabaseRequest(req: Request): Promise<AuthenticatedRequest | null> {
  const accessToken = getBearerToken(req);
  const config = supabaseConfig();
  if (!accessToken || !config) return null;
  return authenticateSupabaseAccessToken(accessToken);
}

async function authenticateSupabaseAccessToken(accessToken: string): Promise<AuthenticatedRequest | null> {
  const config = supabaseConfig();
  if (!config) return null;
  const response = await fetch(`${config.url}/auth/v1/user`, {headers: {apikey: config.key, Authorization: `Bearer ${accessToken}`}, signal: AbortSignal.timeout(5_000)});
  if (!response.ok) return null;
  const user = (await response.json()) as {id?: unknown};
  return typeof user.id === 'string' ? {userId: user.id, accessToken} : null;
}

function driveEncryptionKey(): Buffer {
  const secret = process.env.DRIVE_TOKEN_ENCRYPTION_KEY?.trim();
  if (!secret || !/^[0-9a-fA-F]{64}$/.test(secret)) throw new Error('INVALID_DRIVE_TOKEN_ENCRYPTION_KEY');
  return Buffer.from(secret, 'hex');
}

function hasValidDriveTokenEncryptionKey(): boolean {
  return /^[0-9a-fA-F]{64}$/.test(process.env.DRIVE_TOKEN_ENCRYPTION_KEY?.trim() || '');
}

function encryptDriveToken(value: string, userId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', driveEncryptionKey(), iv);
  cipher.setAAD(Buffer.from(userId, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
}

function decryptDriveToken(value: string, userId: string): string {
  const [ivRaw, tagRaw, encryptedRaw] = value.split('.');
  if (!ivRaw || !tagRaw || !encryptedRaw) throw new Error('INVALID_ENCRYPTED_DRIVE_TOKEN');
  const decipher = createDecipheriv('aes-256-gcm', driveEncryptionKey(), Buffer.from(ivRaw, 'base64url'));
  decipher.setAAD(Buffer.from(userId, 'utf8'));
  decipher.setAuthTag(Buffer.from(tagRaw, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedRaw, 'base64url')), decipher.final()]).toString('utf8');
}

async function supabaseRest<T>(auth: AuthenticatedRequest, table: string, init: RequestInit = {}): Promise<{response: globalThis.Response; data: T | null; errorCode?: string}> {
  const config = supabaseServerConfig();
  if (!config) throw new Error('SUPABASE_SERVER_NOT_CONFIGURED');
  const response = await fetch(`${config.url}/rest/v1/${table}`, {
    ...init,
    // Secret API keys (sb_secret_*) are API keys, not JWTs. Keep the key in
    // apikey only; Authorization is reserved for a caller's Supabase session
    // token and is intentionally not populated with the server secret.
    headers: {apikey: config.key, 'Content-Type': 'application/json', ...(init.headers || {})},
    signal: init.signal || AbortSignal.timeout(10_000),
  });
  const text = await response.text();
  let data: T | null = null;
  let parsed: unknown = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
  data = parsed as T | null;
  const rawCode = parsed && typeof parsed === 'object' && 'code' in parsed ? (parsed as {code?: unknown}).code : undefined;
  const errorCode = typeof rawCode === 'string' && /^[A-Za-z0-9_\-]+$/.test(rawCode) ? rawCode : undefined;
  return {response, data, errorCode};
}

function safeDriveError(error: unknown): {statusCode: number; status: string; error: string} {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  if (lower.includes('drive_account_mismatch')) return {statusCode: 409, status: 'DRIVE_ACCOUNT_MISMATCH', error: 'This Google account does not match the existing Drive connection. Existing mappings were preserved and were not reused.'};
  if (lower.includes('drive_root_unverified')) return {statusCode: 409, status: 'DRIVE_ROOT_UNVERIFIED', error: 'The existing Aevyra root folder could not be verified. Existing mappings were preserved and no duplicate folder was created.'};
  if (lower.includes('drive_root_ambiguous')) return {statusCode: 409, status: 'DRIVE_ROOT_AMBIGUOUS', error: 'Multiple Aevyra root folders were found and could not be disambiguated safely. No duplicate folder was created.'};
  if (lower.includes('drive_root_unavailable') || lower.includes('drive_root_ownership')) return {statusCode: 409, status: 'DRIVE_ROOT_UNAVAILABLE', error: 'The existing Aevyra root folder is missing or inaccessible to this Google account. Existing mappings were preserved.'};
  if (lower.includes('drive_folder_mapping_unavailable') || lower.includes('drive_folder_mapping_ownership')) return {statusCode: 409, status: 'DRIVE_FOLDER_MAPPING_UNAVAILABLE', error: 'The existing trip folder is missing or inaccessible. Its mapping was preserved and no replacement folder was created.'};
  if (lower.includes('drive_file_mapping_unavailable') || lower.includes('drive_file_mapping_ownership')) return {statusCode: 409, status: 'DRIVE_FILE_MAPPING_UNAVAILABLE', error: 'The existing Drive file is missing or inaccessible. Its mapping was preserved and no replacement file was created.'};
  if (lower.includes('drive_not_connected')) return {statusCode: 401, status: 'DRIVE_NOT_CONNECTED', error: 'Google Drive is not connected for this account. Please connect Google Drive.'};
  if (lower.includes('google_drive_404')) return {statusCode: 409, status: 'DRIVE_OBJECT_UNAVAILABLE', error: 'The Google Drive object is missing or inaccessible. This does not confirm deletion, and no Aevyra mapping was removed.'};
  if (lower.includes('401') || lower.includes('invalid_grant') || lower.includes('google_refresh_400') || lower.includes('unauthorized')) return {statusCode: 401, status: 'DRIVE_RECONNECT_REQUIRED', error: 'Google Drive authorization expired. Please reconnect Google Drive.'};
  if (lower.includes('google_drive_429') || lower.includes('rate_limit')) return {statusCode: 429, status: 'DRIVE_RATE_LIMITED', error: 'Google Drive rate limit reached. Please wait a moment and retry.'};
  if (lower.includes('drive_token_update_failed') || lower.includes('drive_media_db_') || lower.includes('drive_folder_db_') || lower.includes('trip_ownership_db_')) return {statusCode: 503, status: 'DRIVE_METADATA_UNAVAILABLE', error: 'Unable to update Google Drive backup metadata right now. Please retry shortly.'};
  if (lower.includes('timeout') || lower.includes('aborted')) return {statusCode: 504, status: 'DRIVE_TIMEOUT', error: 'Google Drive upload timed out. Please retry with a smaller file or better connection.'};
  if (lower.includes('403') || lower.includes('quota')) return {statusCode: 503, status: 'DRIVE_LIMIT', error: 'Google Drive rejected the request or storage quota is unavailable.'};
  return {statusCode: 502, status: 'DRIVE_UPSTREAM_ERROR', error: 'Google Drive is temporarily unavailable.'};
}

const DRIVE_TOKEN_ROTATION_LOCK_FILE = process.env.DRIVE_TOKEN_ROTATION_LOCK_FILE?.trim() || path.join(os.tmpdir(), 'aevyra-drive-token-key-rotation.lock');

function rejectDriveDuringTokenRotation(_req: Request, res: Response, next: () => void): void {
  if (fs.existsSync(DRIVE_TOKEN_ROTATION_LOCK_FILE)) {
    res.status(503).json({error: 'Google Drive maintenance is temporarily in progress.', status: 'DRIVE_MAINTENANCE'});
    return;
  }
  next();
}

function sanitizedDriveFailure(error: unknown): {httpStatus?: number; category: string; databaseCode?: string} {
  const raw = error instanceof Error ? error.message : '';
  const statusMatch = raw.match(/(?:GOOGLE_TOKEN|GOOGLE_DRIVE|GOOGLE_REFRESH|DRIVE_CONNECTION_DB_WRITE|DRIVE_CONNECTION_DB_READ|SUPABASE_HTTP|HTTP)_(\d{3})/);
  const httpStatus = statusMatch ? Number(statusMatch[1]) : undefined;
  const databaseCode = raw.match(/_(\d{5})$/)?.[1] || raw.match(/(?:DRIVE|SUPABASE|TRIP)_[A-Z0-9_]*DB_[A-Z0-9_]+/)?.[0];
  if (raw.includes('INVALID_GRANT')) return {httpStatus, category: 'google_invalid_grant'};
  if (raw.includes('SCOPE_MISMATCH')) return {httpStatus, category: 'google_scope_mismatch'};
  if (raw.includes('MISSING_ACCESS')) return {httpStatus, category: 'google_missing_access_token'};
  if (raw.includes('GOOGLE_DRIVE_404')) return {httpStatus, category: 'drive_object_missing_or_inaccessible'};
  if (raw.includes('ROOT_UNAVAILABLE')) return {httpStatus, category: 'drive_root_missing_or_inaccessible'};
  if (raw.includes('ROOT_OWNERSHIP')) return {httpStatus, category: 'drive_root_ownership_failed'};
  if (raw.includes('ROOT_AMBIGUOUS')) return {httpStatus, category: 'drive_root_ambiguous'};
  if (raw.includes('ROOT_UNVERIFIED')) return {httpStatus, category: 'drive_root_unverified'};
  if (raw.includes('FOLDER_MAPPING_UNAVAILABLE')) return {httpStatus, category: 'drive_folder_mapping_missing_or_inaccessible'};
  if (raw.includes('FOLDER_MAPPING_OWNERSHIP')) return {httpStatus, category: 'drive_folder_mapping_ownership_failed'};
  if (raw.includes('FILE_MAPPING_UNAVAILABLE')) return {httpStatus, category: 'drive_file_mapping_missing_or_inaccessible'};
  if (raw.includes('FILE_MAPPING_OWNERSHIP')) return {httpStatus, category: 'drive_file_mapping_ownership_failed'};
  if (raw.includes('MAPPING_OWNERSHIP')) return {httpStatus, category: 'drive_mapping_ownership_failed'};
  if (raw.includes('ACCOUNT_MISMATCH')) return {httpStatus, category: 'drive_account_mismatch'};
  if (raw.includes('TRIP_OWNERSHIP_DB_READ')) return {httpStatus, category: 'supabase_trip_ownership_lookup_failed', databaseCode};
  if (raw.includes('DB_WRITE')) return {httpStatus, category: 'supabase_persistence_rejected', databaseCode};
  if (raw.includes('DB_READ')) return {httpStatus, category: 'supabase_read_failed', databaseCode};
  if (raw.includes('DB_DELETE')) return {httpStatus, category: 'supabase_delete_failed', databaseCode};
  if (raw.includes('IDENTITY')) return {httpStatus, category: 'supabase_identity_revalidation_failed'};
  if (raw.includes('NOT_CONFIGURED')) return {httpStatus, category: 'server_configuration_invalid'};
  if (raw.includes('fetch failed') || raw.includes('timeout')) return {httpStatus, category: 'outbound_network_failure'};
  return {httpStatus, category: 'integration_failure'};
}

function logDriveFailure(stage: string, error: unknown): void {
  const failure = sanitizedDriveFailure(error);
  console.warn(`[drive] stage=${stage} upstreamStatus=${failure.httpStatus ?? 'none'} category=${failure.category} databaseCode=${failure.databaseCode ?? 'none'}`);
}

function supabaseFailure(result: {response: globalThis.Response; errorCode?: string}, operation: string): Error {
  const code = result.errorCode || `HTTP_${result.response.status}`;
  return new Error(`${operation}_${code}`);
}

function redirectDriveCallback(res: Response, result: 'connected' | 'error', reason?: string): void {
  const params = new URLSearchParams({drive: result});
  if (reason) params.set('reason', reason);
  const callbackUrl = frontendCallbackUrl(`/memories?${params.toString()}`, process.env.FRONTEND_ORIGIN, IS_PRODUCTION);
  if (!callbackUrl) {
    res.status(500).json({error: 'The frontend origin is not configured for this hosted callback.', status: 'FRONTEND_ORIGIN_NOT_CONFIGURED'});
    return;
  }
  res.redirect(302, callbackUrl);
}

function driveCallbackReason(error: unknown): string {
  const failure = sanitizedDriveFailure(error);
  return failure.category.startsWith('drive_') || failure.category.startsWith('google_') ? failure.category : 'connection_failed';
}

async function driveTokenExchange(code: string, redirectUri: string): Promise<{access_token: string; refresh_token?: string; expires_in?: number; scope?: string}> {
  const response = await fetch('https://oauth2.googleapis.com/token', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({code, client_id: process.env.VITE_GOOGLE_DRIVE_CLIENT_ID?.trim() || '', client_secret: process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim() || '', redirect_uri: redirectUri, grant_type: 'authorization_code'}), signal: AbortSignal.timeout(10_000)});
  if (!response.ok) throw new Error(`GOOGLE_TOKEN_${response.status}`);
  const token = (await response.json()) as {access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; scope?: unknown};
  if (typeof token.access_token !== 'string') throw new Error('GOOGLE_TOKEN_MISSING_ACCESS');
  return {access_token: token.access_token, refresh_token: typeof token.refresh_token === 'string' ? token.refresh_token : undefined, expires_in: typeof token.expires_in === 'number' ? token.expires_in : undefined, scope: typeof token.scope === 'string' ? token.scope : undefined};
}

async function driveApi<T>(accessToken: string, url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {...init, headers: {Authorization: `Bearer ${accessToken}`, ...(init.headers || {})}, signal: init.signal || AbortSignal.timeout(20_000)});
  if (!response.ok) throw new Error(`GOOGLE_DRIVE_${response.status}`);
  return await response.json() as T;
}

function normalizeDriveEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function driveObjectBelongsToAccount(metadata: DriveObjectMetadata, googleEmail: string): boolean {
  const expectedEmail = normalizeDriveEmail(googleEmail);
  return Boolean(
    metadata.id &&
    !metadata.trashed &&
    expectedEmail &&
    metadata.owners?.some((owner) => normalizeDriveEmail(owner.emailAddress) === expectedEmail),
  );
}

async function getDriveObjectMetadata(accessToken: string, driveFileId: string): Promise<DriveObjectMetadata> {
  return driveApi<DriveObjectMetadata>(
    accessToken,
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?supportsAllDrives=true&fields=id,name,mimeType,parents,owners(emailAddress),trashed`,
  );
}

function isDriveObjectUnavailable(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.includes('GOOGLE_DRIVE_404') || raw.includes('GOOGLE_DRIVE_403');
}

async function loadDriveMappingIds(auth: AuthenticatedRequest): Promise<DriveMappingIds> {
  const [media, folders] = await Promise.all([
    supabaseRest<DriveMappingRow[]>(auth, `drive_media?user_id=eq.${encodeURIComponent(auth.userId)}&select=drive_file_id&limit=501`),
    supabaseRest<DriveMappingRow[]>(auth, `drive_trip_folders?user_id=eq.${encodeURIComponent(auth.userId)}&select=folder_id&limit=501`),
  ]);
  if (!media.response.ok) throw new Error('DRIVE_MEDIA_DB_READ_FAILED');
  if (!folders.response.ok) throw new Error('DRIVE_FOLDER_DB_READ_FAILED');
  if ((media.data?.length || 0) > 500 || (folders.data?.length || 0) > 500) throw new Error('DRIVE_MAPPING_VALIDATION_LIMIT');
  return {
    mediaFileIds: [...new Set((media.data || []).map((row) => row.drive_file_id).filter((id): id is string => Boolean(id)))],
    tripFolderIds: [...new Set((folders.data || []).map((row) => row.folder_id).filter((id): id is string => Boolean(id)))],
  };
}

async function loadExistingDriveConnectionIdentity(auth: AuthenticatedRequest): Promise<DriveConnectionIdentityRow | null> {
  const result = await supabaseRest<DriveConnectionIdentityRow[]>(auth, `drive_connections?user_id=eq.${encodeURIComponent(auth.userId)}&select=google_email,root_folder_id,root_folder_name&limit=1`);
  if (!result.response.ok) throw new Error('DRIVE_CONNECTION_DB_READ_FAILED');
  return result.data?.[0] || null;
}

function isVerifiedDriveRoot(metadata: DriveObjectMetadata, googleEmail: string): boolean {
  return driveObjectBelongsToAccount(metadata, googleEmail) && metadata.mimeType === 'application/vnd.google-apps.folder' && metadata.name === 'Aevyra';
}

async function verifyDriveRootFolder(accessToken: string, rootFolderId: string, googleEmail: string): Promise<{id: string; name: string}> {
  let root: DriveObjectMetadata;
  try {
    root = await getDriveObjectMetadata(accessToken, rootFolderId);
  } catch (error) {
    if (isDriveObjectUnavailable(error)) throw new Error('DRIVE_ROOT_UNAVAILABLE');
    throw error;
  }
  if (!isVerifiedDriveRoot(root, googleEmail) || !root.id) throw new Error('DRIVE_ROOT_OWNERSHIP_MISMATCH');
  return {id: root.id, name: root.name || 'Aevyra'};
}

async function listVerifiedDriveRoots(accessToken: string, googleEmail: string): Promise<Map<string, DriveObjectMetadata>> {
  const query = [
    "name = 'Aevyra'",
    "mimeType = 'application/vnd.google-apps.folder'",
    'trashed = false',
  ].join(' and ');
  const result = await driveApi<{files?: DriveObjectMetadata[]}>(
    accessToken,
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&spaces=drive&corpora=user&includeItemsFromAllDrives=true&supportsAllDrives=true&pageSize=100&fields=files(id,name,mimeType,parents,owners(emailAddress),trashed)`,
  );
  return new Map((result.files || []).filter((metadata) => isVerifiedDriveRoot(metadata, googleEmail) && metadata.id).map((metadata) => [metadata.id!, metadata]));
}

async function findVerifiedDriveRootAncestors(accessToken: string, metadata: DriveObjectMetadata, googleEmail: string): Promise<Map<string, DriveObjectMetadata>> {
  const roots = new Map<string, DriveObjectMetadata>();
  let frontier = new Set(metadata.parents || []);
  const visited = new Set<string>();
  for (let depth = 0; depth < 2 && frontier.size > 0; depth += 1) {
    const nextIds = [...frontier].filter((id) => !visited.has(id));
    if (!nextIds.length) break;
    nextIds.forEach((id) => visited.add(id));
    frontier = new Set<string>();
    for (const id of nextIds) {
      try {
        const ancestor = await getDriveObjectMetadata(accessToken, id);
        if (isVerifiedDriveRoot(ancestor, googleEmail) && ancestor.id) roots.set(ancestor.id, ancestor);
        for (const parentId of ancestor.parents || []) frontier.add(parentId);
      } catch (error) {
        if (!isDriveObjectUnavailable(error)) throw error;
      }
    }
  }
  return roots;
}

async function resolveDriveRootFolder(
  accessToken: string,
  googleEmail: string,
  existingConnection: DriveConnectionIdentityRow | null,
  mappingIds: DriveMappingIds,
): Promise<{id: string; name: string}> {
  const normalizedGoogleEmail = normalizeDriveEmail(googleEmail);
  if (!normalizedGoogleEmail) throw new Error('DRIVE_GOOGLE_EMAIL_MISSING');

  if (existingConnection?.google_email && normalizeDriveEmail(existingConnection.google_email) !== normalizedGoogleEmail) {
    throw new Error('DRIVE_ACCOUNT_MISMATCH');
  }

  if (existingConnection?.root_folder_id) {
    return verifyDriveRootFolder(accessToken, existingConnection.root_folder_id, normalizedGoogleEmail);
  }

  const roots = await listVerifiedDriveRoots(accessToken, normalizedGoogleEmail);
  if (roots.size === 1) {
    const root = [...roots.values()][0];
    if (root?.id) return {id: root.id, name: root.name || 'Aevyra'};
  }
  if (roots.size > 1) {
    if (mappingIds.mediaFileIds.length || mappingIds.tripFolderIds.length) {
      // A verified historical object can disambiguate multiple user-owned Aevyra folders.
      for (const id of [...mappingIds.mediaFileIds, ...mappingIds.tripFolderIds]) {
        try {
          const metadata = await getDriveObjectMetadata(accessToken, id);
          if (!driveObjectBelongsToAccount(metadata, normalizedGoogleEmail)) continue;
          const mappedRoots = await findVerifiedDriveRootAncestors(accessToken, metadata, normalizedGoogleEmail);
          if (mappedRoots.size === 1) {
            const root = [...mappedRoots.values()][0];
            if (root?.id) return {id: root.id, name: root.name || 'Aevyra'};
          }
        } catch (error) {
          if (!isDriveObjectUnavailable(error)) throw error;
        }
      }
    }
    throw new Error('DRIVE_ROOT_AMBIGUOUS');
  }

  if (!mappingIds.mediaFileIds.length && !mappingIds.tripFolderIds.length) return createDriveFolder(accessToken, 'Aevyra');

  const mappedRoots = new Map<string, DriveObjectMetadata>();
  for (const id of [...mappingIds.mediaFileIds, ...mappingIds.tripFolderIds]) {
    try {
      const metadata = await getDriveObjectMetadata(accessToken, id);
      if (!driveObjectBelongsToAccount(metadata, normalizedGoogleEmail)) continue;
      for (const [rootId, root] of await findVerifiedDriveRootAncestors(accessToken, metadata, normalizedGoogleEmail)) mappedRoots.set(rootId, root);
    } catch (error) {
      if (!isDriveObjectUnavailable(error)) throw error;
    }
  }
  if (mappedRoots.size === 1) {
    const root = [...mappedRoots.values()][0];
    if (root?.id) return {id: root.id, name: root.name || 'Aevyra'};
  }
  if (mappedRoots.size > 1) throw new Error('DRIVE_ROOT_AMBIGUOUS');
  throw new Error('DRIVE_ROOT_UNVERIFIED');
}

async function verifyDriveFolderMapping(accessToken: string, folderId: string, googleEmail: string): Promise<void> {
  try {
    const metadata = await getDriveObjectMetadata(accessToken, folderId);
    if (!driveObjectBelongsToAccount(metadata, googleEmail) || metadata.mimeType !== 'application/vnd.google-apps.folder') throw new Error('DRIVE_FOLDER_MAPPING_OWNERSHIP_MISMATCH');
  } catch (error) {
    if (isDriveObjectUnavailable(error)) throw new Error('DRIVE_FOLDER_MAPPING_UNAVAILABLE');
    throw error;
  }
}

async function verifyDriveFileMapping(accessToken: string, fileId: string, googleEmail: string): Promise<void> {
  try {
    const metadata = await getDriveObjectMetadata(accessToken, fileId);
    if (!driveObjectBelongsToAccount(metadata, googleEmail) || metadata.mimeType === 'application/vnd.google-apps.folder') throw new Error('DRIVE_FILE_MAPPING_OWNERSHIP_MISMATCH');
  } catch (error) {
    if (isDriveObjectUnavailable(error)) throw new Error('DRIVE_FILE_MAPPING_UNAVAILABLE');
    throw error;
  }
}

async function createDriveFolder(accessToken: string, name: string, parentId?: string): Promise<{id: string; name: string}> {
  const body = {name: name.slice(0, 120), mimeType: 'application/vnd.google-apps.folder', ...(parentId ? {parents: [parentId]} : {})};
  return driveApi<{id: string; name: string}>(accessToken, 'https://www.googleapis.com/drive/v3/files?fields=id,name', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
}

async function deleteDriveObject(accessToken: string, fileId: string): Promise<void> {
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {method: 'DELETE', headers: {Authorization: `Bearer ${accessToken}`}, signal: AbortSignal.timeout(20_000)});
  if (!response.ok && response.status !== 404) throw new Error(`GOOGLE_DRIVE_${response.status}`);
}

async function loadDriveConnection(auth: AuthenticatedRequest): Promise<{connection: DriveConnectionRow; driveAccessToken: string}> {
  const result = await supabaseRest<DriveConnectionRow[]>(auth, `drive_connections?user_id=eq.${encodeURIComponent(auth.userId)}&select=*&limit=1`);
  if (!result.response.ok || !result.data?.[0]) throw new Error('DRIVE_NOT_CONNECTED');
  const connection = result.data[0];
  const expiresAt = connection.access_token_expires_at ? Date.parse(connection.access_token_expires_at) : 0;
  if (connection.encrypted_access_token && expiresAt > Date.now() + 60_000) {
    const driveAccessToken = decryptDriveToken(connection.encrypted_access_token, auth.userId);
    await verifyDriveRootFolder(driveAccessToken, connection.root_folder_id, connection.google_email || '');
    return {connection, driveAccessToken};
  }
  const refreshToken = decryptDriveToken(connection.encrypted_refresh_token, auth.userId);
  const response = await fetch('https://oauth2.googleapis.com/token', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({client_id: process.env.VITE_GOOGLE_DRIVE_CLIENT_ID?.trim() || '', client_secret: process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim() || '', refresh_token: refreshToken, grant_type: 'refresh_token'}), signal: AbortSignal.timeout(10_000)});
  if (!response.ok) {
    let oauthErrorCode = '';
    try {
      const payload = (await response.json()) as {error?: unknown};
      if (typeof payload.error === 'string') oauthErrorCode = payload.error.trim().toLowerCase();
    } catch { /* sanitized status is sufficient */ }
    if (oauthErrorCode === 'invalid_grant') throw new Error('GOOGLE_REFRESH_INVALID_GRANT');
    throw new Error(`GOOGLE_REFRESH_${response.status}`);
  }
  const token = (await response.json()) as {access_token?: unknown; expires_in?: unknown};
  if (typeof token.access_token !== 'string') throw new Error('GOOGLE_REFRESH_MISSING_ACCESS');
  const nextExpiresAt = new Date(Date.now() + (typeof token.expires_in === 'number' ? token.expires_in : 3600) * 1000).toISOString();
  await verifyDriveRootFolder(token.access_token, connection.root_folder_id, connection.google_email || '');
  const update = await supabaseRest(auth, `drive_connections?user_id=eq.${encodeURIComponent(auth.userId)}`, {method: 'PATCH', headers: {'Prefer': 'return=minimal'}, body: JSON.stringify({encrypted_access_token: encryptDriveToken(token.access_token, auth.userId), access_token_expires_at: nextExpiresAt, updated_at: new Date().toISOString()})});
  if (!update.response.ok) throw new Error('DRIVE_TOKEN_UPDATE_FAILED');
  return {connection: {...connection, encrypted_access_token: encryptDriveToken(token.access_token, auth.userId), access_token_expires_at: nextExpiresAt}, driveAccessToken: token.access_token};
}

function requireDriveConfig(): void {
  if (!process.env.VITE_GOOGLE_DRIVE_CLIENT_ID?.trim() || !process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim() || !process.env.GOOGLE_DRIVE_REDIRECT_URI?.trim() || !process.env.DRIVE_OAUTH_STATE_SECRET?.trim() || !hasValidDriveTokenEncryptionKey() || !supabaseServerConfig()) throw new Error('DRIVE_OAUTH_NOT_CONFIGURED');
}

function isSafeDriveFileName(value: string): boolean {
  return value.length >= 1 && value.length <= 180 && value !== '.' && value !== '..' && !/[\u0000-\u001f\/\\]/.test(value);
}

async function findOwnedTrip(auth: AuthenticatedRequest, tripLocalId: string): Promise<boolean> {
  const result = await supabaseRest<{id: string}[]>(auth, `trips?owner_id=eq.${encodeURIComponent(auth.userId)}&local_id=eq.${encodeURIComponent(tripLocalId)}&select=id&limit=1`);
  if (!result.response.ok) throw supabaseFailure(result, 'TRIP_OWNERSHIP_DB_READ');
  return Boolean(result.data?.[0]);
}

async function revokeDriveToken(token: string): Promise<boolean> {
  const response = await fetch('https://oauth2.googleapis.com/revoke', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({token}), signal: AbortSignal.timeout(10_000)});
  return response.ok;
}

async function requireSupabaseAuth(req: Request, res: Response, next: () => void) {
  try {
    const auth = await authenticateSupabaseRequest(req);
    if (!auth) {
      res.status(401).json({error: 'Sign in to use Aevyra place discovery.', status: 'AUTH_REQUIRED'});
      return;
    }
    res.locals.supabaseUser = auth;
    next();
  } catch {
    res.status(401).json({error: 'Sign in to use Aevyra place discovery.', status: 'AUTH_REQUIRED'});
  }
}

function apiRateLimiter(req: Request, res: Response, next: () => void) {
  const now = Date.now();
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const entry = apiRateStore.get(ip);

  if (!entry || now >= entry.resetAt) {
    if (apiRateStore.size >= API_RATE_MAX_TRACKED_IPS) {
      for (const [key, val] of apiRateStore) {
        if (now >= val.resetAt) apiRateStore.delete(key);
      }
      if (apiRateStore.size >= API_RATE_MAX_TRACKED_IPS) {
        const oldestKey = apiRateStore.keys().next().value;
        if (oldestKey !== undefined) apiRateStore.delete(oldestKey);
      }
    }
    apiRateStore.set(ip, {count: 1, resetAt: now + API_RATE_WINDOW_MS});
    next();
    return;
  }

  if (entry.count >= API_RATE_MAX_REQUESTS) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      error: 'Too many requests to Aevyra travel intelligence endpoints. Please retry shortly.',
      status: 'RESOURCE_EXHAUSTED',
    });
    return;
  }

  entry.count += 1;
  next();
}

async function startServer() {
  const app = express();
  const nominatimSearch = createNominatimSearchService();
  const overpassNearby = createOverpassNearbyService();
  const tripDiscovery = createTripDiscoveryService({nominatim: nominatimSearch, overpass: overpassNearby});
  const groundedItinerary = createGroundedItineraryService({
    model: process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b',
    generate: async ({model, contents}) => {
      const ai = createAiClient();
      const response = await withTimeout(ai.models.generateContent({model, contents, config: {responseMimeType: 'application/json'}}), 15_000);
      return {text: response.text};
    },
  });
  app.disable('x-powered-by');
  app.set('trust proxy', process.env.TRUST_SINGLE_PROXY === 'true' ? 1 : false);
  app.use((_req, res, next) => {
    res.setHeader('X-Frame-Options', 'DENY');
    if (_req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=()');
    next();
  });
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (!isAllowedOrigin(origin, process.env.FRONTEND_ORIGIN, IS_PRODUCTION)) {
      res.status(403).json({error: 'This browser origin is not allowed.', status: 'ORIGIN_NOT_ALLOWED'});
      return;
    }
    if (typeof origin === 'string' && origin.trim()) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Aevyra-File-Name, X-Aevyra-Mime-Type, X-Aevyra-Memory-Id, X-Aevyra-Trip-Id, X-Aevyra-Trip-Title, X-Aevyra-Header-Encoding');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.get('/healthz', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({status: 'ok', service: 'aevyra-backend'});
  });
  app.use('/api', apiRateLimiter);
  app.use(express.json({limit: '32kb'}));
  app.use('/api/drive', rejectDriveDuringTokenRotation);

  app.get('/api/ai/status', (_req: Request, res: Response) => {
    res.json({provider: 'groq', model: process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b', configured: Boolean(process.env.GROQ_API_KEY?.trim()), fallback: 'deterministic-offline'});
  });

  app.get('/api/places/search', requireSupabaseAuth, async (req: Request, res: Response) => {
    try {
      const result = await nominatimSearch.search(req.query.q);
      res.json(result);
    } catch (error) {
      if (error instanceof NominatimSearchError) {
        const responseByCode: Record<string, {status: number; message: string}> = {
          INVALID_QUERY: {status: 400, message: error.message},
          QUEUE_FULL: {status: 503, message: error.message},
          QUEUE_TIMEOUT: {status: 503, message: error.message},
          UPSTREAM_RATE_LIMITED: {status: 429, message: error.message},
          UPSTREAM_TIMEOUT: {status: 504, message: error.message},
          UPSTREAM_UNAVAILABLE: {status: 503, message: error.message},
          INVALID_RESPONSE: {status: 502, message: error.message},
        };
        const mapped = responseByCode[error.code] ?? {status: 503, message: 'Destination search is temporarily unavailable.'};
        if (error.retryAfterMs) res.setHeader('Retry-After', String(Math.max(1, Math.ceil(error.retryAfterMs / 1_000))));
        res.status(mapped.status).json({error: mapped.message, status: error.code});
        return;
      }
      res.status(503).json({error: 'Destination search is temporarily unavailable.', status: 'UNAVAILABLE'});
    }
  });

  app.get('/api/places/reverse', requireSupabaseAuth, async (req: Request, res: Response) => {
    try {
      const result = await nominatimSearch.reverse(req.query.lat, req.query.lon ?? req.query.lng);
      res.json({provider: 'nominatim', result, attribution: '© OpenStreetMap contributors'});
    } catch (error) {
      if (error instanceof NominatimSearchError) {
        const status = error.code === 'INVALID_QUERY' ? 400 : error.code === 'UPSTREAM_RATE_LIMITED' ? 429 : error.code === 'UPSTREAM_TIMEOUT' ? 504 : 503;
        if (error.retryAfterMs) res.setHeader('Retry-After', String(Math.max(1, Math.ceil(error.retryAfterMs / 1_000))));
        res.status(status).json({error: error.message, status: error.code});
        return;
      }
      res.status(503).json({error: 'Reverse geocoding is temporarily unavailable.', status: 'UNAVAILABLE'});
    }
  });

  app.get('/api/places/nearby', requireSupabaseAuth, async (req: Request, res: Response) => {
    try {
      const result = await overpassNearby.search({
        lat: req.query.lat,
        lng: req.query.lng,
        lon: req.query.lon,
        radiusKm: req.query.radiusKm,
        radius: req.query.radius,
        category: req.query.category,
      });
      res.json(result);
    } catch (error) {
      if (error instanceof OverpassNearbyError) {
        const responseByCode: Record<string, {status: number; message: string}> = {
          INVALID_QUERY: {status: 400, message: error.message},
          QUEUE_FULL: {status: 503, message: error.message},
          QUEUE_TIMEOUT: {status: 503, message: error.message},
          UPSTREAM_RATE_LIMITED: {status: 429, message: error.message},
          UPSTREAM_TIMEOUT: {status: 504, message: error.message},
          UPSTREAM_UNAVAILABLE: {status: 503, message: error.message},
          INVALID_RESPONSE: {status: 502, message: error.message},
        };
        const mapped = responseByCode[error.code] ?? {status: 503, message: 'Nearby discovery is temporarily unavailable.'};
        if (error.retryAfterMs) res.setHeader('Retry-After', String(Math.max(1, Math.ceil(error.retryAfterMs / 1_000))));
        res.status(mapped.status).json({error: mapped.message, status: error.code});
        return;
      }
      res.status(503).json({error: 'Nearby discovery is temporarily unavailable.', status: 'UNAVAILABLE'});
    }
  });

  app.get('/api/places/discover', requireSupabaseAuth, async (req: Request, res: Response) => {
    try {
      const result = await tripDiscovery.discover({
        query: req.query.q,
        limit: req.query.limit,
        radiusKm: req.query.radiusKm,
        category: req.query.category,
      });
      res.json(result);
    } catch (error) {
      if (error instanceof TripDiscoveryInputError || (error instanceof NominatimSearchError && error.code === 'INVALID_QUERY')) {
        res.status(400).json({error: error.message, status: 'INVALID_QUERY'});
        return;
      }
      res.status(503).json({error: 'Trip place discovery is temporarily unavailable.', status: 'UNAVAILABLE'});
    }
  });

  app.post('/api/itinerary/generate', async (req: Request, res: Response) => {
    try {
      const result = await groundedItinerary.generate(req.body ?? {});
      res.json(result);
    } catch (error) {
      if (error instanceof GroundedItineraryInputError) {
        res.status(400).json({error: error.message, status: error.code});
        return;
      }
      res.status(503).json({error: 'Grounded itinerary generation is temporarily unavailable.', status: 'UNAVAILABLE'});
    }
  });

  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 1800) : '';
    const mode = body.mode === 'itinerary' ? 'itinerary' : 'assistant';
    if (!prompt) { res.status(400).json({error: 'A travel request is required.', status: 'INVALID_ARGUMENT'}); return; }
    let ai: GroqAI;
    try { ai = createAiClient(); } catch { res.status(503).json({error: 'Groq is not configured; deterministic offline fallback is active.', status: 'UNAVAILABLE'}); return; }
    const instruction = mode === 'itinerary'
      ? 'Return strict JSON only: {destination:string,days:[{title:string,activities:[{title:string,location:string,startTime?:string,durationMinutes?:number}]}],caveats:string[]}. Respect every constraint in the request. Do not invent verified live prices, opening hours, ratings, distances or conditions; add caveats instead.'
      : 'Answer concisely as a travel assistant. Separate generated suggestions from verified live information. Never claim exact live prices, hours, ratings, distances or conditions unless supplied by a connected provider.';
    try {
      const response = await withTimeout(ai.models.generateContent({model: process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b', contents: `${instruction}\n\nTraveller request:\n${prompt}`, config: mode === 'itinerary' ? {responseMimeType: 'application/json'} : undefined}), 15_000);
      const structured = mode === 'itinerary' ? parseAiJson(response.text, validateAiItineraryDraft) : null;
      if (mode === 'itinerary' && !structured) { res.status(502).json({error: 'AI response failed itinerary validation; offline fallback should be used.', status: 'INVALID_AI_RESPONSE'}); return; }
      res.json({provider: 'groq', model: process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b', text: response.text, structured, generated: true});
    } catch (error) {
      const mapped = extractGroundingErrorInfo(error);
      res.status(mapped.statusCode).json({error: mapped.statusText === 'RESOURCE_EXHAUSTED' ? 'Groq quota is unavailable; deterministic offline fallback is active.' : 'Groq AI is temporarily unavailable; deterministic offline fallback is active.', status: mapped.statusText});
    }
  });

  app.get('/api/drive/status', async (req: Request, res: Response) => {
    const diagnostics = {
      VITE_GOOGLE_DRIVE_CLIENT_ID: Boolean(process.env.VITE_GOOGLE_DRIVE_CLIENT_ID?.trim()),
      GOOGLE_DRIVE_CLIENT_SECRET: Boolean(process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim()),
      GOOGLE_DRIVE_REDIRECT_URI: Boolean(process.env.GOOGLE_DRIVE_REDIRECT_URI?.trim()),
      DRIVE_OAUTH_STATE_SECRET: Boolean(process.env.DRIVE_OAUTH_STATE_SECRET?.trim()),
      DRIVE_TOKEN_ENCRYPTION_KEY: hasValidDriveTokenEncryptionKey(),
      VITE_SUPABASE_URL: Boolean(process.env.VITE_SUPABASE_URL?.trim()),
      SUPABASE_SERVICE_ROLE_KEY: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
    };
    const configured = Object.values(diagnostics).every(Boolean);
    const auth = await authenticateSupabaseRequest(req).catch(() => null);
    if (!auth) { res.json({configured, connected: false, scope: 'https://www.googleapis.com/auth/drive.file', message: configured ? 'Sign in to connect Google Drive.' : 'Google Drive OAuth is not configured.'}); return; }
    try {
      const result = await supabaseRest<DriveConnectionRow[]>(auth, `drive_connections?user_id=eq.${encodeURIComponent(auth.userId)}&select=root_folder_name,google_email&limit=1`);
      if (!result.response.ok) throw new Error('DRIVE_STATUS_DB_UNAVAILABLE');
      const row = result.data?.[0];
      res.json({configured, connected: Boolean(row), folderName: row?.root_folder_name ?? null, googleEmail: row?.google_email ?? null, scope: 'https://www.googleapis.com/auth/drive.file', message: row ? 'Google Drive is connected.' : 'Google Drive is disconnected.', diagnostics});
    } catch (error) { const mapped = safeDriveError(error); res.status(mapped.statusCode).json({configured, connected: false, error: mapped.error, status: mapped.status, diagnostics}); }
  });

  app.get('/api/drive/oauth/start', async (req: Request, res: Response) => {
    let auth: AuthenticatedRequest | null = null;
    try { requireDriveConfig(); auth = await authenticateSupabaseRequest(req); } catch { auth = null; }
    if (!auth) { res.status(401).json({error: 'Sign in before connecting Google Drive.', status: 'AUTH_REQUIRED'}); return; }
    const clientId = process.env.VITE_GOOGLE_DRIVE_CLIENT_ID!.trim();
    const redirectUri = process.env.GOOGLE_DRIVE_REDIRECT_URI!.trim();
    const oauthState = createDriveOAuthState(redirectUri, Date.now(), {userId: auth.userId, supabaseAccessToken: auth.accessToken});
    for (const [key, entry] of driveOAuthStates) {
      if (!isDriveOAuthStateValid(entry, key)) driveOAuthStates.delete(key);
    }
    driveOAuthStates.set(oauthState.state, oauthState);
    const redirect = typeof req.query.redirect === 'string' && req.query.redirect.startsWith('/') ? req.query.redirect : '/memories';
    res.setHeader('Set-Cookie', `aevyra_drive_oauth_state=${oauthState.state}; Path=/api/drive/oauth/callback; Max-Age=600; HttpOnly; ${IS_PRODUCTION ? 'SameSite=None; Secure' : 'SameSite=Lax'}`);
    const params = new URLSearchParams({client_id: clientId, redirect_uri: redirectUri, response_type: 'code', access_type: 'offline', prompt: 'consent', scope: 'https://www.googleapis.com/auth/drive.file', state: oauthState.state, login_hint: typeof req.query.login_hint === 'string' ? req.query.login_hint.slice(0, 160) : ''});
    res.json({authorizationUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, redirect});
  });

  app.get('/api/drive/oauth/callback', async (req: Request, res: Response) => {
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const stored = driveOAuthStates.get(state);
    const cookieState = String(req.headers.cookie || '').match(/(?:^|; )aevyra_drive_oauth_state=([^;]+)/)?.[1] || '';
    res.setHeader('Set-Cookie', `aevyra_drive_oauth_state=; Path=/api/drive/oauth/callback; Max-Age=0; HttpOnly; ${IS_PRODUCTION ? 'SameSite=None; Secure' : 'SameSite=Lax'}`);
    const cookieCheckFailed = cookieState ? cookieState !== state : !IS_PRODUCTION;
    if (!isDriveOAuthStateValid(stored, state) || cookieCheckFailed) { redirectDriveCallback(res, 'error', 'state_invalid'); return; }
    driveOAuthStates.delete(state);
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!code) { redirectDriveCallback(res, 'error', 'cancelled'); return; }
    if (!stored) { redirectDriveCallback(res, 'error', 'state_invalid'); return; }
    const stateRecord = stored;
    let stage = 'configuration';
    try {
      requireDriveConfig();
      stage = 'supabase_identity_revalidation';
      if (!stateRecord.userId || !stateRecord.supabaseAccessToken || stateRecord.redirectUri !== process.env.GOOGLE_DRIVE_REDIRECT_URI?.trim()) throw new Error('DRIVE_STATE_IDENTITY_MISSING');
      const verifiedAuth = await authenticateSupabaseAccessToken(stateRecord.supabaseAccessToken);
      if (!verifiedAuth || verifiedAuth.userId !== stateRecord.userId) throw new Error('DRIVE_STATE_IDENTITY_MISMATCH');
      stage = 'google_authorization_code_exchange';
      const token = await driveTokenExchange(code, stateRecord.redirectUri);
      if (token.scope && !token.scope.split(/\s+/).includes('https://www.googleapis.com/auth/drive.file')) throw new Error('DRIVE_SCOPE_MISMATCH');
      stage = 'google_drive_api_connectivity';
      const driveUser = await driveApi<{user?: {emailAddress?: string}}>(token.access_token, 'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)');
      stage = 'token_encryption';
      const auth: AuthenticatedRequest = {userId: stateRecord.userId, accessToken: stateRecord.supabaseAccessToken};
      stage = 'drive_root_resolution';
      const googleEmail = driveUser.user?.emailAddress?.trim();
      if (!googleEmail) throw new Error('DRIVE_GOOGLE_EMAIL_MISSING');
      const existingConnection = await loadExistingDriveConnectionIdentity(auth);
      const mappingIds = await loadDriveMappingIds(auth);
      const root = await resolveDriveRootFolder(token.access_token, googleEmail, existingConnection, mappingIds);
      const encryptedRefreshToken = encryptDriveToken(token.refresh_token || token.access_token, stateRecord.userId);
      const encryptedAccessToken = encryptDriveToken(token.access_token, stateRecord.userId);
      stage = 'supabase_service_role_database_persistence';
      const db = await supabaseRest(auth, 'drive_connections', {method: 'POST', headers: {'Prefer': 'resolution=merge-duplicates,return=minimal'}, body: JSON.stringify({user_id: stateRecord.userId, google_email: googleEmail, encrypted_refresh_token: encryptedRefreshToken, encrypted_access_token: encryptedAccessToken, access_token_expires_at: new Date(Date.now() + (token.expires_in || 3600) * 1000).toISOString(), root_folder_id: root.id, root_folder_name: root.name || 'Aevyra', updated_at: new Date().toISOString()})});
      if (!db.response.ok) throw new Error(`DRIVE_CONNECTION_DB_WRITE_${db.response.status}`);
      redirectDriveCallback(res, 'connected');
    } catch (error) { logDriveFailure(stage, error); redirectDriveCallback(res, 'error', driveCallbackReason(error)); }
  });

  app.post('/api/drive/folders/trip', async (req: Request, res: Response) => {
    const auth = await authenticateSupabaseRequest(req).catch(() => null);
    if (!auth) { res.status(401).json({error: 'Sign in before using Google Drive.', status: 'AUTH_REQUIRED'}); return; }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const tripLocalId = typeof body.tripId === 'string' ? body.tripId.trim().slice(0, 120) : '';
    const tripTitle = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    if (!tripLocalId || !tripTitle) { res.status(400).json({error: 'Trip id and title are required.', status: 'INVALID_ARGUMENT'}); return; }
    try {
      if (!await findOwnedTrip(auth, tripLocalId)) { res.status(403).json({error: 'You do not own this trip.', status: 'TRIP_FORBIDDEN'}); return; }
      const loaded = await loadDriveConnection(auth);
      const existing = await supabaseRest<{id: string; folder_id: string; trip_title: string}[]>(auth, `drive_trip_folders?user_id=eq.${encodeURIComponent(auth.userId)}&trip_local_id=eq.${encodeURIComponent(tripLocalId)}&select=id,folder_id,trip_title&limit=1`);
      if (!existing.response.ok) throw new Error('DRIVE_FOLDER_DB_READ_FAILED');
      if (existing.data?.[0]) {
        await verifyDriveFolderMapping(loaded.driveAccessToken, existing.data[0].folder_id, loaded.connection.google_email || '');
        res.json({folderId: existing.data[0].folder_id, title: existing.data[0].trip_title, reused: true});
        return;
      }
      const folder = await createDriveFolder(loaded.driveAccessToken, `Trip · ${tripTitle}`, loaded.connection.root_folder_id);
      const saved = await supabaseRest(auth, 'drive_trip_folders', {method: 'POST', headers: {'Prefer': 'return=minimal'}, body: JSON.stringify({user_id: auth.userId, trip_local_id: tripLocalId, trip_title: tripTitle, folder_id: folder.id})});
      if (!saved.response.ok) throw new Error('DRIVE_FOLDER_DB_WRITE_FAILED');
      res.json({folderId: folder.id, title: folder.name, reused: false});
    } catch (error) { const mapped = safeDriveError(error); res.status(mapped.statusCode).json({error: mapped.error, status: mapped.status}); }
  });

  const driveUploadHandler = async (req: Request, res: Response) => {
    let stage = 'supabase_user_authentication';
    let loaded: {connection: DriveConnectionRow; driveAccessToken: string} | null = null;
    let uploadedDriveFileId: string | null = null;
    let createdTripFolderId: string | null = null;
    try {
      const auth = res.locals.driveUser as AuthenticatedRequest | null;
      if (!auth) { logDriveFailure(stage, new Error('SUPABASE_IDENTITY_AUTH_FAILED')); res.status(401).json({error: 'Sign in before uploading to Google Drive.', status: 'AUTH_REQUIRED'}); return; }

      stage = 'request_validation';
      const headerText = (name: string) => {
        const raw = String(req.headers[name] || '');
        const text = req.headers['x-aevyra-header-encoding'] === 'percent' ? decodeURIComponent(raw) : raw;
        return text.replace(/[\x00-\x1f\x7f]/g, '').trim();
      };
      const fileName = headerText('x-aevyra-file-name').slice(0, 180);
      const rawMimeType = String(req.headers['x-aevyra-mime-type'] || req.headers['content-type'] || 'application/octet-stream');
      const mimeType = rawMimeType.split(';')[0].trim().toLowerCase().slice(0, 120);
      const tripLocalId = String(req.headers['x-aevyra-trip-id'] || '').trim().slice(0, 120) || null;
      const tripTitle = headerText('x-aevyra-trip-title').slice(0, 120) || 'Trip';
      const memoryLocalId = String(req.headers['x-aevyra-memory-id'] || '').trim().slice(0, 120);
      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from([]);
      if (!fileName || !memoryLocalId || buffer.length === 0) { res.status(400).json({error: 'File name, memory id and file content are required.', status: 'INVALID_ARGUMENT'}); return; }
      if (!isSafeDriveFileName(fileName)) { res.status(400).json({error: 'The file name is invalid.', status: 'INVALID_ARGUMENT'}); return; }
      if (!SUPPORTED_DRIVE_MIME_TYPES.has(mimeType)) { res.status(415).json({error: 'Unsupported file format. Upload JPEG, PNG, WebP, GIF, HEIC, HEIF, AVIF, MP4, MOV, WebM, or M4V files.', status: 'UNSUPPORTED_MEDIA_TYPE'}); return; }
      if (buffer.length > MAX_DRIVE_UPLOAD_BYTES) { res.status(413).json({error: 'File exceeds the 100 MB Google Drive backup limit.', status: 'FILE_LIMIT'}); return; }

      stage = 'media_metadata_lookup';
      const existing = await supabaseRest<DriveMediaRow[]>(auth, `drive_media?user_id=eq.${encodeURIComponent(auth.userId)}&memory_local_id=eq.${encodeURIComponent(memoryLocalId)}&select=drive_file_id,file_name,mime_type,byte_size&limit=1`);
      if (!existing.response.ok) throw supabaseFailure(existing, 'DRIVE_MEDIA_DB_READ');
      stage = 'drive_connection_retrieval';
      loaded = await loadDriveConnection(auth);
      if (existing.data?.[0]) {
        await verifyDriveFileMapping(loaded.driveAccessToken, existing.data[0].drive_file_id, loaded.connection.google_email || '');
        res.status(200).json({id: existing.data[0].drive_file_id, name: existing.data[0].file_name, mimeType: existing.data[0].mime_type || mimeType, byteSize: existing.data[0].byte_size || buffer.length, uploaded: true, reused: true});
        return;
      }

      let parentId = loaded.connection.root_folder_id;
      if (tripLocalId) {
        stage = 'trip_ownership_validation';
        if (!await findOwnedTrip(auth, tripLocalId)) { res.status(403).json({error: 'You do not own this trip.', status: 'TRIP_FORBIDDEN'}); return; }
        stage = 'trip_folder_lookup';
        const folder = await supabaseRest<{folder_id: string}[]>(auth, `drive_trip_folders?user_id=eq.${encodeURIComponent(auth.userId)}&trip_local_id=eq.${encodeURIComponent(tripLocalId)}&select=folder_id&limit=1`);
        if (!folder.response.ok) throw supabaseFailure(folder, 'DRIVE_FOLDER_DB_READ');
        if (folder.data?.[0]?.folder_id) {
          await verifyDriveFolderMapping(loaded.driveAccessToken, folder.data[0].folder_id, loaded.connection.google_email || '');
          parentId = folder.data[0].folder_id;
        } else {
          stage = 'trip_folder_creation';
          const folderCreated = await createDriveFolder(loaded.driveAccessToken, `Trip · ${tripTitle}`, loaded.connection.root_folder_id);
          createdTripFolderId = folderCreated.id;
          stage = 'trip_folder_metadata_persistence';
          const savedFolder = await supabaseRest(auth, 'drive_trip_folders', {method: 'POST', headers: {'Prefer': 'return=minimal'}, body: JSON.stringify({user_id: auth.userId, trip_local_id: tripLocalId, trip_title: tripTitle, folder_id: folderCreated.id})});
          if (!savedFolder.response.ok) {
            const verifiedFolder = await supabaseRest<{folder_id: string}[]>(auth, `drive_trip_folders?user_id=eq.${encodeURIComponent(auth.userId)}&trip_local_id=eq.${encodeURIComponent(tripLocalId)}&select=folder_id&limit=1`);
            if (verifiedFolder.response.ok && verifiedFolder.data?.[0]?.folder_id) {
              parentId = verifiedFolder.data[0].folder_id;
              createdTripFolderId = null;
            } else {
              await deleteDriveObject(loaded.driveAccessToken, folderCreated.id).catch((cleanupError) => logDriveFailure('trip_folder_compensation_delete', cleanupError));
              createdTripFolderId = null;
              throw supabaseFailure(savedFolder, 'DRIVE_FOLDER_DB_WRITE');
            }
          } else {
            parentId = folderCreated.id;
          }
        }
      }

      stage = 'google_upload_session_creation';
      const metadata = JSON.stringify({name: fileName, parents: [parentId]});
      const uploadSession = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {method: 'POST', headers: {Authorization: `Bearer ${loaded.driveAccessToken}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mimeType, 'X-Upload-Content-Length': String(buffer.length)}, body: metadata, signal: AbortSignal.timeout(15_000)});
      if (!uploadSession.ok) throw new Error(`GOOGLE_DRIVE_${uploadSession.status}`);
      const uploadUrl = uploadSession.headers.get('location');
      if (!uploadUrl || new URL(uploadUrl).origin !== 'https://www.googleapis.com') throw new Error('GOOGLE_DRIVE_UPLOAD_SESSION_MISSING');

      stage = 'google_file_upload';
      const upload = await fetch(uploadUrl, {redirect: 'error', method: 'PUT', headers: {'Content-Type': mimeType, 'Content-Length': String(buffer.length)}, body: new Uint8Array(buffer), signal: AbortSignal.timeout(120_000)});
      if (!upload.ok) throw new Error(`GOOGLE_DRIVE_${upload.status}`);
      const driveFile = await upload.json() as {id?: string; name?: string};
      if (!driveFile.id) throw new Error('GOOGLE_DRIVE_FILE_ID_MISSING');
      uploadedDriveFileId = driveFile.id;

      stage = 'media_metadata_persistence';
      const saved = await supabaseRest<DriveMediaRow[]>(auth, 'drive_media', {method: 'POST', headers: {'Prefer': 'return=representation'}, body: JSON.stringify({user_id: auth.userId, trip_local_id: tripLocalId, memory_local_id: memoryLocalId, drive_file_id: driveFile.id, file_name: fileName, mime_type: mimeType, byte_size: buffer.length})});
      if (!saved.response.ok) {
        const verifiedMedia = await supabaseRest<DriveMediaRow[]>(auth, `drive_media?user_id=eq.${encodeURIComponent(auth.userId)}&memory_local_id=eq.${encodeURIComponent(memoryLocalId)}&select=drive_file_id,file_name,mime_type,byte_size&limit=1`);
        if (verifiedMedia.response.ok && verifiedMedia.data?.[0]) {
          res.status(200).json({id: verifiedMedia.data[0].drive_file_id, name: verifiedMedia.data[0].file_name, mimeType: verifiedMedia.data[0].mime_type, byteSize: verifiedMedia.data[0].byte_size, uploaded: true, reused: true});
          return;
        }
        await deleteDriveObject(loaded.driveAccessToken, driveFile.id).catch((cleanupError) => logDriveFailure('media_compensation_delete', cleanupError));
        uploadedDriveFileId = null;
        throw supabaseFailure(saved, 'DRIVE_MEDIA_DB_WRITE');
      }
      createdTripFolderId = null;
      res.status(201).json({id: driveFile.id, name: fileName, mimeType, byteSize: buffer.length, uploaded: true});
    } catch (error) {
      if (loaded && createdTripFolderId) await deleteDriveObject(loaded.driveAccessToken, createdTripFolderId).catch((cleanupError) => logDriveFailure('trip_folder_compensation_delete', cleanupError));
      if (loaded && uploadedDriveFileId) await deleteDriveObject(loaded.driveAccessToken, uploadedDriveFileId).catch((cleanupError) => logDriveFailure('media_compensation_delete', cleanupError));
      logDriveFailure(stage, error);
      const mapped = safeDriveError(error);
      res.status(mapped.statusCode).json({error: mapped.error, status: mapped.status});
    }
  };

  app.post(['/api/drive/files/upload', '/api/drive/upload'], async (req, res, next) => {
    const auth = await authenticateSupabaseRequest(req).catch(() => null);
    if (!auth) {
      res.status(401).json({error: 'Sign in before uploading to Google Drive.', status: 'AUTH_REQUIRED'});
      return;
    }
    res.locals.driveUser = auth;
    next();
  }, reserveDriveUploadSlot, express.raw({type: ['application/octet-stream', 'image/*', 'video/*'], limit: '100mb'}), driveUploadHandler);

  app.get('/api/drive/files/:id', async (req: Request, res: Response) => {
    const auth = await authenticateSupabaseRequest(req).catch(() => null);
    if (!auth) { res.status(401).json({error: 'Sign in before viewing Drive media.', status: 'AUTH_REQUIRED'}); return; }
    try {
      const media = await supabaseRest<DriveMediaRow[]>(auth, `drive_media?user_id=eq.${encodeURIComponent(auth.userId)}&drive_file_id=eq.${encodeURIComponent(req.params.id)}&select=*&limit=1`);
      if (!media.response.ok || !media.data?.[0]) { res.status(404).json({error: 'Drive media was not found for this account.', status: 'NOT_FOUND'}); return; }
      const loaded = await loadDriveConnection(auth);
      await verifyDriveFileMapping(loaded.driveAccessToken, req.params.id, loaded.connection.google_email || '');
      const file = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(req.params.id)}?alt=media`, {headers: {Authorization: `Bearer ${loaded.driveAccessToken}`}, signal: AbortSignal.timeout(60_000)});
      if (!file.ok) throw new Error(`GOOGLE_DRIVE_${file.status}`);
      res.setHeader('Content-Type', media.data[0].mime_type); res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(media.data[0].file_name)}`); res.status(200).send(Buffer.from(await file.arrayBuffer()));
    } catch (error) { const mapped = safeDriveError(error); res.status(mapped.statusCode).json({error: mapped.error, status: mapped.status}); }
  });

  app.get('/api/drive/files', async (req: Request, res: Response) => {
    const auth = await authenticateSupabaseRequest(req).catch(() => null);
    if (!auth) { res.status(401).json({error: 'Sign in before listing Drive media.', status: 'AUTH_REQUIRED'}); return; }
    try {
      const media = await supabaseRest<DriveMediaRow[]>(auth, `drive_media?user_id=eq.${encodeURIComponent(auth.userId)}&select=id,memory_local_id,drive_file_id,file_name,mime_type,byte_size,trip_local_id&order=created_at.desc&limit=500`);
      if (!media.response.ok) throw new Error('DRIVE_MEDIA_DB_READ_FAILED');
      res.json({media: media.data ?? []});
    } catch (error) { const mapped = safeDriveError(error); res.status(mapped.statusCode).json({error: mapped.error, status: mapped.status}); }
  });

  app.delete('/api/drive/files/:id', async (req: Request, res: Response) => {
    const auth = await authenticateSupabaseRequest(req).catch(() => null);
    if (!auth) { res.status(401).json({error: 'Sign in before deleting Drive media.', status: 'AUTH_REQUIRED'}); return; }
    try {
      const media = await supabaseRest<DriveMediaRow[]>(auth, `drive_media?user_id=eq.${encodeURIComponent(auth.userId)}&drive_file_id=eq.${encodeURIComponent(req.params.id)}&select=drive_file_id&limit=1`);
      if (!media.response.ok || !media.data?.[0]) { res.status(404).json({error: 'Drive media was not found for this account.', status: 'NOT_FOUND'}); return; }
      const loaded = await loadDriveConnection(auth);
      await verifyDriveFileMapping(loaded.driveAccessToken, req.params.id, loaded.connection.google_email || '');
      const deleted = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(req.params.id)}`, {method: 'DELETE', headers: {Authorization: `Bearer ${loaded.driveAccessToken}`}, signal: AbortSignal.timeout(20_000)});
      if (!deleted.ok && deleted.status !== 404) throw new Error(`GOOGLE_DRIVE_${deleted.status}`);
      const removed = await supabaseRest(auth, `drive_media?user_id=eq.${encodeURIComponent(auth.userId)}&drive_file_id=eq.${encodeURIComponent(req.params.id)}`, {method: 'DELETE'});
      if (!removed.response.ok) throw new Error('DRIVE_MEDIA_DB_DELETE_FAILED');
      res.status(204).send();
    } catch (error) { const mapped = safeDriveError(error); res.status(mapped.statusCode).json({error: mapped.error, status: mapped.status}); }
  });

  app.delete('/api/drive/connection', async (req: Request, res: Response) => {
    const auth = await authenticateSupabaseRequest(req).catch(() => null);
    if (!auth) { res.status(401).json({error: 'Sign in before disconnecting Google Drive.', status: 'AUTH_REQUIRED'}); return; }
    try {
      const connectionResult = await supabaseRest<DriveConnectionRow[]>(auth, `drive_connections?user_id=eq.${encodeURIComponent(auth.userId)}&select=*&limit=1`);
      if (!connectionResult.response.ok) throw new Error('DRIVE_CONNECTION_DB_READ_FAILED');
      let revoked = false;
      const connection = connectionResult.data?.[0];
      if (connection) {
        try { revoked = await revokeDriveToken(decryptDriveToken(connection.encrypted_refresh_token, auth.userId)); } catch { revoked = false; }
      }
      const removed = await supabaseRest(auth, `drive_connections?user_id=eq.${encodeURIComponent(auth.userId)}`, {method: 'DELETE'});
      if (!removed.response.ok) throw new Error('DRIVE_CONNECTION_DB_DELETE_FAILED');
      res.status(200).json({disconnected: true, revocation: revoked ? 'confirmed' : 'unconfirmed', metadata: 'preserved'});
    } catch (error) {
      const mapped = safeDriveError(error);
      res.status(mapped.statusCode).json({error: mapped.error, status: mapped.status});
    }
  });

  app.post('/api/maps-grounding', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawDestination =
      typeof body.destination === 'string' ? body.destination.trim().slice(0, 120) : '';
    const rawState = typeof body.state === 'string' ? body.state.trim().slice(0, 80) : '';
    const rawQuery = typeof body.query === 'string' ? body.query.trim().slice(0, 220) : '';
    const lat = typeof body.lat === 'number' && Number.isFinite(body.lat) ? body.lat : undefined;
    const lng = typeof body.lng === 'number' && Number.isFinite(body.lng) ? body.lng : undefined;

    if (!rawQuery && !rawDestination) {
      res.status(400).json({
        error: 'Please provide a destination or place search query.',
        status: 'INVALID_ARGUMENT',
      });
      return;
    }

    if (
      (lat !== undefined && (lat < -90 || lat > 90)) ||
      (lng !== undefined && (lng < -180 || lng > 180))
    ) {
      res.status(400).json({
        error: 'Invalid geographic coordinates provided.',
        status: 'INVALID_ARGUMENT',
      });
      return;
    }

    let ai: GroqAI;
    try {
      ai = createAiClient();
    } catch {
      res.status(503).json({
        error:
          'GROQ_API_KEY is not configured on the server. Live AI is unavailable; use the curated map fallback.',
        status: 'UNAVAILABLE',
      });
      return;
    }

    const locationLabel = rawState ? `${rawDestination}, ${rawState}, India` : `${rawDestination}, India`;
    const prompt = rawQuery
      ? rawDestination
        ? `For a traveller exploring ${locationLabel}, answer concisely using Google Maps data: ${rawQuery}. Highlight 3-5 notable verified places with practical visitor context in Markdown bullet points.`
        : `For a traveller exploring India, answer concisely using Google Maps data: ${rawQuery}. Highlight 3-5 notable verified places with practical visitor context in Markdown bullet points.`
      : `Provide a concise, curated Google Maps guide for ${locationLabel}. Highlight 4 must-visit viewpoints, heritage landmarks, or natural spots with brief practical context for travellers in Markdown bullet points.`;

    const hasCoordinates = lat !== undefined && lng !== undefined;

    try {
      const response = await withTimeout(
        ai.models.generateContent({
            model: process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b',
          contents: prompt,
          config: {
            tools: [{googleMaps: {}}],
            ...(hasCoordinates
              ? {
                  toolConfig: {
                    retrievalConfig: {
                      latLng: {
                        latitude: lat,
                        longitude: lng,
                      },
                    },
                  },
                }
              : {}),
          },
        }),
        15_000,
      );

      const candidate = response.candidates?.[0];
      const groundingMetadata = candidate?.groundingMetadata;
      const chunks = Array.isArray(groundingMetadata?.groundingChunks)
        ? groundingMetadata.groundingChunks
        : [];

      const places: GroundingPlacePayload[] = [];
      const seenUris = new Set<string>();

      for (const chunk of chunks) {
        const mapsData = chunk?.maps;
        if (!mapsData) continue;
        const safeUri = sanitizeHttpUrl(mapsData.uri);
        if (!safeUri || seenUris.has(safeUri)) continue;
        seenUris.add(safeUri);

        const rawSnippets = Array.isArray(mapsData.placeAnswerSources?.reviewSnippets)
          ? mapsData.placeAnswerSources.reviewSnippets
          : [];
        const reviewSnippets: GroundingReviewSnippetPayload[] = [];
        for (const snippetItem of rawSnippets) {
          const safeReviewUri = sanitizeHttpUrl(snippetItem?.googleMapsUri);
          const snippetTitle =
            typeof snippetItem?.title === 'string' ? snippetItem.title.trim() : undefined;
          const snippetText =
            typeof snippetItem?.review === 'string' ? snippetItem.review.trim() : undefined;
          if (safeReviewUri || snippetTitle || snippetText) {
            reviewSnippets.push({
              title: snippetTitle,
              uri: safeReviewUri,
              snippet: snippetText,
            });
          }
        }

        places.push({
          title:
            typeof mapsData.title === 'string' && mapsData.title.trim()
              ? mapsData.title.trim()
              : rawDestination || 'Google Maps Place',
          uri: safeUri,
          placeId: typeof mapsData.placeId === 'string' ? mapsData.placeId : undefined,
          reviewSnippets,
        });
      }

      const summary = response.text?.trim() ?? '';
      if (!summary && places.length === 0) {
        res.status(502).json({
          error: 'No grounded Google Maps results were returned for this query.',
          status: 'EMPTY_RESPONSE',
        });
        return;
      }

      res.json({
        summary,
        places,
        widgetContextToken:
          typeof groundingMetadata?.googleMapsWidgetContextToken === 'string'
            ? groundingMetadata.googleMapsWidgetContextToken
            : undefined,
      });
    } catch (err) {
      const mapped = extractGroundingErrorInfo(err);
      res.status(mapped.statusCode).json({
        error: mapped.message,
        status: mapped.statusText,
      });
    }
  });

  async function fetchWikipediaBrief(
    placeName: string,
    address: string,
  ): Promise<{overview: string; source?: {title: string; uri: string}} | null> {
    const cleanedCore = placeName
      .replace(/\b(entry|gate|exit|parking|ticket\s*counter|darshan\s*line|checkpoint)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    const addressParts = address
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 2 && !/^\d{5,6}$/.test(part) && part.toLowerCase() !== 'india');
    const cityHint = addressParts.slice(-3, -1).join(' ') || addressParts[0] || '';

    const candidates = Array.from(
      new Set(
        [
          cleanedCore,
          cleanedCore && cityHint ? `${cleanedCore} ${cityHint}`.trim() : '',
          placeName,
        ].filter((q) => q.length >= 3),
      ),
    );

    const headers = {
      'User-Agent': 'AevyraTravelExplorer/1.0 (https://aevyra.app)',
      Accept: 'application/json',
    };

    for (const query of candidates) {
      try {
        const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          query,
        )}&srlimit=6&format=json`;
        const searchRes = await fetch(searchUrl, {
          headers,
          signal: AbortSignal.timeout(3500),
        });
        if (!searchRes.ok) continue;

        const searchJson = (await searchRes.json()) as {
          query?: {search?: Array<{title?: string; snippet?: string}>};
        };
        const hits = searchJson.query?.search ?? [];
        const coreTokens = cleanedCore
          .toLowerCase()
          .split(/\s+/)
          .filter((t) => t.length >= 3);
        const scoredHits = hits
          .filter((h): h is {title: string; snippet?: string} => typeof h.title === 'string')
          .map((h) => {
            const lowerTitle = h.title.toLowerCase();
            if (
              lowerTitle.includes('(disambiguation)') ||
              lowerTitle.startsWith('list of ')
            ) {
              return {hit: h, score: -100};
            }
            const tokenMatches = coreTokens.filter((tok) => lowerTitle.includes(tok)).length;
            const disputePenalty =
              lowerTitle.includes('dispute') || lowerTitle.includes('controversy') ? 5 : 0;
            return {hit: h, score: tokenMatches * 10 - disputePenalty};
          })
          .sort((a, b) => b.score - a.score);
        const picked =
          scoredHits[0]?.score > 0
            ? scoredHits[0].hit
            : scoredHits.find((s) => s.score >= 0)?.hit;

        if (!picked?.title) continue;

        const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
          picked.title.replace(/ /g, '_'),
        )}`;
        const summaryRes = await fetch(summaryUrl, {
          headers,
          signal: AbortSignal.timeout(3500),
        });
        if (!summaryRes.ok) continue;

        const summaryJson = (await summaryRes.json()) as {
          title?: string;
          extract?: string;
          type?: string;
          content_urls?: {desktop?: {page?: string}};
        };

        if (summaryJson.type === 'disambiguation' || !summaryJson.extract) continue;

        const sentences = summaryJson.extract
          .replace(/\s+/g, ' ')
          .trim()
          .match(/[^.!?]+[.!?]+/g);
        const overview = (sentences ? sentences.slice(0, 3).join(' ') : summaryJson.extract).trim();
        if (!overview) continue;

        const pageUri = sanitizeHttpUrl(summaryJson.content_urls?.desktop?.page);
        return {
          overview,
          source: pageUri
            ? {
                title: `${summaryJson.title ?? picked.title} — Wikipedia`,
                uri: pageUri,
              }
            : undefined,
        };
      } catch {
        // Continue to next candidate
      }
    }

    return null;
  }

  function buildFallbackPlaceGuidance(params: {
    placeName: string;
    address: string;
    category: string;
    openingHours: string[];
    todayDateLabel: string;
    monthName: string;
  }): {overview: string; timings: string; eventsNow: string} {
    const {placeName, address, category, openingHours, todayDateLabel, monthName} = params;
    const combined = `${placeName} ${category}`.toLowerCase();

    const todayWeekday = new Date().toLocaleDateString('en-US', {
      weekday: 'long',
      timeZone: 'Asia/Kolkata',
    });
    const todayHoursLine =
      openingHours.find((line) => line.toLowerCase().startsWith(todayWeekday.toLowerCase())) ??
      openingHours[0];

    const isSacred =
      /\b(temple|mandir|masjid|mosque|church|gurudwara|shrine|dham|ashram|ghat|math|monastery|stupa|cathedral|basilica)\b/i.test(
        combined,
      );
    const isHeritage =
      /\b(fort|palace|mahal|museum|monument|tomb|archaeological|caves|stepwell|memorial|heritage|historical)\b/i.test(
        combined,
      );
    const isWildlifeOrNature =
      /\b(park|sanctuary|reserve|waterfall|lake|peak|viewpoint|hill|valley|garden|botanical|beach)\b/i.test(
        combined,
      );
    const isMarketOrBazaar = /\b(market|bazaar|chowk|mall|plaza|shopping)\b/i.test(combined);
    const isDining = /\b(restaurant|cafe|café|dhaba|bakery|sweet|dining)\b/i.test(combined);

    const locationShort = address && address !== 'India' ? address : 'India';

    const overview = isSacred
      ? `${placeName} (${locationShort}) is a revered spiritual landmark drawing devotees and cultural travellers. Visitors typically experience traditional architecture, sacred sanctums, and serene devotional surroundings throughout the day.`
      : isHeritage
        ? `${placeName} (${locationShort}) is a notable heritage landmark reflecting regional Indian architecture and history. Travellers visit for its sculpted stonework, panoramic grounds, and cultural storytelling.`
        : isWildlifeOrNature
          ? `${placeName} (${locationShort}) is a scenic natural attraction popular for outdoor sightseeing, photography, and local exploration.`
          : `${placeName} (${locationShort}) is a notable destination in India for local sightseeing, culture, and regional experiences.`;

    let timings: string;
    if (todayHoursLine) {
      timings = `Listed hours (${todayHoursLine}). Check local entry gates or official signage on arrival for any break intervals or ticket cutoffs.`;
    } else if (isSacred) {
      timings =
        'Typical temple/shrine visiting & darshan schedule runs in morning and evening sessions (around 6:30 AM – 12:00 PM and 4:00 PM – 9:30 PM, with brief midday aarti/bhog intervals). Carry valid ID and check the official shrine desk for aarti slot passes.';
    } else if (isHeritage) {
      timings =
        'Typical heritage monument & museum visiting hours are around 9:00 AM – 5:30 PM (or sunrise to sunset for open complexes; some state museums close on Mondays or national holidays).';
    } else if (isWildlifeOrNature) {
      timings =
        'Best visited during daylight hours between 6:30 AM and 5:30 PM. For safaris or guided zones, morning (6:00–9:30 AM) and late-afternoon entry slots are standard.';
    } else if (isMarketOrBazaar) {
      timings =
        'Most shops and stalls stay active from ~10:30 AM to 9:30 PM, with peak street atmosphere between 5:00 PM and 9:00 PM.';
    } else if (isDining) {
      timings =
        'Typically open from late morning through dinner hours (~11:00 AM – 10:30 PM); verify table availability during evening peak hours.';
    } else {
      timings =
        'Best explored during standard daytime sightseeing hours (~8:00 AM – 6:30 PM). Confirm local entry gates and holiday schedules before arrival.';
    }

    let eventsNow: string;
    if (isSacred) {
      eventsNow = `Daily morning & evening aarti/prayer rituals take place every day as of ${todayDateLabel}. During ${monthName} winter travel season, morning and evening darshan queues are busier—arrive early for smoother entry.`;
    } else if (isHeritage) {
      eventsNow = `Regular daily sightseeing is open for ${todayDateLabel} (${monthName} winter season offers pleasant daytime walking weather; many major forts and palaces also host evening illumination or sound-and-light shows after dusk).`;
    } else if (isWildlifeOrNature) {
      eventsNow = `${monthName} winter travel season offers crisp daytime visibility and active morning sightseeing as of ${todayDateLabel}. Carry a light layer for early-morning or sunset visits.`;
    } else {
      eventsNow = `Regular visitor access is active for ${todayDateLabel} during India's ${monthName} peak travel season. Expect livelier evening crowds around weekends and popular local spots.`;
    }

    return {overview, timings, eventsNow};
  }

  app.post('/api/place-live-brief', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlaceName =
      typeof body.placeName === 'string' ? body.placeName.trim().slice(0, 140) : '';
    const rawAddress =
      typeof body.address === 'string' ? body.address.trim().slice(0, 220) : '';
    const rawCategory =
      typeof body.category === 'string' ? body.category.trim().slice(0, 80) : '';
    const openingHours = Array.isArray(body.openingHours)
      ? body.openingHours
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, 7)
      : [];

    if (!rawPlaceName) {
      res.status(400).json({
        error: 'Please provide a place name.',
        status: 'INVALID_ARGUMENT',
      });
      return;
    }

    const now = new Date();
    const todayDateLabel = now.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    });
    const monthName = now.toLocaleDateString('en-IN', {
      month: 'long',
      timeZone: 'Asia/Kolkata',
    });

    try {
      const ai = createAiClient();
      const locationDesc = rawAddress ? `${rawPlaceName} (${rawAddress})` : `${rawPlaceName}, India`;
      const prompt = [
        `Today is ${todayDateLabel}. Provide concise, accurate travel information for ${locationDesc}.`,
        `Reply using EXACTLY these three labeled sections in plain text (no Markdown headings or asterisks):`,
        `OVERVIEW: 2-3 informative sentences covering what the place is, its cultural/historical/scenic importance, and key visitor highlights.`,
        `TIMINGS: Exact visiting hours, darshan/aarti/entry timings, or best daily visiting schedule.`,
        `EVENTS_NOW: Any festivals, special events, exhibitions, rituals, or seasonal visitor advisories happening around ${todayDateLabel} (or note that regular daily visiting hours are active if no special festival is ongoing).`,
      ].join('\n');

      const response = await withTimeout(
        ai.models.generateContent({
            model: process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b',
          contents: prompt,
          config: {
            tools: [{googleSearch: {}}],
          },
        }),
        15_000,
      );

      const rawText = (response.text ?? '').replace(/\*\*/g, '').trim();
      const extractSection = (label: string, nextLabels: string[]): string => {
        const nextPattern = nextLabels.length > 0 ? `(?=${nextLabels.join(':|')}:|$)` : '$';
        const regex = new RegExp(`${label}:\\s*([\\s\\S]*?)${nextPattern}`, 'i');
        const match = rawText.match(regex);
        return match?.[1]?.replace(/\s+/g, ' ').trim() ?? '';
      };

      const overview =
        extractSection('OVERVIEW', ['TIMINGS', 'EVENTS_NOW']) ||
        rawText.split('\n')[0]?.trim() ||
        '';
      const timings = extractSection('TIMINGS', ['EVENTS_NOW']);
      const eventsNow = extractSection('EVENTS_NOW', []);

      const chunks = Array.isArray(response.candidates?.[0]?.groundingMetadata?.groundingChunks)
        ? response.candidates[0].groundingMetadata.groundingChunks
        : [];
      const sources: Array<{title: string; uri: string}> = [];
      const seen = new Set<string>();

      for (const chunk of chunks) {
        const web = chunk?.web;
        if (!web) continue;
        const safeUri = sanitizeHttpUrl(web.uri);
        if (!safeUri || seen.has(safeUri)) continue;
        seen.add(safeUri);
        sources.push({
          title:
            typeof web.title === 'string' && web.title.trim()
              ? web.title.trim()
              : 'Web Source',
          uri: safeUri,
        });
        if (sources.length >= 4) break;
      }

      if (overview || timings || eventsNow) {
        res.json({
          overview,
          timings,
          eventsNow,
          sources,
        });
        return;
      }
    } catch {
      // Fall through cleanly to Wikipedia + contextual India travel brief fallback
    }

    const [wikiResult, guidance] = await Promise.all([
      fetchWikipediaBrief(rawPlaceName, rawAddress),
      Promise.resolve(
        buildFallbackPlaceGuidance({
          placeName: rawPlaceName,
          address: rawAddress,
          category: rawCategory,
          openingHours,
          todayDateLabel,
          monthName,
        }),
      ),
    ]);

    res.json({
      overview: wikiResult?.overview || guidance.overview,
      timings: guidance.timings,
      eventsNow: guidance.eventsNow,
      sources: wikiResult?.source ? [wikiResult.source] : [],
      fallback: true,
    });
  });

  app.post('/api/place-intelligence', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawPlaceName =
      typeof body.placeName === 'string' ? body.placeName.trim().slice(0, 140) : '';
    const rawAddress =
      typeof body.address === 'string' ? body.address.trim().slice(0, 220) : '';
    const rawCategory =
      typeof body.category === 'string' ? body.category.trim().slice(0, 80) : '';
    const rawState =
      typeof body.state === 'string' ? body.state.trim().slice(0, 80) : '';

    if (!rawPlaceName) {
      res.status(400).json({
        error: 'Please provide a place name.',
        status: 'INVALID_ARGUMENT',
      });
      return;
    }

    const fetchedAt = new Date().toISOString();
    const wikiPromise = fetchWikipediaBrief(rawPlaceName, rawAddress);

    let ai: GroqAI | null = null;
    let aiStatus: 'available' | 'quota_exceeded' | 'unavailable' | 'error' = 'unavailable';
    let aiError: string | undefined;

    try {
      ai = createAiClient();
    } catch {
      ai = null;
      aiStatus = 'unavailable';
      aiError =
        'AI editorial intelligence is unavailable because GROQ_API_KEY is not configured.';
    }

    let aiEditorial: Record<string, unknown> | null = null;

    if (ai) {
      const locationLabel = [rawPlaceName, rawState, rawAddress, 'India']
        .filter(Boolean)
        .join(', ');
      const prompt = [
        `You are an accurate India travel research assistant for ${locationLabel} (category: ${rawCategory || 'Destination'}).`,
        `Return strict JSON only (no markdown fences) with these keys:`,
        `- historicalSignificance (string, 2 sentences on heritage/cultural importance)`,
        `- whySpecial (string, 2 sentences on what makes this place distinctive)`,
        `- thingsToDo (array of 3-4 concise activity strings)`,
        `- photographyOpportunities (string, best spots & lighting tips)`,
        `- localCulture (string, regional traditions, etiquette, festivals)`,
        `- travelTips (array of 3 concise practical traveller tips)`,
        `- safetyConsiderations (string, terrain/crowd/weather/scam cautions)`,
        `- recommendedVisitDuration (string, e.g. "2 – 3 hours")`,
        `- bestSeason (string, e.g. "October – March")`,
        `- bestTimeOfDay (string, e.g. "Early morning 6:30 – 9:00 AM")`,
        `- advanceBookingGuidance (string, honest guidance without inventing fake live URLs)`,
        `- permitGuidance (string, e.g. Inner Line Permit / Protected Area note if applicable, otherwise "No special travel permit typically required; verify local checkpoints")`,
        `- visitorRestrictions (string, dress code, photography/drone, footwear, or bag restrictions if relevant)`,
        `- entryFeeGuidance (string, general guidance while advising travellers to verify current ASI/local ticket counters)`,
        `- suitableTravellers (array of 3-4 labels e.g. "History Enthusiasts", "Families", "Photographers")`,
        `- supportedTransportOptions (array of realistic Indian transport modes to reach this place, e.g. "Intercity Train + Local Auto/Cab", "State/Private Bus", "Highway Car")`,
        `Never invent exact phone numbers, fake ticket prices if unsure, or unverified current events.`,
      ].join('\n');

      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b',
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
            },
          }),
          15_000,
        );
        const rawText = (response.text ?? '').trim();
        const cleanedJson = rawText
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        if (cleanedJson) {
          const parsed = JSON.parse(cleanedJson) as Record<string, unknown>;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            aiEditorial = parsed;
            aiStatus = 'available';
          } else {
            aiStatus = 'error';
            aiError = 'AI editorial service returned an unexpected format.';
          }
        } else {
          aiStatus = 'error';
          aiError = 'AI editorial service returned an empty response.';
        }
      } catch (err: unknown) {
        const mapped = extractGroundingErrorInfo(err);
        aiStatus = mapped.statusCode === 429 ? 'quota_exceeded' : 'error';
        aiError = mapped.message;
      }
    }

    const wikiResult = await wikiPromise;

    res.json({
      aiStatus,
      aiError,
      fetchedAt,
      wikipedia: wikiResult
        ? {
            summary: wikiResult.overview,
            title: wikiResult.source?.title,
            uri: wikiResult.source?.uri,
          }
        : null,
      aiEditorial,
    });
  });

  app.use('/api', (_req, res) => { res.status(404).json({error: 'Unknown API route.'}); });
  app.use('/api', (error: {status?: number}, _req: Request, res: Response, _next: express.NextFunction) => {
    const status = error.status === 413 ? 413 : error.status === 400 ? 400 : 500;
    res.status(status).json({error: status === 413 ? 'Request too large.' : status === 400 ? 'Check the request format.' : 'Request failed. Please retry.'});
  });

  if (!IS_PRODUCTION) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true, host: '127.0.0.1', allowedHosts: ['localhost', '127.0.0.1']},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(PROJECT_ROOT, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const listener = app.listen(PORT, listenHost(IS_PRODUCTION), () => {
    const address = listener.address();
    if (address && typeof address !== 'string') console.log(`Aevyra server listening on ${IS_PRODUCTION ? '0.0.0.0' : '127.0.0.1'}:${address.port}`);
  });
}

void startServer();
