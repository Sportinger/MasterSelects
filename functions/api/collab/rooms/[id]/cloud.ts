import { accountIdentity, isRoomId } from '../../../../lib/collabIdentity';
import {
  CLOUD_STORAGE_TERMS,
  cloudStorageStanding,
  disableCloudProject,
  enableCloudProject,
  isCloudStorageEnabled,
  measureRoomBytes,
  monthlyCredits,
  offerCloudProjectPayment,
  readCloudProject,
  recordCloudProjectSize,
  remainingMonthCredits,
  transferCloudProjectPayer,
  chargedBytes,
} from '../../../../lib/cloudStorage';
import { getCreditBalance } from '../../../../lib/credits';
import { getCurrentUser, json, methodNotAllowed } from '../../../../lib/db';
import type { AppContext, AppRouteHandler, Env } from '../../../../lib/env';
import type { CloudView } from '../../../../../src/collab/cloudView';

type Body = { action?: unknown; tier?: unknown; creditsPerMonth?: unknown; memberId?: unknown };

async function askRoom(env: Env, roomId: string, question: string, member?: string): Promise<Response> {
  const headers = new Headers({ 'X-Collab-Internal': question });
  if (member) headers.set('X-Collab-Member', member);
  return env.COLLAB_ROOM!.get(env.COLLAB_ROOM!.idFromName(roomId)).fetch(new Request('https://collab-room/', { headers }));
}

/**
 * Keeping a shared project in the cloud, for the managing people: GET shows the costs, POST switches on or off,
 * offers the payment to another managing person, or accepts it. Every change that costs credits carries the
 * monthly amount the person saw (`creditsPerMonth`); it is refused when the costs are higher now.
 * Only with the part `cloud` of COLLAB_FEATURES (off in production).
 */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  const { request, env } = context, roomId = context.params.id, now = new Date();
  if (request.method !== 'GET' && request.method !== 'POST') return methodNotAllowed(['GET', 'POST']);
  if (!isRoomId(roomId)) return json({ error: 'invalid_room' }, { status: 400 });
  if (!isCloudStorageEnabled(env) || !env.COLLAB_ROOM) return json({ error: 'cloud_storage_unavailable' }, { status: 404 });
  if (request.method === 'POST' && request.headers.get('Origin') !== new URL(request.url).origin) return json({ error: 'forbidden_origin' }, { status: 403 });
  const user = getCurrentUser(context);
  if (!user) return json({ error: 'auth_required' }, { status: 401 });
  const { memberId } = await accountIdentity(env, roomId, user, null);
  const asked = await askRoom(env, roomId, 'role', memberId);
  const role = asked.ok ? (await asked.json() as { role?: string | null }).role ?? null : null;
  if (!role) return json({ error: 'not_a_member' }, { status: 403 });

  const view = async (): Promise<CloudView> => {
    const row = await readCloudProject(env.DB, roomId);
    const measured = await measureRoomBytes(env, roomId).catch(() => null);
    if (row && measured !== null) await recordCloudProjectSize(env.DB, roomId, measured, now);
    const bytes = measured ?? (row ? chargedBytes(row) : null);
    const fresh = row ? await readCloudProject(env.DB, roomId) : null;
    const size = fresh ? chargedBytes(fresh) : bytes ?? 0, balance = await getCreditBalance(env.DB, user.id);
    const perMonth = monthlyCredits(size), on = !!fresh && fresh.tier !== 'off', payer = on && fresh!.payer_user_id === user.id;
    return {
      tier: fresh?.tier ?? 'off', manages: role === 'manage', payer: on ? (payer ? 'you' : 'someone') : null,
      offeredToYou: on && fresh!.offered_to_member === memberId, offeredTo: payer ? fresh!.offered_to_member : null,
      bytes, creditsPerMonth: perMonth, creditsThisMonth: remainingMonthCredits(size, now), balance, months: Math.floor(Math.max(0, balance) / perMonth),
      paidThrough: on ? fresh!.paid_through : null, standing: on ? cloudStorageStanding(fresh!, payer ? balance : Number.MAX_SAFE_INTEGER, now).state : null,
      terms: { creditsPerGbMonth: CLOUD_STORAGE_TERMS.creditsPerGbMonth, minimumCreditsPerMonth: CLOUD_STORAGE_TERMS.minimumCreditsPerMonth },
    };
  };
  if (request.method === 'GET') return json(await view(), { headers: { 'Cache-Control': 'no-store' } });

  if (role !== 'manage') return json({ error: 'manage_required' }, { status: 403 });
  const body = await request.json().catch(() => ({})) as Body, current = await view();
  // The costs the person confirmed must still cover what is charged.
  const confirmed = () => typeof body.creditsPerMonth === 'number' && body.creditsPerMonth >= current.creditsPerMonth;
  const tellRoom = async (cloud: boolean) => {
    const told = await askRoom(env, roomId, cloud ? 'cloud-on' : 'cloud-off').catch(() => null);
    if (!told?.ok) console.error('Cloud storage: the room was not told', roomId, cloud);
    return !!told?.ok;
  };
  switch (body.action) {
    case 'enable': {
      if (body.tier !== 'edit') return json({ error: 'tier_unavailable', view: current }, { status: 400 });
      if (current.tier !== 'off') return json({ error: 'already_on', view: current }, { status: 409 });
      if (!confirmed()) return json({ error: 'cost_changed', view: current }, { status: 409 });
      const charged = await enableCloudProject(env.DB, roomId, user.id, 'edit', current.bytes ?? 0, now);
      if (charged.status === 'insufficient') return json({ error: 'insufficient_credits', needed: charged.credits, view: current }, { status: 402 });
      const told = await tellRoom(true);
      return json({ ok: true, charged: charged.status === 'charged' ? charged.credits : 0, roomTold: told, view: await view() });
    }
    case 'disable': {
      if (current.tier === 'off') return json({ ok: true, view: current });
      await disableCloudProject(env.DB, roomId, now);
      const told = await tellRoom(false);
      return json({ ok: true, roomTold: told, view: await view() });
    }
    case 'offer': {
      if (current.payer !== 'you') return json({ error: 'payer_required', view: current }, { status: 403 });
      const target = typeof body.memberId === 'string' ? body.memberId : null;
      if (target !== null) {
        const theirs = await askRoom(env, roomId, 'role', target);
        if (!theirs.ok || (await theirs.json() as { role?: string | null }).role !== 'manage') return json({ error: 'not_managing', view: current }, { status: 400 });
      }
      await offerCloudProjectPayment(env.DB, roomId, target, now);
      return json({ ok: true, view: await view() });
    }
    case 'accept': {
      if (!current.offeredToYou) return json({ error: 'no_offer', view: current }, { status: 409 });
      if (!confirmed()) return json({ error: 'cost_changed', view: current }, { status: 409 });
      await transferCloudProjectPayer(env.DB, roomId, user.id, now);
      return json({ ok: true, view: await view() });
    }
    default: return json({ error: 'unknown_action' }, { status: 400 });
  }
};
