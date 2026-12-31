import {createCipheriv, createDecipheriv, randomBytes} from 'node:crypto';
import {chmod, open, readFile, unlink, type FileHandle} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const KEY_HEX_PATTERN = /^[0-9a-fA-F]{64}$/;
const TOKEN_IV_BYTES = 12;
const TOKEN_TAG_BYTES = 16;
const PAGE_SIZE = 1000;
const MAX_CONNECTION_ROWS = 1_000_000;
const DEFAULT_LOCK_FILE = path.join(os.tmpdir(), 'aevyra-drive-token-key-rotation.lock');

export interface DriveConnectionTokenRow {
  id: string;
  user_id: string;
  encrypted_refresh_token: string;
  encrypted_access_token: string | null;
}

export interface SupabaseConfig {
  url: string;
  key: string;
}

interface ConnectionPage {
  rows: DriveConnectionTokenRow[];
  start: number;
  end: number;
  total: number;
}

interface RotationPlan {
  row: DriveConnectionTokenRow;
  state: 'needs_rotation' | 'already_rotated';
  nextRefreshToken: string | null;
  nextAccessToken: string | null;
}

function requireHexKey(value: string, name: string): Buffer {
  if (!KEY_HEX_PATTERN.test(value)) throw new Error(`${name}_INVALID`);
  return Buffer.from(value, 'hex');
}

export function generateReplacementKeyHex(): string {
  return randomBytes(32).toString('hex');
}

export function encryptDriveTokenWithKey(value: string, userId: string, key: Buffer): string {
  if (key.length !== 32) throw new Error('DRIVE_TOKEN_KEY_INVALID_LENGTH');
  const iv = randomBytes(TOKEN_IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(userId, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
}

export function decryptDriveTokenWithKey(value: string, userId: string, key: Buffer): string {
  if (key.length !== 32) throw new Error('DRIVE_TOKEN_KEY_INVALID_LENGTH');
  const parts = value.split('.');
  if (parts.length !== 3) throw new Error('INVALID_ENCRYPTED_DRIVE_TOKEN');
  const [iv, authTag, encrypted] = parts.map((part) => Buffer.from(part, 'base64url'));
  if (iv.length !== TOKEN_IV_BYTES || authTag.length !== TOKEN_TAG_BYTES || encrypted.length === 0) {
    throw new Error('INVALID_ENCRYPTED_DRIVE_TOKEN');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(userId, 'utf8'));
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

export function reencryptDriveToken(value: string, userId: string, oldKey: Buffer, nextKey: Buffer): string {
  return encryptDriveTokenWithKey(decryptDriveTokenWithKey(value, userId, oldKey), userId, nextKey);
}

export function assertDistinctRotationKeys(oldKey: Buffer, nextKey: Buffer): void {
  if (oldKey.equals(nextKey)) throw new Error('CURRENT_AND_REPLACEMENT_KEYS_IDENTICAL');
}

function readRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name}_MISSING`);
  return value;
}

async function readKeyFile(filePath: string): Promise<Buffer> {
  const value = (await readFile(filePath, 'utf8')).trim();
  return requireHexKey(value, 'NEXT_DRIVE_TOKEN_KEY');
}

function getSupabaseConfig(): SupabaseConfig {
  const url = readRequiredEnv('VITE_SUPABASE_URL').replace(/\/$/, '');
  const key = readRequiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  return {url, key};
}

async function supabaseRequest(config: SupabaseConfig, resource: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(`${config.url}/rest/v1/${resource}`, {
    ...init,
    headers: {
      apikey: config.key,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
    signal: init.signal || AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    await response.text();
    throw new Error(`SUPABASE_HTTP_${response.status}`);
  }
  return response;
}

function parseContentRange(response: Response, offset: number, rowCount: number): {start: number; end: number; total: number} {
  const raw = response.headers.get('content-range')?.trim() || '';
  const match = raw.match(/^(\*|(\d+)-(\d+))\/(\d+)$/);
  if (!match) throw new Error('SUPABASE_CONTENT_RANGE_REQUIRED');
  const total = Number(match[4]);
  if (!Number.isSafeInteger(total) || total < 0 || total > MAX_CONNECTION_ROWS) throw new Error('SUPABASE_CONNECTION_TOTAL_INVALID');
  if (match[1] === '*') {
    if (rowCount !== 0 || offset !== total) throw new Error('SUPABASE_CONTENT_RANGE_MISMATCH');
    return {start: offset, end: offset - 1, total};
  }
  const start = Number(match[2]);
  const end = Number(match[3]);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start !== offset || end < start || end - start + 1 !== rowCount || end >= total) {
    throw new Error('SUPABASE_CONTENT_RANGE_MISMATCH');
  }
  return {start, end, total};
}

async function readConnectionPage(config: SupabaseConfig, offset: number): Promise<ConnectionPage> {
  const query = new URLSearchParams({
    select: 'id,user_id,encrypted_refresh_token,encrypted_access_token',
    order: 'id.asc',
    limit: String(PAGE_SIZE),
    offset: String(offset),
  });
  const response = await supabaseRequest(config, `drive_connections?${query.toString()}`, {headers: {Prefer: 'count=exact'}});
  const parsed: unknown = await response.json();
  if (!Array.isArray(parsed)) throw new Error('SUPABASE_CONNECTION_ROWS_INVALID');
  const rows = parsed.map((row) => {
    if (!row || typeof row !== 'object') throw new Error('SUPABASE_CONNECTION_ROW_INVALID');
    const value = row as Record<string, unknown>;
    if (typeof value.id !== 'string' || typeof value.user_id !== 'string' || typeof value.encrypted_refresh_token !== 'string' || (value.encrypted_access_token !== null && typeof value.encrypted_access_token !== 'string')) {
      throw new Error('SUPABASE_CONNECTION_ROW_INVALID');
    }
    return {
      id: value.id,
      user_id: value.user_id,
      encrypted_refresh_token: value.encrypted_refresh_token,
      encrypted_access_token: value.encrypted_access_token,
    };
  });
  const range = parseContentRange(response, offset, rows.length);
  return {...range, rows};
}

export async function readAllConnections(config: SupabaseConfig): Promise<DriveConnectionTokenRow[]> {
  const rows: DriveConnectionTokenRow[] = [];
  let offset = 0;
  let expectedTotal: number | undefined;
  let previousId: string | undefined;
  while (true) {
    const page = await readConnectionPage(config, offset);
    if (expectedTotal === undefined) expectedTotal = page.total;
    if (page.total !== expectedTotal || page.start !== offset) throw new Error('SUPABASE_CONNECTION_TOTAL_CHANGED');
    for (const row of page.rows) {
      if (previousId !== undefined && row.id <= previousId) throw new Error('SUPABASE_CONNECTION_ORDER_UNSTABLE');
      previousId = row.id;
      rows.push(row);
    }
    offset += page.rows.length;
    if (offset === expectedTotal) return rows;
    if (page.rows.length === 0 || offset > expectedTotal) throw new Error('SUPABASE_CONNECTION_COVERAGE_INCOMPLETE');
  }
}

function tryDecrypt(value: string, userId: string, key: Buffer): {ok: true; value: string} | {ok: false} {
  try {
    return {ok: true, value: decryptDriveTokenWithKey(value, userId, key)};
  } catch {
    return {ok: false};
  }
}

function verifyReplacementCiphertext(ciphertext: string, plaintext: string, userId: string, nextKey: Buffer): void {
  const recovered = decryptDriveTokenWithKey(ciphertext, userId, nextKey);
  if (recovered !== plaintext) throw new Error('REPLACEMENT_CIPHERTEXT_VERIFICATION_FAILED');
}

export function prepareRotationPlan(row: DriveConnectionTokenRow, oldKey: Buffer, nextKey: Buffer): RotationPlan {
  const oldRefresh = tryDecrypt(row.encrypted_refresh_token, row.user_id, oldKey);
  if (oldRefresh.ok) {
    let oldAccessPlaintext: string | null = null;
    if (row.encrypted_access_token !== null) {
      const oldAccess = tryDecrypt(row.encrypted_access_token, row.user_id, oldKey);
      if (!oldAccess.ok) throw new Error('DRIVE_ACCESS_TOKEN_DECRYPTION_FAILED');
      oldAccessPlaintext = oldAccess.value;
    }
    const nextRefreshToken = encryptDriveTokenWithKey(oldRefresh.value, row.user_id, nextKey);
    const nextAccessToken = oldAccessPlaintext === null ? null : encryptDriveTokenWithKey(oldAccessPlaintext, row.user_id, nextKey);
    verifyReplacementCiphertext(nextRefreshToken, oldRefresh.value, row.user_id, nextKey);
    if (oldAccessPlaintext !== null && nextAccessToken !== null) verifyReplacementCiphertext(nextAccessToken, oldAccessPlaintext, row.user_id, nextKey);
    return {row, state: 'needs_rotation', nextRefreshToken, nextAccessToken};
  }

  const nextRefresh = tryDecrypt(row.encrypted_refresh_token, row.user_id, nextKey);
  const nextAccess = row.encrypted_access_token === null ? null : tryDecrypt(row.encrypted_access_token, row.user_id, nextKey);
  if (!nextRefresh.ok || (row.encrypted_access_token !== null && !nextAccess?.ok)) throw new Error('DRIVE_TOKEN_DECRYPTION_FAILED');
  if (row.encrypted_access_token !== null && nextAccess !== null && nextAccess.ok === false) throw new Error('DRIVE_ACCESS_TOKEN_DECRYPTION_FAILED');
  return {row, state: 'already_rotated', nextRefreshToken: null, nextAccessToken: null};
}

function rowFilter(row: DriveConnectionTokenRow): string {
  const accessFilter = row.encrypted_access_token === null
    ? 'encrypted_access_token=is.null'
    : `encrypted_access_token=eq.${encodeURIComponent(row.encrypted_access_token)}`;
  return `id=eq.${encodeURIComponent(row.id)}&user_id=eq.${encodeURIComponent(row.user_id)}&encrypted_refresh_token=eq.${encodeURIComponent(row.encrypted_refresh_token)}&${accessFilter}`;
}

async function verifyPersistedReplacement(config: SupabaseConfig, row: DriveConnectionTokenRow, nextKey: Buffer): Promise<boolean> {
  const query = new URLSearchParams({select: 'user_id,encrypted_refresh_token,encrypted_access_token', id: `eq.${row.id}`, user_id: `eq.${row.user_id}`});
  const response = await supabaseRequest(config, `drive_connections?${query.toString()}`);
  const parsed: unknown = await response.json();
  if (!Array.isArray(parsed) || parsed.length !== 1) return false;
  const value = parsed[0] as Record<string, unknown>;
  if (value.user_id !== row.user_id || typeof value.encrypted_refresh_token !== 'string' || (value.encrypted_access_token !== null && typeof value.encrypted_access_token !== 'string')) return false;
  const refresh = tryDecrypt(value.encrypted_refresh_token, row.user_id, nextKey);
  const access = value.encrypted_access_token === null ? null : tryDecrypt(value.encrypted_access_token, row.user_id, nextKey);
  return refresh.ok && (value.encrypted_access_token === null || access?.ok === true);
}

export async function updateConnection(config: SupabaseConfig, plan: RotationPlan, nextKey: Buffer): Promise<'rotated' | 'already_rotated'> {
  if (plan.state === 'already_rotated') return 'already_rotated';
  const response = await supabaseRequest(config, `drive_connections?${rowFilter(plan.row)}`, {
    method: 'PATCH',
    headers: {Prefer: 'return=minimal'},
    body: JSON.stringify({
      encrypted_refresh_token: plan.nextRefreshToken,
      encrypted_access_token: plan.nextAccessToken,
      updated_at: new Date().toISOString(),
    }),
  });
  await response.text();
  if (await verifyPersistedReplacement(config, plan.row, nextKey)) return 'rotated';

  // A concurrent or previously completed run may have changed this row after
  // preflight. Treat a verified next-key row as resumable; otherwise fail safe.
  if (response.status === 204 || response.status === 200) throw new Error('CONCURRENT_CONNECTION_CHANGE');
  throw new Error('DRIVE_CONNECTION_UPDATE_FAILED');
}

export async function acquireLock(lockPath: string): Promise<() => Promise<void>> {
  let handle: FileHandle | undefined;
  let created = false;
  try {
    handle = await open(lockPath, 'wx', 0o600);
    created = true;
    await handle.writeFile(`pid=${process.pid}\nstarted=${new Date().toISOString()}\n`);
  } catch {
    await handle?.close().catch(() => undefined);
    if (created) await unlink(lockPath).catch(() => undefined);
    throw new Error('ROTATION_LOCK_UNAVAILABLE');
  }
  return async () => {
    await handle.close().catch(() => undefined);
    await unlink(lockPath).catch(() => undefined);
  };
}

export function verifyReplacementOnlyRows(rows: DriveConnectionTokenRow[], nextKey: Buffer): number {
  for (const row of rows) {
    try {
      decryptDriveTokenWithKey(row.encrypted_refresh_token, row.user_id, nextKey);
      if (row.encrypted_access_token !== null) decryptDriveTokenWithKey(row.encrypted_access_token, row.user_id, nextKey);
    } catch {
      throw new Error('STRICT_REPLACEMENT_VERIFICATION_FAILED');
    }
  }
  return rows.length;
}

export async function verifyReplacementOnlyConnections(config: SupabaseConfig, nextKey: Buffer): Promise<number> {
  return verifyReplacementOnlyRows(await readAllConnections(config), nextKey);
}

async function generateKeyFile(outputPath: string): Promise<void> {
  const handle = await open(outputPath, 'wx', 0o600);
  try {
    await handle.writeFile(`${generateReplacementKeyHex()}\n`, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  await chmod(outputPath, 0o600).catch(() => undefined);
  console.log(`Generated replacement key file: ${path.resolve(outputPath)}`);
}

function getArgument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function hasArgument(name: string): boolean {
  return process.argv.includes(name);
}

async function runRotation(mode: 'dry-run' | 'rotate' | 'strict-replacement-verify'): Promise<void> {
  if (!hasArgument('--maintenance-confirmed')) throw new Error('MAINTENANCE_CONFIRMATION_REQUIRED');
  const nextKeyPath = getArgument('--next-key-file');
  if (!nextKeyPath) throw new Error('NEXT_KEY_FILE_REQUIRED');
  const lockPath = path.resolve(getArgument('--lock-file') || DEFAULT_LOCK_FILE);
  const releaseLock = await acquireLock(lockPath);
  try {
    const config = getSupabaseConfig();
    const nextKey = await readKeyFile(path.resolve(nextKeyPath));
    const rows = await readAllConnections(config);
    if (mode === 'strict-replacement-verify') {
      const verified = verifyReplacementOnlyRows(rows, nextKey);
      console.log(`strict replacement verification complete: rows=${verified} decryptable=${verified}`);
      return;
    }
    const oldKey = requireHexKey(readRequiredEnv('DRIVE_TOKEN_ENCRYPTION_KEY'), 'CURRENT_DRIVE_TOKEN_KEY');
    assertDistinctRotationKeys(oldKey, nextKey);
    const plans = rows.map((row) => prepareRotationPlan(row, oldKey, nextKey));
    const needsRotation = plans.filter((plan) => plan.state === 'needs_rotation').length;
    let rotated = 0;
    let alreadyRotated = plans.length - needsRotation;
    if (mode === 'rotate') {
      for (const plan of plans) {
        const result = await updateConnection(config, plan, nextKey);
        if (result === 'rotated') rotated += 1;
        else alreadyRotated += plan.state === 'needs_rotation' ? 1 : 0;
      }
    }
    console.log(`${mode} complete: rows=${rows.length} decryptable=${rows.length} needsRotation=${needsRotation} rotated=${rotated} alreadyRotated=${alreadyRotated}`);
  } finally {
    await releaseLock();
  }
}

export async function runRotationCli(): Promise<void> {
  if (hasArgument('--generate-key')) {
    const outputPath = getArgument('--output');
    if (!outputPath) throw new Error('KEY_OUTPUT_PATH_REQUIRED');
    await generateKeyFile(path.resolve(outputPath));
    return;
  }
  const dryRun = hasArgument('--dry-run');
  const rotate = hasArgument('--rotate');
  const strict = hasArgument('--strict-replacement-verify');
  if (Number(dryRun) + Number(rotate) + Number(strict) !== 1) throw new Error('SELECT_EXACTLY_ONE_ROTATION_MODE');
  await runRotation(strict ? 'strict-replacement-verify' : dryRun ? 'dry-run' : 'rotate');
}
