// Measures taught parts in Live Notes end to end: music from testMusic.ts, the
// real note engine, then learning and recognising. From the repository root:
//   npx esbuild scripts/live-parts/benchmark.ts --bundle --platform=node --format=esm --packages=external --outfile=node_modules/.cache/live-parts.mjs
//   node node_modules/.cache/live-parts.mjs [--shows 1,2,3] [--pieces] [--jobs 3] [--cache DIR] [--verbose]
// --cache keeps what the engine heard, so a changed matcher is measured in seconds.

import { fork } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PartFrame } from '../../src/services/livePitch/parts/partNotes';
import { buildCorpus, type Take } from './corpus';
import { evaluate } from './evaluate';
import { createListener } from './hear';

const option = (name: string, fallback: string) => {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
};
const cache = option('cache', join(tmpdir(), 'live-parts-cache'));
const shows = option('shows', '1,2,3').split(',').filter(Boolean).map(Number);
const takes = buildCorpus(shows, process.argv.includes('--pieces'));
const fileOf = (take: Take) => join(cache, `${take.show}-${take.kind}-${take.part}-${take.name}.json`.replaceAll(' ', '_'));

async function hear(worker: number, workers: number): Promise<void> {
  const listen = await createListener();
  for (const [i, take] of takes.entries()) {
    if (i % workers !== worker || existsSync(fileOf(take))) continue;
    const frames = await listen(take.render());
    writeFileSync(fileOf(take), JSON.stringify(frames.map(({ events }) => events.map((event) => [event.type === 'on' ? 1 : 0, event.note, event.velocity]))));
  }
}

function load(take: Take): PartFrame[] {
  const frames = JSON.parse(readFileSync(fileOf(take), 'utf8')) as number[][][];
  return frames.map((events) => ({ events: events.map(([on, note, velocity]) => ({ type: on ? 'on' : 'off', note, velocity })), notes: [] }));
}

if (process.env.LIVE_PARTS_WORKER) {
  const [worker, workers] = process.env.LIVE_PARTS_WORKER.split('/').map(Number);
  await hear(worker, workers);
  process.exit(0);
}
mkdirSync(cache, { recursive: true });
if (takes.some((take) => !existsSync(fileOf(take)))) {
  const workers = Number(option('jobs', '3'));
  await Promise.all(Array.from({ length: workers }, (_, worker) => new Promise<void>((done, failed) => {
    fork(fileURLToPath(import.meta.url), process.argv.slice(2), { env: { ...process.env, LIVE_PARTS_WORKER: `${worker}/${workers}` } })
      .on('exit', (code) => (code ? failed(new Error(`Worker ended with ${code}`)) : done()));
  })));
}
evaluate(takes.map((take) => ({ ...take, frames: load(take) })), process.argv.includes('--verbose'));
