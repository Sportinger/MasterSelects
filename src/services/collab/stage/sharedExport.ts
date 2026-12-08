import type { WebCodecsExportRunnerInput, WebCodecsExportRunnerResult } from '../../../components/export/runners/webCodecsExportRunner';
import type { ExportProgress, FrameExporter } from '../../../engine/export';
import { hasCollabFeature, useCollabStore } from '../../../stores/collabStore';
import { useMediaStore } from '../../../stores/mediaStore';
import { Logger } from '../../logger';
import type { JsonValue } from '../../project/repository/contracts';
import { isPhoneSizedTouchDevice, readPhoneEntryEnvironment } from '../../../routing/phoneEntry';
import { getActiveProject } from '../editorCollab';
import type { MediaAsk, MediaReply } from '../media/mediaExchange';
import { StageFrame } from './stageHost';

const log = Logger.create('SharedExport');
const POLL_MS = 500, LOST_MS = 30_000, CATCH_UP_MS = 20_000, KEEP_MS = 10 * 60_000, RANGE = 1024 * 1024, PARALLEL = 4;
/** Everything the encoder needs; functions stay on the device that asked. */
export type ExportSettings = Omit<WebCodecsExportRunnerInput, 'onExporter' | 'onProgress' | 'onTimelineProgress' | 'frameDecorator'>;
export type ExportAsk =
  | { kind: 'export'; job: string; composition: string; sequence: number; settings: ExportSettings }
  | { kind: 'export-state'; job: string } | { kind: 'export-part'; job: string; start: number; end: number } | { kind: 'export-stop'; job: string };
interface JobState { progress: ExportProgress | null; error?: string; done?: { filename: string; size: number; type: string } }
interface Job { id: string; device: string; state: JobState; file: Blob | null; stop(): void }

// ---- The computer that renders

let current: Job | null = null;
const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));
export function stopSharedExport(): void { current?.stop(); }

export async function answerExport(ask: ExportAsk, direct: boolean, device: string): Promise<MediaReply | null> {
  if (!hasCollabFeature('picture')) return null;
  if (ask.kind === 'export') return { data: { refused: await startJob(ask, direct, device) } };
  if (current?.id !== ask.job || current.device !== device) return null;
  if (ask.kind === 'export-stop') { current.stop(); return { data: true }; }
  if (ask.kind === 'export-state') return { data: current.state as unknown as JsonValue };
  const { file } = current;
  return file && direct && ask.start >= 0 && ask.start < file.size ? { bytes: new Uint8Array(await file.slice(ask.start, Math.min(ask.end, ask.start + RANGE)).arrayBuffer()) } : null;
}
/** Says why not, or null when the job runs. */
async function startJob({ job: id, composition, sequence, settings }: Extract<ExportAsk, { kind: 'export' }>, direct: boolean, device: string): Promise<string | null> {
  const active = getActiveProject(), { room } = useCollabStore.getState(), member = room?.members.find(item => item.memberId === room.peers.find(peer => peer.deviceId === device)?.memberId);
  if (!active?.room || !member || member.role !== 'edit' && member.role !== 'manage') return 'Only people who can edit may export there.';
  if (!direct) return 'There is no direct connection to that computer, and finished files do not go through the relay.';
  if (isPhoneSizedTouchDevice(readPhoneEntryEnvironment())) return 'That device is a phone.';
  if (current && !current.state.done && !current.state.error) return 'That computer is already exporting for someone.';
  current?.stop();
  const frame = new StageFrame(), note = `export-${id}`, state: JobState = { progress: null };
  const say = (): void => useCollabStore.setState(store => ({ messages: [...store.messages.filter(item => item.id !== note), { id: note, text: `${member.name} exports on this computer`, detail: `${Math.floor(state.progress?.percent ?? 0)} %`, stopExport: true }] }));
  const job: Job = current = { id, device, state, file: null, stop: () => { frame.remove(); clearInterval(watch); useCollabStore.getState().dismissMessage(note); if (!state.done) state.error ??= 'The export was stopped.'; if (current === job && state.done) current = null; } };
  // Nobody asks any more: the other editor was closed.
  const watch = setInterval(() => { say(); if (!useCollabStore.getState().room?.peers.some(peer => peer.deviceId === device)) job.stop(); }, 1000);
  say();
  void (async () => {
    const { replica } = active.project.client;
    for (const until = Date.now() + CATCH_UP_MS; replica.sequence < sequence || replica.pendingCount > 0; await sleep(50)) if (Date.now() > until) { if (replica.sequence < sequence) throw new Error('That computer does not have the newest edits yet.'); break; }
    const { blob, filename } = await (await frame.start()).export(composition, settings, progress => { state.progress = progress; });
    if (state.error) return;
    // A copy of this window: the one of the frame dies with it.
    job.file = new Blob([blob], { type: blob.type }); frame.remove(); state.done = { filename, size: blob.size, type: blob.type };
    clearInterval(watch); useCollabStore.getState().dismissMessage(note);
    setTimeout(() => { if (current === job) job.stop(); }, KEEP_MS);
  })().catch(error => { log.warn('The export for another device failed', error); state.error ??= error instanceof Error ? error.message : String(error); job.stop(); });
  return null;
}

// ---- The device that asks

/** Runs in the tab that speaks for this device. */
export async function askDevice(device: string, ask: MediaAsk): Promise<MediaReply | null> {
  const active = getActiveProject();
  if (active?.session.follower) return active.session.follower.call('collab', ['ask', { device, ask }]) as Promise<MediaReply | null>;
  if (!active?.media) return null;
  if (ask.kind === 'export') {
    const { replica } = active.project.client;
    for (const until = Date.now() + CATCH_UP_MS; replica.pendingCount > 0; await sleep(50)) if (Date.now() > until) return { data: { refused: 'Your newest edits have not reached the others yet.' } };
    ask = { ...ask, sequence: replica.sequence };
  }
  return active.media.ask(device, ask);
}
export async function exportOn(device: string, input: WebCodecsExportRunnerInput): Promise<WebCodecsExportRunnerResult | null> {
  const { onExporter, onProgress, onTimelineProgress, frameDecorator, ...settings } = input, job = crypto.randomUUID();
  if (frameDecorator) throw new Error('Animatic exports run on this device only. Choose "This device" under Render on.');
  let cancelled = false;
  onExporter({ cancel: () => { cancelled = true; void askDevice(device, { kind: 'export-stop', job }); } } as unknown as FrameExporter);
  const started = await askDevice(device, { kind: 'export', job, composition: useMediaStore.getState().activeCompositionId ?? '', sequence: 0, settings }), refused = started ? (started.data as { refused: string | null }).refused : 'That computer cannot be reached.';
  if (refused) throw new Error(refused);
  let state: JobState = { progress: null };
  for (let heard = Date.now(); !state.done; await sleep(POLL_MS)) {
    if (cancelled) return null;
    const reply = await askDevice(device, { kind: 'export-state', job });
    if (!reply) { if (Date.now() - heard > LOST_MS) throw new Error('The connection to the exporting computer was lost.'); continue; }
    heard = Date.now(); state = reply.data as unknown as JobState;
    if (state.error) { if (cancelled) return null; throw new Error(state.error); }
    if (state.progress) { onProgress(state.progress); onTimelineProgress(state.progress.percent, state.progress.currentTime); }
  }
  const { size, type, filename } = state.done, parts: Blob[] = [];
  for (let at = 0; at < size; at += PARALLEL * RANGE) {
    if (cancelled) return null;
    const replies = await Promise.all(Array.from({ length: PARALLEL }, (_, index) => at + index * RANGE).filter(start => start < size).map(async start => {
      for (let attempt = 0; attempt < 5; attempt++) { const bytes = (await askDevice(device, { kind: 'export-part', job, start, end: Math.min(size, start + RANGE) }))?.bytes; if (bytes) return bytes; await sleep(1000); }
      throw new Error('The finished file could not be fetched from the other computer.');
    }));
    parts.push(new Blob(replies));
  }
  void askDevice(device, { kind: 'export-stop', job });
  return { blob: new Blob(parts, { type }), filename };
}
