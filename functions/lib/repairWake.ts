import type { AppContext } from './env';

// Only a signed hint crosses this boundary. The receiver requests the committed changes
// separately, and can recover a lost hint from its last cursor.
const endpoint = 'https://fassandra.de/social/api/repair/wake';

async function sendWake(token: string): Promise<void> {
  const timestamp = String(Date.now());
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(token), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(`ms-repair-wake-v1:${timestamp}`));
  const hex = Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('');
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'X-Repair-Time': timestamp, 'X-Repair-Signature': hex },
    redirect: 'manual',
    signal: AbortSignal.timeout(3_000),
  });
  if (!response.ok) throw new Error('repair_wake_rejected');
}

export function scheduleRepairWake(context: AppContext): void {
  const token = context.env.MS_SOCIAL_AGENT_TOKEN?.trim();
  if (context.env.ENVIRONMENT !== 'production' || !token || token.length < 32) return;
  const host = new URL(context.request.url).hostname;
  if (host !== 'www.masterselects.com' && host !== 'masterselects.com') return;
  context.waitUntil(sendWake(token).catch(() => {
    console.warn('[diagnostics] Repair notification failed. The collector will catch up on its next check.');
  }));
}
