import { ShownFrame } from './shownFrame';
import { drawStrip, STRIP_HEIGHT } from '../collab/media/frameStrip';
import { audioRoutingManager } from '../services/audioRoutingManager';
import { SILENT_OUTPUT } from '../services/audio/routing/outputDeviceRouting';
import { startPresence } from '../services/collab/presence';
import { startSharedMedia } from '../services/collab/media/sharedMedia';
import { missingMedia } from '../services/collab/stage/remotePicture';
import { withTimelineLinkedMedia } from '../services/project/repository/transaction/editorLinkedMediaConnection';
import { frameAt, streamSize, type StageMessage, type StagePage, type StagePlace } from '../services/collab/stage/stageProtocol';
import { getPlayheadPosition } from '../services/layerBuilder';
import { jumpPlayhead } from '../services/layerBuilder/jumpPlayhead';
import { createProgramTap } from '../services/liveStream/programTap';
import { Logger } from '../services/logger';
import { projectFileService } from '../services/project/ProjectFileService';
import { loadProjectToStores } from '../services/projectSync';
import { renderHostPort } from '../services/render/renderHostPort';
import { useDockStore } from '../stores/dockStore';
import { useMediaStore } from '../stores/mediaStore';
import { useSettingsStore, type PreviewQuality } from '../stores/settingsStore';
import { useTimelineStore } from '../stores/timeline';
import { useUiSettingsStore } from '../stores/uiSettingsStore';

const log = Logger.create('RemoteStage');
const MEDIA_MS = 15_000, FPS = 30, QUIET_MS = 80, SAME_MS = 60, SETTLE_MS = 3000, RECHECK_MS = 700, RECHECKS = 8, CHUNK = 64 * 1024, BUFFERED = 1024 * 1024;
/** Enough for the moving picture, and light for the computer that also edits. */
const movingQuality = (): PreviewQuality => { const { width, height } = composition() ?? { width: 1920, height: 1080 }; return ([1, 0.5] as const).find(quality => Math.max(width, height) * quality <= 960) ?? 0.25; };

const composition = () => { const { compositions, activeCompositionId } = useMediaStore.getState(); return compositions.find(item => item.id === activeCompositionId) ?? null; };
const position = (): number => getPlayheadPosition(useTimelineStore.getState().playheadPosition);
const pictureSize = () => streamSize(composition() ?? { width: 1920, height: 1080 });
const sameBytes = (a: Uint8ClampedArray, b: Uint8ClampedArray): boolean => {
  if (a.length !== b.length) return false;
  const left = new Uint32Array(a.buffer, a.byteOffset, a.length >> 2), right = new Uint32Array(b.buffer, b.byteOffset, b.length >> 2);
  for (let index = 0; index < left.length; index++) if (left[index] !== right[index]) return false;
  return true;
};
const wait = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

class Stage {
  readonly shown = new ShownFrame();
  private channel: RTCDataChannel | null = null;
  private place: StagePlace | null = null;
  private next: StagePlace | null = null;
  private applying = false;
  private moving = false;
  /** Goes up with everything that may change the picture. */
  private change = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    useTimelineStore.subscribe((state, before) => {
      if (state.isPlaying !== before.isPlaying && !state.isPlaying && this.place?.playing && !this.applying) this.tell({ ended: true });
      if (state.clips !== before.clips || state.tracks !== before.tracks || state.clipKeyframes !== before.clipKeyframes || state.layers !== before.layers || state.playheadPosition !== before.playheadPosition || state.isPlaying !== before.isPlaying) this.touched();
    });
    useMediaStore.subscribe((state, before) => { if (state.compositions !== before.compositions || state.activeCompositionId !== before.activeCompositionId || state.files !== before.files) this.touched(); });
    document.addEventListener('visibilitychange', () => this.tell({ hidden: document.hidden }));
  }
  connect(channel: RTCDataChannel): void {
    this.channel = channel; channel.binaryType = 'arraybuffer'; channel.bufferedAmountLowThreshold = BUFFERED / 2;
    channel.onopen = () => { this.tell({ hidden: document.hidden }); this.touched(); };
    channel.onmessage = ({ data }) => { this.next = JSON.parse(data as string) as StagePlace; void this.follow(); };
    channel.onclose = () => { if (this.channel !== channel) return; this.channel = null; useTimelineStore.getState().pause(); };
  }
  private tell(message: StageMessage): void { if (this.channel?.readyState === 'open') this.channel.send(JSON.stringify(message)); }

  /** Only the newest place counts: a fast scrub skips what it passed while this was busy. */
  private async follow(): Promise<void> {
    if (this.applying) return;
    this.applying = true;
    try {
      for (let place = this.next; place; place = this.next) {
        this.next = null;
        const before = this.place, media = useMediaStore.getState(); this.place = place;
        if (place.composition && place.composition !== media.activeCompositionId) {
          if (!media.compositions.some(item => item.id === place.composition)) continue;
          await media.openCompositionTab(place.composition);
        }
        const timeline = useTimelineStore.getState();
        if (timeline.loopPlayback !== place.loop || timeline.inPoint !== place.inPoint || timeline.outPoint !== place.outPoint) useTimelineStore.setState({ loopPlayback: place.loop, inPoint: place.inPoint, outPoint: place.outPoint });
        if (timeline.isPlaying && !place.playing) timeline.pause();
        // While playing, this clock leads; the other side follows the pictures.
        const moved = !before?.playing || before.seek !== place.seek;
        if (!place.playing || moved) jumpPlayhead(place.time);
        if (timeline.playbackSpeed !== place.speed) timeline.setPlaybackSpeed(place.speed);
        if (place.playing && !useTimelineStore.getState().isPlaying && moved) await timeline.play();
      }
    } catch (error) { log.warn('The remote editor could not be followed', error); }
    finally { this.applying = false; }
  }

  private touched(): void {
    this.change++;
    if (!this.channel) return;
    if (!this.moving) { this.moving = true; this.tell({ moving: true }); useSettingsStore.setState({ previewQuality: movingQuality() }); }
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.settle().catch(error => log.warn('No still picture for the remote editor', error)); }, QUIET_MS);
  }
  /** Standing still: the exact picture in full quality. Media that arrives later replaces it. */
  private async settle(): Promise<void> {
    const { change } = this, current = (): boolean => this.change === change && this.channel?.readyState === 'open' && !useTimelineStore.getState().isPlaying;
    if (!current()) return;
    this.moving = false; useSettingsStore.setState({ previewQuality: 1 });
    let sent: Uint8ClampedArray | null = null;
    for (let round = 0; round < RECHECKS && current(); round++) {
      let last: Uint8ClampedArray | null = null;
      for (const until = Date.now() + SETTLE_MS; current() && Date.now() < until;) {
        await wait(SAME_MS);
        const pixels = await renderHostPort.readPixels(), same = pixels && last && sameBytes(pixels, last);
        last = pixels; if (same && this.shown.exact(composition()?.frameRate ?? 30)) break;
      }
      if (last && current() && !(sent && sameBytes(sent, last))) { sent = last; await this.sendStill(last, current); }
      await wait(RECHECK_MS);
    }
  }
  private async sendStill(pixels: Uint8ClampedArray, current: () => boolean): Promise<void> {
    const { width, height } = renderHostPort.getOutputDimensions(), shown = composition();
    if (!shown || pixels.length !== width * height * 4) return;
    const canvas = new OffscreenCanvas(width, height); canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
    // A good picture at once, then the exact one.
    for (const options of [{ type: 'image/webp', quality: 0.9 }, { type: 'image/png' }]) {
      const blob = await canvas.convertToBlob(options), bytes = new Uint8Array(await blob.arrayBuffer()), { channel } = this;
      if (!current() || !channel) return;
      this.tell({ still: { composition: shown.id, frame: frameAt(position(), shown.frameRate), width, height, type: blob.type, size: bytes.length } });
      for (let at = 0; at < bytes.length; at += CHUNK) {
        while (channel.bufferedAmount > BUFFERED && channel.readyState === 'open') await new Promise<void>(resolve => { const timer = setTimeout(resolve, 500); channel.addEventListener('bufferedamountlow', () => { clearTimeout(timer); resolve(); }, { once: true }); });
        // The next message tells the other side that this one ends early.
        if (!current()) return;
        channel.send(bytes.slice(at, at + CHUNK));
      }
    }
  }
}

/** Edits that arrive meanwhile wait, as in every export. */
const exportHere: StagePage['export'] = async (id, settings, progress) => {
  const media = useMediaStore.getState(), timeline = useTimelineStore.getState();
  if (!media.compositions.some(item => item.id === id)) throw new Error('That computer does not have this composition.');
  if (media.activeCompositionId !== id) await media.openCompositionTab(id);
  const { runWebCodecsExport } = await import('../components/export/runners/webCodecsExportRunner');
  // Files come over from the tab around this one first.
  for (const until = Date.now() + MEDIA_MS; missingMedia().length && Date.now() < until;) await wait(100);
  if (missingMedia().length) throw new Error('That computer does not have all media of this composition.');
  timeline.startExport(settings.startTime, settings.endTime);
  try {
    const result = await withTimelineLinkedMedia(runWebCodecsExport, { ...settings, onExporter: () => {}, onProgress: progress, onTimelineProgress: timeline.setExportProgress });
    if (!result) throw new Error('The export was stopped.');
    return result;
  } finally { timeline.endExport(); }
};

let started = false;
export function startStage(): void {
  if (started) return;
  started = true;
  // Settings and layouts belong to the person at this computer.
  const nothing = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  for (const store of [useSettingsStore, useDockStore, useUiSettingsStore]) (store as unknown as { persist?: { setOptions(options: object): void } }).persist?.setOptions({ storage: nothing });
  void (async () => {
    await audioRoutingManager.setOutputDevice(SILENT_OUTPUT);
    if (!await projectFileService.restoreLastProject()) throw new Error('The project could not be opened');
    await loadProjectToStores(); startPresence(); startSharedMedia();
    const stage = new Stage();
    window.masterSelectsStage = {
      connect: channel => stage.connect(channel),
      export: exportHere,
      shape: () => { const { width, height } = pictureSize(); return `${width}x${height}`; },
      open: async () => {
        const { width, height } = pictureSize();
        return createProgramTap({ width, height: height + STRIP_HEIGHT, fps: FPS, includeMasterAudio: true, footer: { height: STRIP_HEIGHT, draw: (context, y) => { const shown = composition(); drawStrip(context, shown ? stage.shown.frame(shown.frameRate) : 0, shown?.id ?? '', y, width); } } }, { getSourceCanvas: () => stage.shown.canvas });
      },
    } satisfies StagePage;
  })().catch(error => log.error('The picture for a remote editor could not start', error));
}
