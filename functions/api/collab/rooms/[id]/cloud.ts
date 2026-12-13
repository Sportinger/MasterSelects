import { accountIdentity, isRoomId } from '../../../../lib/collabIdentity';
import {
  CLOUD_STORAGE_TERMS,
  cloudStorageStanding,
  disableCloudProject,
  enableCloudProject,
  isCloudStorageEnabled,
  measureCloudBytes,
  monthlyCredits,
  offerCloudProjectPayment,
  readCloudProject,
  recordCloudProjectSize,
  remainingMonthCredits,
  transferCloudProjectPayer,
  chargedBytes,
  chargeCloudProjectNow,
  deletionDate,
  storedMediaBytes,
} from '../../../../lib/cloudStorage';
import { LEFT_CONTENT_DAYS, readEnforcement, readOnlyDate } from '../../../../lib/cloudEnforcement';
import { cloudMediaFor } from '../../../../lib/cloudMedia';
import { CLOUD_PLAN_NEEDED_FOR, PLAN_ENDED_NOTE, PLAN_REQUIRED_MESSAGE, hasCloudPlan } from '../../../../lib/cloudPlan';
import { readCloudUsage } from '../../../../lib/cloudUsage';
import { getCreditBalance } from '../../../../lib/credits';
import { getCurrentUser, json, methodNotAllowed } from '../../../../lib/db';
import type { AppContext, AppRouteHandler, Env } from '../../../../lib/env';
import type { CloudView } from '../../../../../src/collab/cloudView';

type Body = { action?: unknown; tier?: unknown; creditsPerMonth?: unknown; memberId?: unknown; on?: unknown; rights?: unknown };
type EnforcedRow = { locked_at?: string | null; originals_off_at?: string | null };

async function askRoom(env: Env, roomId: string, question: string, member?: string): Promise<Response> {
  const headers = new Headers({ 'X-Collab-Internal': question });
  if (member) headers.set('X-Collab-Member', member);
  return env.COLLAB_ROOM!.get(env.COLLAB_ROOM!.idFromName(roomId)).fetch(new Request('https://collab-room/', { headers }));
}

/**
 * Keeping a shared project in the cloud, for the managing people: GET shows the costs, POST switches on or off,
 * offers the payment to another managing person, or accepts it. Every change that costs credits carries the
 * monthly amount the person saw (`creditsPerMonth`); it is refused when the costs are higher now.
 * Only with the part `cloud` of COLLAB_FEATURES.
 */
export const onRequest: AppRouteHandler = async (context: AppContext): Promise<Response> => {
  const { request, env } = context, roomId = context.params.id, now = new Date(), enforce = readEnforcement(env.CLOUD_ENFORCE);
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

  const mediaOn = await cloudMediaFor(env, env.DB, roomId, user.id);
  const view = async (): Promise<CloudView> => {
    const row = await readCloudProject(env.DB, roomId);
    const measured = await measureCloudBytes(env, env.DB, roomId).catch(() => null);
    if (row && measured !== null) await recordCloudProjectSize(env.DB, roomId, measured, now);
    const bytes = measured ?? (row ? chargedBytes(row) : null);
    const fresh = row ? await readCloudProject(env.DB, roomId) : null;
    const size = fresh ? chargedBytes(fresh) : bytes ?? 0, balance = await getCreditBalance(env.DB, user.id);
    const perMonth = monthlyCredits(size), on = !!fresh && fresh.tier !== 'off', payer = on && fresh!.payer_user_id === user.id;
    // The plan that counts is the payer's; while nobody pays, the one of the person who would switch it on.
    const hasPlan = mediaOn && CLOUD_PLAN_NEEDED_FOR ? await hasCloudPlan(env.DB, on ? fresh!.payer_user_id : user.id, now) : true;
    const planBound = on && (CLOUD_PLAN_NEEDED_FOR === 'media' || (CLOUD_PLAN_NEEDED_FOR === 'originals' && fresh!.tier === 'originals'));
    return {
      tier: fresh?.tier ?? 'off', manages: role === 'manage', payer: on ? (payer ? 'you' : 'someone') : null,
      offeredToYou: on && fresh!.offered_to_member === memberId, offeredTo: payer ? fresh!.offered_to_member : null,
      bytes, creditsPerMonth: perMonth, creditsThisMonth: remainingMonthCredits(size, now), balance, months: Math.floor(Math.max(0, balance) / perMonth),
      paidThrough: on ? fresh!.paid_through : null, standing: on ? cloudStorageStanding(fresh!, payer ? balance : Number.MAX_SAFE_INTEGER, now).state : null,
      terms: { creditsPerGbMonth: CLOUD_STORAGE_TERMS.creditsPerGbMonth, minimumCreditsPerMonth: CLOUD_STORAGE_TERMS.minimumCreditsPerMonth },
      // Only dates this server really enforces (CLOUD_ENFORCE); otherwise the dialog names none.
      lockedAt: on ? (fresh as EnforcedRow).locked_at ?? null : null,
      readOnlyOn: on && fresh!.unpaid_since && enforce.has('lock') ? readOnlyDate(fresh!.unpaid_since).toISOString() : null,
      deleteOn: on && fresh!.unpaid_since && enforce.has('delete') && enforce.has('notify') ? deletionDate(fresh!.unpaid_since).toISOString() : null,
      payNow: payer && fresh!.unpaid_since ? perMonth : null,
      leftContentDays: enforce.has('delete') && enforce.has('notify') ? LEFT_CONTENT_DAYS : null,
      // What this project uses: storage by kind, credits of this and the last month, traffic. For the sharing dialog.
      usage: await readCloudUsage(env.DB, roomId, measured, now).catch(() => null),
      ...(mediaOn ? { media: {
        bytes: await storedMediaBytes(env.DB, roomId).catch(() => null),
        originalsOffAt: (fresh as EnforcedRow | null)?.originals_off_at ?? null,
      }, planNeededFor: CLOUD_PLAN_NEEDED_FOR, hasPlan, planEndedNote: planBound && !hasPlan ? PLAN_ENDED_NOTE : null } : {}),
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
  /** Paid: the lock goes at once, not only with the next daily run. */
  const unlockIfLocked = async () => {
    if (!(await readCloudProject(env.DB, roomId) as EnforcedRow | null)?.locked_at) return;
    const unlocked = await askRoom(env, roomId, 'cloud-unlock').then(answer => answer.ok).catch(() => false);
    if (unlocked) await env.DB.prepare('UPDATE cloud_projects SET locked_at = NULL WHERE room_id = ?').bind(roomId).run();
    else console.error('Cloud storage: paid, but the room was not unlocked; the daily run tries again', roomId);
  };
  switch (body.action) {
    case 'enable': {
      if (body.tier !== 'edit' && body.tier !== 'project') return json({ error: 'tier_unavailable', view: current }, { status: 400 });
      if (current.tier !== 'off') return json({ error: 'already_on', view: current }, { status: 409 });
      if (!confirmed()) return json({ error: 'cost_changed', view: current }, { status: 409 });
      const charged = await enableCloudProject(env.DB, roomId, user.id, body.tier, current.bytes ?? 0, now);
      if (charged.status === 'insufficient') return json({ error: 'insufficient_credits', needed: charged.credits, view: current }, { status: 402 });
      await unlockIfLocked();
      const told = await tellRoom(true);
      return json({ ok: true, charged: charged.status === 'charged' ? charged.credits : 0, roomTold: told, view: await view() });
    }
    case 'disable': {
      if (current.tier === 'off') return json({ ok: true, view: current });
      await disableCloudProject(env.DB, roomId, now);
      // The room goes back to the devices itself and drops the project once a device has all of it; what it still
      // keeps is removed by the daily run later (functions/lib/cloudEnforcement.ts, removeLeftContent).
      const told = await tellRoom(false);
      await env.DB.prepare('UPDATE cloud_projects SET left_content_at = ?, operator_notified_at = NULL WHERE room_id = ?').bind(now.toISOString(), roomId).run()
        .catch(error => console.error('Cloud storage: the switched-off room is not marked for clean-up (migration 0032?)', roomId, error));
      // Originals in the cloud go first, also when the project comes back later without them.
      if (current.tier === 'originals') {
        await env.DB.prepare('UPDATE cloud_projects SET originals_off_at = ? WHERE room_id = ?').bind(now.toISOString(), roomId).run()
          .catch(error => console.error('Cloud storage: the originals are not marked for removal (migration 0033?)', roomId, error));
      }
      return json({ ok: true, roomTold: told, view: await view() });
    }
    case 'originals': {
      // Originals in the cloud: only managing people, who confirm they hold the rights to the material.
      if (!mediaOn || current.tier === 'project') return json({ error: 'tier_unavailable', view: current }, { status: 400 });
      if (current.tier === 'off') return json({ error: 'not_in_cloud', view: current }, { status: 409 });
      const on = body.on === true;
      if (on && body.rights !== true) return json({ error: 'rights_required', view: current }, { status: 400 });
      // Originals only with a plan of the paying person; switching them off always works.
      if (on && current.planNeededFor && !current.hasPlan) {
        return json({ error: 'plan_required', message: PLAN_REQUIRED_MESSAGE, view: current }, { status: 402 });
      }
      if (on === (current.tier === 'originals')) return json({ ok: true, view: current });
      // Switched off, the originals stay until the daily run removes them, after the operator was told.
      await env.DB.prepare('UPDATE cloud_projects SET tier = ?, originals_off_at = ?, updated_at = ? WHERE room_id = ?')
        .bind(on ? 'originals' : 'edit', on ? null : now.toISOString(), now.toISOString(), roomId).run();
      return json({ ok: true, view: await view() });
    }
    case 'pay': {
      if (current.payer !== 'you') return json({ error: 'payer_required', view: current }, { status: 403 });
      const charged = await chargeCloudProjectNow(env.DB, roomId, now);
      if (!charged) return json({ ok: true, view: current });
      if (charged.status === 'insufficient') return json({ error: 'insufficient_credits', needed: charged.credits, view: current }, { status: 402 });
      await unlockIfLocked();
      return json({ ok: true, charged: charged.credits, view: await view() });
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
