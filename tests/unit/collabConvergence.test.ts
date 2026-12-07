// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CollabCluster, type TestDevice } from '../helpers/collab/collabCluster';
import { SimulatedNetwork, seededRandom } from '../helpers/collab/simulatedNetwork';
import { Draft, brokenRules, clipValue, clipsOf, idOf, timelineProject } from '../helpers/collab/timelineFixture';

const base = () => timelineProject([...Array.from({ length: 8 }, (_, i) => [`v${i}`, 'v1', i * 5, 5] as const), ...Array.from({ length: 4 }, (_, i) => [`a${i}`, 'a1', i * 7, 6] as const)]);

/** One random edit as a person would make it: only edits the editor itself would allow. */
function randomEdit(device: TestDevice, random: () => number, unique: string): void {
  const clips = clipsOf(device.entities), draft = new Draft(device.entities);
  const pick = clips[Math.floor(random() * clips.length)], choice = random();
  const isFree = (trackId: string, start: number, duration: number, except?: string) => clips.every(clip => clip.trackId !== trackId || idOf(clip) === except || clip.startTime >= start + duration || clip.startTime + clip.duration <= start);
  if (!pick || choice < 0.15) {
    const track = random() < 0.5 ? 'v1' : 'a1', start = Math.round(random() * 100) / 2, duration = 1 + Math.round(random() * 4);
    if (isFree(track, start, duration)) device.edit('add', draft.add(clipValue(unique, track, start, duration)).changes);
  } else if (choice < 0.4) {
    const start = Math.round(random() * 600) / 10;
    if (isFree(pick.trackId, start, pick.duration, idOf(pick))) device.edit('move', draft.patch(idOf(pick), { startTime: start }).changes);
  } else if (choice < 0.55) {
    if (pick.duration > 1) device.edit('trim', draft.patch(idOf(pick), { duration: pick.duration - 0.3, outPoint: (pick.outPoint ?? 0) - 0.3 }).changes);
  } else if (choice < 0.65) {
    if (pick.duration > 1) device.edit('head trim', draft.patch(idOf(pick), { startTime: pick.startTime + 0.2, duration: pick.duration - 0.2, inPoint: (pick.inPoint ?? 0) + 0.2 }).changes);
  } else if (choice < 0.75) device.edit('ripple delete', draft.rippleDelete(idOf(pick)).changes);
  else if (choice < 0.8) device.edit('delete', draft.remove(idOf(pick)).changes);
  else if (choice < 0.88) { if (pick.duration > 0.5) device.edit('split', draft.split(idOf(pick), pick.startTime + pick.duration / 2, unique).changes); }
  else device.edit('color', draft.patch(idOf(pick), { color: unique, effects: [{ id: `fx-${unique}`, amount: 1 }] }).changes);
}

async function wildSession(seed: number): Promise<{ applied: number; rejected: number }> {
  const random = seededRandom(seed);
  const network = new SimulatedNetwork(random, { minDelay: 5, maxDelay: 400, reorder: true, duplicate: 0.05 });
  const cluster = new CollabCluster(network, base());
  const devices = ['anna', 'ben', 'cleo'].map(name => cluster.addDevice(name));
  network.settle();
  for (let round = 0; round < 120; round++) {
    const device = devices[Math.floor(random() * devices.length)]!;
    randomEdit(device, random, `n${seed}-${round}`);
    const event = random();
    if (event < 0.04) device.disconnect(); else if (event < 0.06) device.crash(); else if (event < 0.15) device.connect(); else if (event < 0.16) cluster.restartSequencer();
    network.advance(random() * 120);
  }
  cluster.settle();
  const hashes = await cluster.hashes();
  expect(new Set(hashes).size, `seed ${seed}: content hash`).toBe(1);
  expect(new Set(devices.map(device => device.client.replica.digest())).size).toBe(1);
  for (const device of devices) {
    expect(brokenRules(device.entities), `seed ${seed}: ${device.memberId}`).toEqual([]);
    expect(device.client.pending).toHaveLength(0);
    // Every edit got exactly one place in the shared order, seen by everybody.
    const order = devices[0]!.confirmed.map(operation => operation.operationId);
    expect(device.confirmed.map(operation => operation.operationId)).toEqual(order);
    expect(new Set(order).size).toBe(order.length);
    for (const id of device.submitted.keys()) expect(order, `seed ${seed}: lost ${id}`).toContain(id);
  }
  // A device that only replays the log gets the same project.
  const late = cluster.addDevice('late'); network.settle();
  expect((await cluster.hashes()).at(-1)).toBe(hashes[0]); expect(late.confirmed).toHaveLength(devices[0]!.confirmed.length);
  const verdicts = devices[0]!.confirmed.map(operation => operation.outcome.status);
  return { applied: verdicts.filter(status => status === 'applied').length, rejected: verdicts.filter(status => status === 'rejected').length };
}

describe('three people editing one timeline over a bad network', () => {
  it('always end with the same project, intact timeline rules and no lost edit', async () => {
    let applied = 0, rejected = 0;
    for (let seed = 1; seed <= 40; seed++) { const result = await wildSession(seed); applied += result.applied; rejected += result.rejected; }
    // The test only means something when edits really meet and most still go through.
    expect(rejected).toBeGreaterThan(0); expect(applied).toBeGreaterThan(rejected * 4);
  }, 60_000);
});
