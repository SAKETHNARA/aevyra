import test from 'node:test';
import assert from 'node:assert/strict';
import {access, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
  acquireLock,
  assertDistinctRotationKeys,
  decryptDriveTokenWithKey,
  encryptDriveTokenWithKey,
  generateReplacementKeyHex,
  prepareRotationPlan,
  readAllConnections,
  reencryptDriveToken,
  updateConnection,
  verifyReplacementOnlyConnections,
  verifyReplacementOnlyRows,
  type DriveConnectionTokenRow,
  type SupabaseConfig,
} from '../../scripts/rotate-drive-token-key';

const oldKey = Buffer.from('11'.repeat(32), 'hex');
const nextKey = Buffer.from('22'.repeat(32), 'hex');
const config: SupabaseConfig = {url: 'https://synthetic.supabase.local', key: 'synthetic-server-key'};

function row(id: string, userId: string, refresh: string, access: string | null): DriveConnectionTokenRow {
  return {id, user_id: userId, encrypted_refresh_token: refresh, encrypted_access_token: access};
}

function response(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(status === 204 ? null : typeof body === 'string' ? body : JSON.stringify(body), {status, headers});
}

async function withFetch(mock: typeof fetch, action: () => Promise<void>): Promise<void> {
  const previous = globalThis.fetch;
  globalThis.fetch = mock;
  try {
    await action();
  } finally {
    globalThis.fetch = previous;
  }
}

test('Drive token rotation preserves AES-GCM format and user-bound AAD', () => {
  const oldKey = Buffer.from('11'.repeat(32), 'hex');
  const nextKey = Buffer.from('22'.repeat(32), 'hex');
  const userId = '00000000-0000-0000-0000-000000000001';
  const token = 'synthetic-refresh-token-for-test';
  const encrypted = encryptDriveTokenWithKey(token, userId, oldKey);
  assert.equal(encrypted.split('.').length, 3);
  assert.equal(decryptDriveTokenWithKey(encrypted, userId, oldKey), token);
  assert.throws(() => decryptDriveTokenWithKey(encrypted, '00000000-0000-0000-0000-000000000002', oldKey));
  assert.throws(() => decryptDriveTokenWithKey(encrypted, userId, nextKey));

  const rotated = reencryptDriveToken(encrypted, userId, oldKey, nextKey);
  assert.notEqual(rotated, encrypted);
  assert.equal(decryptDriveTokenWithKey(rotated, userId, nextKey), token);
  assert.throws(() => decryptDriveTokenWithKey(rotated, userId, oldKey));
});

test('Drive replacement key generation is 256-bit hexadecimal material', () => {
  const key = generateReplacementKeyHex();
  assert.match(key, /^[0-9a-f]{64}$/);
});

test('normal rotation rejects identical original and replacement keys', () => {
  assert.throws(() => assertDistinctRotationKeys(oldKey, oldKey), /CURRENT_AND_REPLACEMENT_KEYS_IDENTICAL/);
  assert.doesNotThrow(() => assertDistinctRotationKeys(oldKey, nextKey));
});

test('PostgREST pagination follows Content-Range despite a lower server page cap', async () => {
  const total = 2_505;
  const calls: Array<{offset: number; limit: string; prefer: string | null}> = [];
  await withFetch(async (input, init) => {
    const url = new URL(String(input));
    const offset = Number(url.searchParams.get('offset'));
    const limit = url.searchParams.get('limit') ?? '';
    calls.push({offset, limit, prefer: new Headers(init?.headers).get('Prefer')});
    const pageSize = Math.min(100, total - offset);
    const rows = Array.from({length: Math.max(0, pageSize)}, (_, index) => row(`row-${String(offset + index).padStart(6, '0')}`, `user-${String(offset + index).padStart(6, '0')}`, 'synthetic', null));
    const range = rows.length ? `${offset}-${offset + rows.length - 1}/${total}` : `*/${total}`;
    return response(rows, 200, {'content-range': range});
  }, async () => {
    const rows = await readAllConnections(config);
    assert.equal(rows.length, total);
  });
  assert.equal(calls[0].limit, '1000');
  assert.equal(calls[0].prefer, 'count=exact');
  assert.equal(calls.length, 26);
  assert.equal(calls.at(-1)?.offset, 2_500);
});

test('PostgREST coverage fails closed when Content-Range is missing or ordering changes', async () => {
  await withFetch(async () => response([row('row-1', 'user-1', 'synthetic', null)]), async () => {
    await assert.rejects(readAllConnections(config), /SUPABASE_CONTENT_RANGE_REQUIRED/);
  });

  let call = 0;
  await withFetch(async () => {
    call += 1;
    const rows = call === 1
      ? [row('row-2', 'user-2', 'synthetic', null)]
      : [row('row-1', 'user-1', 'synthetic', null)];
    return response(rows, 200, {'content-range': `${call - 1}-${call - 1}/2`});
  }, async () => {
    await assert.rejects(readAllConnections(config), /SUPABASE_CONNECTION_ORDER_UNSTABLE/);
  });
});

test('nullable access tokens use compare-and-swap and verify persisted replacement ciphertext', async () => {
  const userId = '00000000-0000-0000-0000-000000000010';
  const refresh = encryptDriveTokenWithKey('synthetic-refresh', userId, oldKey);
  const original = row('connection-1', userId, refresh, null);
  const plan = prepareRotationPlan(original, oldKey, nextKey);
  let patchUrl = '';
  let patchBody: Record<string, unknown> | undefined;
  await withFetch(async (input, init) => {
    const url = String(input);
    if (init?.method === 'PATCH') {
      patchUrl = url;
      patchBody = JSON.parse(String(init.body)) as Record<string, unknown>;
      return response('', 204);
    }
    return response([{user_id: userId, encrypted_refresh_token: plan.nextRefreshToken, encrypted_access_token: null}]);
  }, async () => {
    assert.equal(await updateConnection(config, plan, nextKey), 'rotated');
  });
  assert.match(patchUrl, /encrypted_access_token=is\.null/);
  assert.equal(patchBody?.encrypted_access_token, null);
  assert.equal(typeof patchBody?.encrypted_refresh_token, 'string');
});

test('compare-and-swap fails safely for deleted or unexpectedly changed rows', async () => {
  const userId = '00000000-0000-0000-0000-000000000011';
  const refresh = encryptDriveTokenWithKey('synthetic-refresh', userId, oldKey);
  const original = row('connection-2', userId, refresh, null);
  const plan = prepareRotationPlan(original, oldKey, nextKey);
  for (const persisted of [[], [{user_id: userId, encrypted_refresh_token: refresh, encrypted_access_token: null}]]) {
    await withFetch(async (input, init) => init?.method === 'PATCH' ? response('', 204) : response(persisted), async () => {
      await assert.rejects(updateConnection(config, plan, nextKey), /CONCURRENT_CONNECTION_CHANGE/);
    });
  }
});

test('unsuccessful PATCH responses expose only a sanitized status code', async () => {
  const userId = '00000000-0000-0000-0000-000000000012';
  const refresh = encryptDriveTokenWithKey('synthetic-refresh', userId, oldKey);
  const plan = prepareRotationPlan(row('connection-3', userId, refresh, null), oldKey, nextKey);
  await withFetch(async () => response('SENSITIVE_SYNTHETIC_RESPONSE_BODY', 503), async () => {
    await assert.rejects(updateConnection(config, plan, nextKey), (error: unknown) => {
      assert.equal(error instanceof Error ? error.message : '', 'SUPABASE_HTTP_503');
      assert.doesNotMatch(error instanceof Error ? error.message : '', /SENSITIVE_SYNTHETIC_RESPONSE_BODY/);
      return true;
    });
  });
});

test('strict replacement verification rejects mixed old/new rows without database writes', () => {
  const userId = '00000000-0000-0000-0000-000000000013';
  const oldRefresh = encryptDriveTokenWithKey('synthetic-refresh-old', userId, oldKey);
  const newRefresh = reencryptDriveToken(oldRefresh, userId, oldKey, nextKey);
  const newRow = row('connection-new', userId, newRefresh, null);
  const oldRow = row('connection-old', userId, oldRefresh, null);
  assert.equal(verifyReplacementOnlyRows([newRow], nextKey), 1);
  assert.throws(() => verifyReplacementOnlyRows([newRow, oldRow], nextKey), /STRICT_REPLACEMENT_VERIFICATION_FAILED/);
});

test('strict replacement verification reads all rows and never issues PATCH', async () => {
  const userId = '00000000-0000-0000-0000-000000000015';
  const oldRefresh = encryptDriveTokenWithKey('synthetic-refresh-old', userId, oldKey);
  const newRefresh = reencryptDriveToken(oldRefresh, userId, oldKey, nextKey);
  const methods: string[] = [];
  await withFetch(async (_input, init) => {
    methods.push(init?.method || 'GET');
    return response([row('connection-strict', userId, newRefresh, null)], 200, {'content-range': '0-0/1'});
  }, async () => {
    assert.equal(await verifyReplacementOnlyConnections(config, nextKey), 1);
  });
  assert.deepEqual(methods, ['GET']);

  await withFetch(async (_input, init) => {
    methods.push(init?.method || 'GET');
    return response([
      row('connection-strict-new', userId, newRefresh, null),
      row('connection-strict-old', userId, oldRefresh, null),
    ], 200, {'content-range': '0-1/2'});
  }, async () => {
    await assert.rejects(verifyReplacementOnlyConnections(config, nextKey), /STRICT_REPLACEMENT_VERIFICATION_FAILED/);
  });
  assert.deepEqual(methods, ['GET', 'GET']);
});

test('interrupted rotation resumes across mixed old-key and replacement-key rows', () => {
  const userId = '00000000-0000-0000-0000-000000000014';
  const oldRefresh = encryptDriveTokenWithKey('synthetic-refresh-old', userId, oldKey);
  const newRefresh = reencryptDriveToken(oldRefresh, userId, oldKey, nextKey);
  const oldPlan = prepareRotationPlan(row('connection-old', userId, oldRefresh, null), oldKey, nextKey);
  const newPlan = prepareRotationPlan(row('connection-new', userId, newRefresh, null), oldKey, nextKey);
  assert.equal(oldPlan.state, 'needs_rotation');
  assert.equal(newPlan.state, 'already_rotated');
});

test('rotation lock refuses an existing lock and cleans up after release', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'aevyra-drive-rotation-test-'));
  const lockPath = join(directory, 'rotation.lock');
  try {
    const release = await acquireLock(lockPath);
    await assert.rejects(acquireLock(lockPath), /ROTATION_LOCK_UNAVAILABLE/);
    await access(lockPath);
    await release();
    await assert.rejects(access(lockPath));
    const releaseAgain = await acquireLock(lockPath);
    await releaseAgain();
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});
