import { readStrip, STRIP_BLOCKS, STRIP_HEIGHT } from '../../../collab/media/frameStrip';
import { hasCollabFeature, useCollabStore } from '../../../stores/collabStore';
import { useMediaStore } from '../../../stores/mediaStore';
import { useTimelineStore } from '../../../stores/timeline';
import { useUiSettingsStore } from '../../../stores/uiSettingsStore';
import { SILENT_OUTPUT } from '../../audio/routing/outputDeviceRouting';
import { audioRoutingManager } from '../../audioRoutingManager';
import {
  clearInternalPlaybackHold,
  getPlayheadPosition,
  playheadState,
  updateInternalPosition,
} from '../../layerBuilder';
import { mediaNeedsRelink } from '../../project/relinkMedia';
import { getActiveProject } from '../editorCollab';
import type { PictureLinks, PictureState } from '../pictureLinks';
import { usedMedia } from './usedMedia';
import { videoLag } from './videoLag';
import { renderHostPort } from '../../render/renderHostPort';
import { frameAt, streamSize, type StageMessage, type StagePlace, type StageStill } from './stageProtocol';
import { t } from '../../../i18n';

const LOOK_MS = 500,
  PATIENCE_MS = 4000,
  LEAVE_MS = 700,
  SAME_PLACE_S = 0.1,
  AGAIN_MS = 20_000,
  MAX_IDS = 200,
  NEAR_S = 0.5,
  ARRIVE_MS = 2000,
  HOLD = 'remote-picture';
const composition = () => {
  const { compositions, activeCompositionId } = useMediaStore.getState();
  return compositions.find(item => item.id === activeCompositionId) ?? null;
};
const position = (): number => getPlayheadPosition(useTimelineStore.getState().playheadPosition);

/** Media the open composition shows or plays and this device has no picture or sound of. */
export function missingMedia(): string[] {
  const missing = useMediaStore.getState().files.filter(mediaNeedsRelink);
  if (!missing.length) return [];
  const used = usedMedia(useTimelineStore.getState().clips);
  return missing.flatMap(file => (used.has(file.id) ? [file.id] : [])).slice(0, MAX_IDS);
}

/**
 * Shows what a computer with the media renders, while this device lacks some of it or the person chose that computer. The own timeline stays the one
 * that is edited; only the picture and the sound come from there. Ends by itself when the media is here.
 */
export class RemotePicture {
  private readonly video = document.createElement('video');
  private readonly strip = new OffscreenCanvas(STRIP_BLOCKS, 1).getContext('2d', { willReadFrequently: true })!;
  private readonly picture = new OffscreenCanvas(2, 2);
  private readonly canvases = new Set<HTMLCanvasElement>();
  private readonly tried = new Map<string, number>();
  private device: string | null = null;
  private channel: RTCDataChannel | null = null;
  private sent = '';
  private seek = 0;
  private frame = -1;
  private revision = playheadState.frameHistoryEventRevision;
  private anchor = { time: 0, at: 0, reached: false };
  private still: (StageStill & { bitmap: ImageBitmap }) | null = null;
  private incoming: { still: StageStill; parts: ArrayBuffer[]; size: number } | null = null;
  private since = 0;
  private had = 0;
  private silent = false;
  private readonly timer = setInterval(() => this.look(), LOOK_MS);
  private request = 0;
  private readonly links: PictureLinks;
  constructor(links: PictureLinks) {
    this.links = links;
    this.video.playsInline = true;
    this.video.autoplay = true;
  }
  /** The person moves the playhead while it plays. */
  private readonly unsubscribe = useTimelineStore.subscribe(
    state => state.playheadPosition,
    time => {
      const { frameHistoryEventRevision, frameHistoryDiscontinuity } = playheadState;
      if (frameHistoryEventRevision === this.revision) return;
      this.revision = frameHistoryEventRevision;
      if (frameHistoryDiscontinuity === 'seek' && playheadState.heldPlaybackClipId === HOLD) this.hold(time);
    },
  );
  /** Draws into this canvas as long as it is shown. */
  attach(canvas: HTMLCanvasElement): () => void {
    this.canvases.add(canvas);
    this.draw();
    return () => {
      this.canvases.delete(canvas);
    };
  }
  dispose(): void {
    clearInterval(this.timer);
    this.unsubscribe();
    this.leave();
  }

  private look(): void {
    const { pictureFrom, room } = useCollabStore.getState(),
      now = Date.now();
    if (this.device && pictureFrom && this.device !== pictureFrom) this.leave();
    const missing = pictureFrom ? [...usedMedia(useTimelineStore.getState().clips)].slice(0, MAX_IDS) : missingMedia();
    if (!pictureFrom && !missing.length) {
      this.since = 0;
      if (!this.device) return;
      // Until the own preview shows this place, the picture from there stays.
      const lag = videoLag();
      if (lag === null || Math.abs(lag) > SAME_PLACE_S) {
        this.had = 0;
        renderHostPort.requestNewFrameRender();
        return;
      }
      this.had ||= now;
      if (now - this.had > LEAVE_MS) this.leave();
      return;
    }
    this.had = 0;
    this.since ||= now;
    // Previews of the media usually arrive within this time.
    if (this.device || (!pictureFrom && now - this.since < PATIENCE_MS)) return;
    const self = getActiveProject()?.record?.deviceId;
    const next = (hasCollabFeature('picture') ? (room?.peers ?? []) : []).find(
      peer =>
        peer.deviceId !== self &&
        (!pictureFrom || peer.deviceId === pictureFrom) &&
        now - (this.tried.get(peer.deviceId) ?? 0) > AGAIN_MS,
    );
    if (!next) return;
    this.tried.set(next.deviceId, now);
    this.device = next.deviceId;
    this.links.watch(next.deviceId, state => this.changed(next.deviceId, state), {
      missing,
      channel: channel => this.connect(channel),
    });
  }
  private changed(device: string, state: PictureState): void {
    if (this.device !== device) return;
    if (state.state === 'ended' || state.state === 'unreachable') {
      this.device = null;
      this.close();
      if (useCollabStore.getState().pictureFrom === device)
        useCollabStore.setState(store => ({
          pictureFrom: null,
          messages: [
            ...store.messages,
            {
              id: crypto.randomUUID(),
              text: t('The picture from the other computer is not available'),
              detail:
                t('It is not reachable directly, lacks the media, nobody allowed it there, or it already renders for two others. The preview runs on this device again.'),
            },
          ],
        }));
      return;
    }
    if (state.state !== 'live') return;
    const { room } = useCollabStore.getState(),
      member = room?.peers.find(peer => peer.deviceId === device)?.memberId;
    useCollabStore.setState({
      remotePicture: {
        from:
          member && member === useCollabStore.getState().member?.memberId
            ? 'your other device'
            : `${room?.members.find(item => item.memberId === member)?.name ?? 'Guest'}’s computer`,
        hidden: false,
      },
    });
    if (this.video.srcObject !== state.stream) {
      this.video.srcObject = state.stream;
      void this.listen();
      this.watchFrames();
    }
    this.tick();
  }
  /** The sound comes from there too; what is here would be heard twice. */
  private async listen(): Promise<void> {
    audioRoutingManager.ensureSharedContext();
    this.silent = await audioRoutingManager.setOutputDevice(SILENT_OUTPUT).catch(() => false);
    this.video.muted = !this.silent;
    await this.video.play().catch(() => {
      this.video.muted = true;
      return this.video.play().catch(() => {});
    });
  }
  private leave(): void {
    if (!this.device) return;
    this.device = null;
    this.links.unwatch();
    this.close();
  }
  private close(): void {
    cancelAnimationFrame(this.request);
    this.request = 0;
    this.video.srcObject = null;
    this.channel = null;
    this.sent = '';
    this.frame = -1;
    this.incoming = null;
    this.still?.bitmap.close();
    this.still = null;
    if (playheadState.heldPlaybackClipId === HOLD) {
      updateInternalPosition(playheadState.position);
      clearInternalPlaybackHold(HOLD);
    }
    if (this.silent) {
      this.silent = false;
      void audioRoutingManager.setOutputDevice(useUiSettingsStore.getState().audioOutputDeviceId);
    }
    useCollabStore.setState({ remotePicture: null });
  }
  private connect(channel: RTCDataChannel): void {
    this.channel = channel;
    this.sent = '';
    channel.binaryType = 'arraybuffer';
    channel.onmessage = ({ data }) => {
      if (this.channel !== channel) return;
      if (typeof data !== 'string') {
        void this.collect(data as ArrayBuffer);
        return;
      }
      const message = JSON.parse(data) as StageMessage;
      this.incoming = null;
      if ('still' in message) this.incoming = { still: message.still, parts: [], size: 0 };
      else if ('hidden' in message) {
        const { remotePicture } = useCollabStore.getState();
        if (remotePicture) useCollabStore.setState({ remotePicture: { ...remotePicture, hidden: message.hidden } });
      } else if ('ended' in message) {
        if (useTimelineStore.getState().isPlaying) useTimelineStore.getState().pause();
      } else {
        this.still?.bitmap.close();
        this.still = null;
      }
    };
  }
  private async collect(part: ArrayBuffer): Promise<void> {
    const { incoming } = this;
    if (!incoming) return;
    incoming.parts.push(part);
    incoming.size += part.byteLength;
    if (incoming.size < incoming.still.size) return;
    this.incoming = null;
    const { channel } = this,
      bitmap = await createImageBitmap(new Blob(incoming.parts, { type: incoming.still.type }), {
        colorSpaceConversion: 'none',
      });
    if (this.channel !== channel) {
      bitmap.close();
      return;
    }
    this.still?.bitmap.close();
    this.still = { ...incoming.still, bitmap };
    this.draw();
  }

  /** Tells the other computer where this person is, once per drawn frame at most. */
  private tick(): void {
    if (this.request) cancelAnimationFrame(this.request);
    this.request = requestAnimationFrame(() => {
      this.request = 0;
      if (this.device) this.tick();
    });
    const timeline = useTimelineStore.getState(),
      playing = timeline.isPlaying && playheadState.isUsingInternalPosition,
      time = position();
    if (playing && playheadState.heldPlaybackClipId !== HOLD) this.hold(time);
    const place: StagePlace = {
        composition: composition()?.id ?? null,
        time: playing ? this.anchor.time : time,
        playing,
        seek: this.seek,
        speed: timeline.playbackSpeed,
        loop: timeline.loopPlayback,
        inPoint: timeline.inPoint,
        outPoint: timeline.outPoint,
      },
      text = JSON.stringify(place);
    if (text === this.sent || this.channel?.readyState !== 'open') return;
    this.sent = text;
    this.channel.send(text);
    this.draw();
  }
  /** The playhead waits here until pictures from this place arrive. */
  private hold(time: number): void {
    this.anchor = { time, at: Date.now(), reached: false };
    this.seek++;
    playheadState.position = time;
    playheadState.heldPlaybackPosition = time;
    playheadState.heldPlaybackClipId = HOLD;
  }
  private watchFrames(): void {
    const { srcObject } = this.video;
    this.video.requestVideoFrameCallback(() => {
      if (this.video.srcObject !== srcObject || !srcObject) return;
      this.frameArrived();
      this.watchFrames();
    });
  }
  private frameArrived(): void {
    const { video, strip, picture } = this,
      shown = composition();
    if (!shown || !video.videoWidth) return;
    // One copy for both: the element may move on between two reads.
    const image = typeof VideoFrame === 'undefined' ? null : new VideoFrame(video, { timestamp: 0 }),
      source = image ?? video;
    const width = image?.displayWidth ?? video.videoWidth,
      total = image?.displayHeight ?? video.videoHeight;
    // The browser may scale the whole picture down; the strip keeps its share of the height.
    const size = streamSize(shown),
      height = Math.round((total * size.height) / (size.height + STRIP_HEIGHT));
    strip.imageSmoothingEnabled = false;
    strip.drawImage(source, 0, height + (total - height) / 4, width, (total - height) / 2, 0, 0, STRIP_BLOCKS, 1);
    const frame = readStrip(strip.getImageData(0, 0, STRIP_BLOCKS, 1).data, shown.id);
    if (frame !== null) {
      if (picture.width !== width || picture.height !== height) {
        picture.width = width;
        picture.height = height;
      }
      picture.getContext('2d')!.drawImage(source, 0, 0, width, height, 0, 0, width, height);
    }
    image?.close();
    if (frame === null) return;
    this.frame = frame;
    // The playhead stands on the picture that is seen.
    const time = frame / shown.frameRate,
      { anchor } = this;
    if (useTimelineStore.getState().isPlaying && playheadState.heldPlaybackClipId === HOLD) {
      anchor.reached ||= this.arrived(time);
      if (!anchor.reached) return;
      if (time < playheadState.position) playheadState.position = time; // a loop starts again
      playheadState.heldPlaybackPosition = time;
    }
    this.draw();
  }
  /** A picture from before the jump must not pull the playhead back. */
  private arrived(time: number): boolean {
    const { anchor } = this,
      waited = Date.now() - anchor.at,
      { playbackSpeed } = useTimelineStore.getState();
    const ahead = (time - anchor.time) * Math.sign(playbackSpeed || 1);
    return waited > ARRIVE_MS || (ahead > -NEAR_S && ahead < NEAR_S + (waited / 1000) * Math.abs(playbackSpeed));
  }
  private draw(): void {
    const shown = composition(),
      still =
        this.still &&
        shown?.id === this.still.composition &&
        this.still.frame === frameAt(position(), shown.frameRate) &&
        !useTimelineStore.getState().isPlaying
          ? this.still
          : null;
    const source = still?.bitmap ?? (this.frame >= 0 ? this.picture : null);
    if (!source) return;
    for (const canvas of this.canvases) {
      if (canvas.width !== source.width || canvas.height !== source.height) {
        canvas.width = source.width;
        canvas.height = source.height;
      }
      canvas.dataset.frame = String(still?.frame ?? this.frame);
      canvas.dataset.quality = still ? still.type : 'stream';
      canvas.getContext('2d')!.drawImage(source, 0, 0);
    }
  }
}
