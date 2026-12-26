/**
 * Monotonic account identity used to reject results from work started under a
 * previous authenticated account. It intentionally tracks the account id, not
 * a token value, so routine token refreshes do not invalidate in-flight work.
 */
let currentAccountId: string | null = null;
let accountGeneration = 0;

export function noteAuthIdentity(accountId: string | null | undefined): number {
  const nextAccountId = accountId ?? null;
  if (nextAccountId !== currentAccountId) {
    currentAccountId = nextAccountId;
    accountGeneration += 1;
  }
  return accountGeneration;
}

export function getAuthGeneration(): number {
  return accountGeneration;
}

export function isCurrentAccountRequest(accountId: string, expectedGeneration: number): boolean {
  return currentAccountId === accountId && accountGeneration === expectedGeneration;
}
