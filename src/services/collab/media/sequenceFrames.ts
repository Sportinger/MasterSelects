import type { GaussianSplatSequenceFrame, ModelSequenceFrame } from '../../../types/mediaSequences';
import type { MediaFile } from '../../../stores/mediaStore';
import {
  createMediaObjectUrl,
  getGaussianSplatSequenceFrameObjectUrlKey,
  getModelSequenceFrameObjectUrlKey,
} from '../../project/mediaObjectUrlManager';
import type { MediaOffer } from './mediaOffer';
import { storedName } from './originalDownload';

export interface FrameOffer {
  name: string;
  size: number;
}
type Sequenced = Pick<MediaFile, 'modelSequence' | 'gaussianSplatSequence'>;

/** The frames of a numbered 3D sequence; null for every other file. */
export const framesOf = (media: Sequenced): (ModelSequenceFrame | GaussianSplatSequenceFrame)[] | null =>
  media.modelSequence?.frames ?? media.gaussianSplatSequence?.frames ?? null;

/** The frames as files, if all of them are on this device. */
export function frameFiles(media: Sequenced): File[] | null {
  const files = framesOf(media)?.flatMap(({ file }) => (file instanceof File && file.size ? [file] : []));
  return files?.length && files.length === framesOf(media)!.length ? files : null;
}

/** Puts received frames into the sequence. Names, paths and timing stay what everybody shares. */
export function withFrameFiles(media: MediaFile, files: readonly File[]): Sequenced {
  const { id, modelSequence, gaussianSplatSequence } = media;
  if (modelSequence) {
    const frames = modelSequence.frames.map((frame, index) => ({
      ...frame,
      file: files[index]!,
      modelUrl: createMediaObjectUrl(id, getModelSequenceFrameObjectUrlKey(index), files[index]!),
    }));
    return { modelSequence: { ...modelSequence, frames } };
  }
  if (!gaussianSplatSequence) return {};
  const frames = gaussianSplatSequence.frames.map((frame, index) => ({
    ...frame,
    file: files[index]!,
    splatUrl: createMediaObjectUrl(id, getGaussianSplatSequenceFrameObjectUrlKey(index), files[index]!),
  }));
  return { gaussianSplatSequence: { ...gaussianSplatSequence, frames } };
}

export const frameName = (index: number, name: string): string => `${index}-${storedName(name)}`;
/** Two sequences can begin with the same frame. */
export const sequenceVersion = ({ id }: MediaFile, { version }: MediaOffer): string => `${version}-${id}`;

/** All frames from one folder, or null if one is missing or has another size. */
export async function framesIn(
  folder: FileSystemDirectoryHandle,
  offered: readonly FrameOffer[],
  nameOf: (frame: FrameOffer, index: number) => string,
): Promise<{ file: File; handle: FileSystemFileHandle }[] | null> {
  const frames: { file: File; handle: FileSystemFileHandle }[] = [];
  for (const [index, frame] of offered.entries()) {
    const handle = await folder.getFileHandle(nameOf(frame, index)).catch(() => null);
    const file = await handle?.getFile();
    if (!handle || file?.size !== frame.size) return null;
    frames.push({ file, handle });
  }
  return frames;
}
