export function validateExpenseSplitPayload(
  amountPaise: number,
  splits: Array<{memberId: string; sharePaise: number}>,
  validMemberIds: ReadonlySet<string>,
): boolean {
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 0 || splits.length === 0) return false;
  const seen = new Set<string>();
  let total = 0;
  for (const split of splits) {
    if (!split.memberId || !Number.isSafeInteger(split.sharePaise) || split.sharePaise < 0 || seen.has(split.memberId) || !validMemberIds.has(split.memberId)) return false;
    seen.add(split.memberId);
    total += split.sharePaise;
  }
  return total === amountPaise;
}

export function acceptsExpectedRevision(currentRevision: number, expectedRevision: number, nextRevision: number): boolean {
  return Number.isInteger(currentRevision) && currentRevision === expectedRevision && nextRevision === expectedRevision + 1;
}
