import type { TimelineClip } from '../../types/timeline';
import type { TimelineSourceType } from '../../types/timelineSource';
import { getFullFrameCanvas } from '../text/textCanvasFrameRegistry';
import { mediaRuntimeRegistry } from '../mediaRuntime/registry';
import type { PreviewFrame, PreviewRequest } from './previewTypes';
import { useTimelineStore } from '../../stores/timeline';
import { useMediaStore } from '../../stores/mediaStore';
import { renderTextFrame } from '../text/textFrameRuntime';
import { getLazyImageElementForClip, getLazyImageStatus, type LazyImageLookupContext } from '../timeline/lazyImageElements';
import { getLazyTimelineVideoElementForClip } from '../timeline/lazyMediaElements';
import { readMediaRuntimeState } from '../timeline/timelineRuntimeCoordinator';
import { nodePreviewTextureTap } from './NodePreviewTextureTap';
import { msg, t } from '../../i18n';

/** A loading image holds one of the scheduler's two image slots, so the wait stays short; the card then retries. */
const IMAGE_WAIT_MS = 3000;

const SOURCES_WITHOUT_PICTURE: Partial<Record<TimelineSourceType, string>> = {
  camera: msg('A camera has no picture'),
  light: msg('A light has no picture'),
  'motion-null': msg('A null has no picture'),
  'splat-effector': msg('An effector has no picture'),
  midi: msg('A MIDI clip has no picture'),
  score: msg('A score has no picture'),
};

/** Explains cards of scene controllers, which never render a layer of their own. */
export function withoutPicturePreview(request: PreviewRequest, clip: TimelineClip): PreviewFrame | undefined {
  const label = clip.source && SOURCES_WITHOUT_PICTURE[clip.source.type];
  return label ? missing(request, label) : undefined;
}

function missing(request: PreviewRequest, label: string): PreviewFrame {
  return { key: request.key, revision: request.revision, time: request.time, status: 'missing', label };
}

function imageLookup(onImageStatusChange?: () => void): LazyImageLookupContext {
  const files = readMediaRuntimeState(useMediaStore).files;
  return { now: performance.now(), mediaFileById: new Map(files.map(file => [file.id, file])),
    mediaFileByName: new Map(files.filter(file => file.name).map(file => [file.name, file])), onImageStatusChange };
}

/** The still the renderer uses: attached to the clip, or the shared lazy element behind its URL or file. */
async function stillImage(clip: TimelineClip): Promise<HTMLImageElement | string> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  await new Promise<void>(resolve => {
    timeout = setTimeout(resolve, IMAGE_WAIT_MS);
    const image = getLazyImageElementForClip(imageLookup(() => resolve()), clip);
    if (image || getLazyImageStatus(clip.id) !== 'loading') resolve();
  });
  clearTimeout(timeout);
  const image = getLazyImageElementForClip(imageLookup(), clip);
  if (image?.complete && image.naturalWidth) return image;
  const status = getLazyImageStatus(clip.id);
  return image || status === 'loading' ? msg('Image is still loading') : status === 'error' ? msg('Image could not be decoded') : msg('Image file unavailable');
}

/** Compositions, shapes and other sources that only exist as a rendered layer: tap it before its effects. */
export function renderedSourcePreview(request: PreviewRequest, clip: TimelineClip): Promise<PreviewFrame> {
  const inScene = clip.is3D || request.port?.type === 'geometry';
  return nodePreviewTextureTap.request(`${inScene ? 'scene' : 'source'}:${clip.id}`, request);
}

/** Borrow the presented frame. This viewer never seeks a decoder or creates a video element. */
export async function sourcePreview(request: PreviewRequest, clip: TimelineClip, sourceTime: number): Promise<PreviewFrame> {
  const source = clip.source;
  const withoutPicture = withoutPicturePreview(request, clip);
  if (withoutPicture) return withoutPicture;
  const still = source?.type === 'image' ? await stillImage(clip) : undefined;
  if (typeof still === 'string') return missing(request, still);
  const state = useTimelineStore.getState(), keys = state.clipKeyframes.get(clip.id) ?? [];
  const localTime = Math.max(0, Math.min(clip.duration, request.time - clip.startTime));
  const bounds = keys.some(key => key.property.startsWith('textBounds.')) ? state.getInterpolatedTextBounds(clip.id, localTime) : undefined;
  const rawTextCanvas = source?.type === 'text' ? renderTextFrame(clip, keys, localTime, bounds) : source?.textCanvas;
  const textCanvas = rawTextCanvas ? getFullFrameCanvas(rawTextCanvas) : undefined;
  const provider = source?.runtimeSessionKey && source.runtimeSourceId ? mediaRuntimeRegistry.getRuntime(source.runtimeSourceId)?.getSessionFrameProvider(source.runtimeSessionKey) : null;
  const videoFrame = provider?.getCurrentFrame() ?? source?.webCodecsPlayer?.getCurrentFrame();
  const element = source?.videoElement ?? getLazyTimelineVideoElementForClip(clip);
  const video = element && element.readyState >= 2 && element.videoWidth ? element : undefined;
  const input = videoFrame ?? video ?? still ?? textCanvas;
  if (!input) return renderedSourcePreview(request, clip);
  const width = videoFrame?.displayWidth ?? video?.videoWidth ?? still?.naturalWidth ?? textCanvas?.width ?? 1;
  const height = videoFrame?.displayHeight ?? video?.videoHeight ?? still?.naturalHeight ?? textCanvas?.height ?? 1;
  const scale = Math.min(request.width / Math.max(1, width), request.height / Math.max(1, height));
  const presentedTime = videoFrame ? videoFrame.timestamp / 1e6 : video?.currentTime;
  const owned = videoFrame?.clone();
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(owned ?? input, { resizeWidth: Math.max(1, Math.round(width * scale)), resizeHeight: Math.max(1, Math.round(height * scale)), resizeQuality: 'low' }); }
  finally { owned?.close(); }
  const stale = presentedTime !== undefined && Math.abs(presentedTime - sourceTime) > 0.12;
  return { key: request.key, revision: request.revision, time: request.time, bitmap, aspectRatio: width / height,
    status: stale ? 'stale' : 'live', label: stale ? t('Held frame · {time}s', { time: presentedTime.toFixed(2) }) : msg('Source') };
}
