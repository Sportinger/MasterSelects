import type { RelayState, IceServer } from '../../../src/collab/room/roomProtocol';

/** `TURN_KEY_ID` and `TURN_KEY_TOKEN` are worker secrets; devices only ever get the short-lived credentials. */
export interface RelayEnv { TURN_KEY_ID?: string; TURN_KEY_TOKEN?: string; /** Megabytes per room and month. */ RELAY_ROOM_LIMIT_MB?: string; STUN_URLS?: string; TURN_API_ORIGIN?: string }
export const RELAY_TTL_SECONDS = 4 * 60 * 60;
const DEFAULT_LIMIT_MB = 2000, DEFAULT_STUN = 'stun:stun.cloudflare.com:3478';
export const relayLimitBytes = (env: RelayEnv): number => { const value = Number(env.RELAY_ROOM_LIMIT_MB); return (env.RELAY_ROOM_LIMIT_MB && value >= 0 ? value : DEFAULT_LIMIT_MB) * 1_000_000; };

/** How devices of one room reach each other. Without a key, or above the limit, they get no relay and are told so. */
export async function iceServers(env: RelayEnv, roomLabel: string, usedBytes: number): Promise<{ iceServers: IceServer[]; relay: RelayState; expiresAt: number | null }> {
  const stun: IceServer[] = (env.STUN_URLS ?? DEFAULT_STUN).split(',').filter(Boolean).map(urls => ({ urls: [urls] }));
  if (!env.TURN_KEY_ID || !env.TURN_KEY_TOKEN) return { iceServers: stun, relay: 'unavailable', expiresAt: null };
  if (usedBytes >= relayLimitBytes(env)) return { iceServers: stun, relay: 'limit', expiresAt: null };
  try {
    const response = await fetch(`${env.TURN_API_ORIGIN ?? 'https://rtc.live.cloudflare.com'}/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST', headers: { Authorization: `Bearer ${env.TURN_KEY_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: RELAY_TTL_SECONDS, customIdentifier: roomLabel }), signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { iceServers: issued } = await response.json() as { iceServers: IceServer | IceServer[] };
    return { iceServers: [...stun, ...[issued].flat()], relay: 'available', expiresAt: Date.now() + RELAY_TTL_SECONDS * 1000 };
  } catch (error) {
    console.error('Relay credentials could not be issued', error instanceof Error ? error.message : 'unknown error');
    return { iceServers: stun, relay: 'unavailable', expiresAt: null };
  }
}
export const relayMonth = (now = Date.now()): string => new Date(now).toISOString().slice(0, 7);
