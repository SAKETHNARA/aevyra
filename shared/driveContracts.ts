import {randomBytes} from 'node:crypto';

export interface DriveOAuthState {
  state: string;
  createdAt: number;
  redirectUri: string;
  userId?: string;
  supabaseAccessToken?: string;
}
export function createDriveOAuthState(redirectUri: string, now = Date.now(), identity?: {userId: string; supabaseAccessToken: string}): DriveOAuthState {
  return {state: randomBytes(24).toString('base64url'), createdAt: now, redirectUri, ...identity};
}
export function isDriveOAuthStateValid(value: DriveOAuthState | undefined, expectedState: string, now = Date.now(), maxAgeMs = 10 * 60_000): boolean {
  return Boolean(value && value.state === expectedState && now - value.createdAt >= 0 && now - value.createdAt <= maxAgeMs);
}
