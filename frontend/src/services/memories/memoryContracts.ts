import type {MemoryItem} from '../../types';

export function splitDemoAndPersonalMemories(memories: MemoryItem[]): {demo: MemoryItem[]; personal: MemoryItem[]} {
  return {demo: memories.filter((memory) => memory.isSampleDemo === true), personal: memories.filter((memory) => memory.isSampleDemo !== true)};
}

export function canAccessPersonalMemory(memory: MemoryItem, accountId: string, ownerId: string | undefined, tripMemberIds: Set<string> = new Set()): boolean {
  if (!accountId || memory.isSampleDemo) return false;
  return !memory.tripId ? ownerId === accountId : tripMemberIds.has(memory.tripId);
}
