import type { CloudView } from '../../collab/cloudView';
import { t, plural } from '../../i18n';

export type { CloudView };
export type CloudChange =
  | { action: 'enable'; tier: 'project' | 'edit'; creditsPerMonth: number }
  | { action: 'disable' }
  | { action: 'offer'; memberId: string | null }
  | { action: 'accept'; creditsPerMonth: number }
  | { action: 'pay' }
  | { action: 'originals'; on: boolean; rights?: true };

/** What the server answered, with a sentence for the person when it refused. */
export type CloudResult = { ok: true; view: CloudView; charged?: number } | { ok: false; view: CloudView | null; message: string };

const MESSAGES: Record<string, string> = {
  cost_changed: t('The costs changed since you looked. Check them again.'),
  insufficient_credits: t('Your credits do not cover this month.'),
  manage_required: t('Only people who manage this project can change this.'),
  payer_required: t('Only the person who pays can hand the payment over.'),
  not_managing: t('The payment can only go to someone who manages this project.'),
  no_offer: t('Nobody offered you the payment.'),
  already_on: t('The project is already kept in the cloud.'),
  cloud_storage_unavailable: t('Keeping projects in the cloud is not available.'),
  rights_required: t('Originals go into the cloud only once you confirm that you hold the rights to the material.'),
  tier_unavailable: t('Keeping originals in the cloud is not available.'),
  not_in_cloud: t('The project is not kept in the cloud.'),
};

const url = (roomId: string) => `/api/collab/rooms/${encodeURIComponent(roomId)}/cloud`;

/** Null when this server does not keep projects in the cloud or the account is no member. */
export async function fetchCloudView(roomId: string): Promise<CloudView | null> {
  const response = await fetch(url(roomId), { credentials: 'same-origin', cache: 'no-store' }).catch(() => null);
  return response?.ok ? await response.json() as CloudView : null;
}

export async function changeCloud(roomId: string, change: CloudChange): Promise<CloudResult> {
  const response = await fetch(url(roomId), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change) });
  const body = await response.json().catch(() => ({})) as { ok?: boolean; view?: CloudView; error?: string; needed?: number; charged?: number };
  if (response.ok && body.ok && body.view) return { ok: true, view: body.view, ...(body.charged ? { charged: body.charged } : {}) };
  const message = body.error === 'insufficient_credits' && body.needed
    ? plural(body.needed, 'Your credits do not cover this month: {count} credits are needed.', 'Your credits do not cover this month: {count} credits are needed.')
    : MESSAGES[body.error ?? ''] ?? t('That did not work. Try again.');
  return { ok: false, view: body.view ?? null, message };
}
