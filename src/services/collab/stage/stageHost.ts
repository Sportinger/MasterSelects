import type { ProgramTapHandle } from '../../liveStream/streamTypes';
import { Logger } from '../../logger';
import type { IceServer } from '../../../collab/room/roomProtocol';
import type { JsonValue } from '../../project/repository/contracts';
import { PictureLinks, type PictureSource } from '../pictureLinks';
import { STAGE_PATH, type StagePage } from './stageProtocol';

const log = Logger.create('StageHost');
const READY_MS = 40_000, KEEP_MS = 3000, MAX_STAGES = 2;

/** A second editor inside this page, with its own playhead and renderer. The person here does not see or hear it. */
export class StageFrame implements PictureSource {
  private frame: HTMLIFrameElement | null = null;
  private page: StagePage | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  shape = (): string => this.page?.shape() ?? '';
  channel = (channel: RTCDataChannel): void => { this.page?.connect(channel); };
  async open(): Promise<ProgramTapHandle> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const page = await this.start(), handle = await page.open();
    return { ...handle, close: () => { handle.close(); this.timer ??= setTimeout(() => this.remove(), KEEP_MS); } };
  }
  async start(): Promise<StagePage> { return this.page ??= await this.load(); }
  remove(): void { if (this.timer) clearTimeout(this.timer); this.timer = null; this.frame?.remove(); this.frame = null; this.page = null; }
  private async load(): Promise<StagePage> {
    const frame = this.frame = document.createElement('iframe');
    frame.src = STAGE_PATH; frame.allow = 'autoplay'; frame.tabIndex = -1; frame.setAttribute('aria-hidden', 'true');
    // Inside the window and not `display: none`: browsers stop drawing in frames nobody could see.
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;border:0;opacity:0.01;pointer-events:none;z-index:-1';
    document.body.append(frame);
    for (const until = Date.now() + READY_MS; Date.now() < until && this.frame === frame; await new Promise(resolve => setTimeout(resolve, 100))) {
      const page = frame.contentWindow?.masterSelectsStage;
      if (page) return page;
    }
    this.remove(); throw new Error('The picture for a remote editor could not start');
  }
}

/** Renders for people who edit this project elsewhere without having its media. */
export class StageHost {
  private readonly stages = new Map<string, { links: PictureLinks; frame: StageFrame }>();
  private iceServers: readonly IceServer[] = [];
  private readonly send: (to: string, data: JsonValue) => void;
  private readonly changed: () => void;
  /** Whether this device may and can render for the other one. */
  private readonly admits: (device: string, missing: readonly string[]) => boolean;
  constructor(send: (to: string, data: JsonValue) => void, admits: (device: string, missing: readonly string[]) => boolean, changed: () => void) { this.send = send; this.admits = admits; this.changed = changed; }
  configure(iceServers: readonly IceServer[]): void { this.iceServers = iceServers; for (const { links } of this.stages.values()) links.configure(iceServers); }
  connected(): string[] { return [...this.stages].flatMap(([device, { links }]) => links.connected().length ? [device] : []); }
  signal(from: string, data: JsonValue): void {
    const wanted = PictureLinks.wanted(data, 'stage-host');
    if (wanted && !this.stages.has(from)) {
      for (const [device, { links }] of this.stages) if (!links.connected().length) this.gone(device);
      if (this.stages.size >= MAX_STAGES || !this.admits(from, wanted)) { this.send(from, { 'stage-view': { failed: true } }); return; }
      const frame = new StageFrame(), links = new PictureLinks(this.send, { open: () => frame.open(), shape: frame.shape, channel: frame.channel, watchers: this.changed }, { sends: 'stage-view', hears: 'stage-host' });
      links.configure(this.iceServers); this.stages.set(from, { links, frame }); log.info('Rendering for a remote editor');
    }
    this.stages.get(from)?.links.signal(from, data);
  }
  gone(device: string): void { const stage = this.stages.get(device); if (!stage) return; this.stages.delete(device); stage.links.dispose(); stage.frame.remove(); this.changed(); }
  dispose(): void { for (const device of [...this.stages.keys()]) this.gone(device); }
}
