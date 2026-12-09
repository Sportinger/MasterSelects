import type { MediaFile } from '../../../stores/mediaStore';
import type { ClipInteractionShellSpectralImageMediaRef } from '../interactionShell';

export function buildSpectralImageMediaRefs(
  files: readonly MediaFile[],
): readonly ClipInteractionShellSpectralImageMediaRef[] {
  return files
    .filter(file => file.type === 'image')
    .map(file => ({
      id: file.id,
      name: file.name,
      type: file.type,
      url: file.url,
      thumbnailUrl: file.thumbnailUrl,
    }));
}

/** The image selected in the Media panel: the Img button puts it on the marked spectral region. */
export function findSelectedSpectralImage(
  images: readonly ClipInteractionShellSpectralImageMediaRef[],
  selectedMediaIds: readonly string[],
): ClipInteractionShellSpectralImageMediaRef | null {
  const selectedId = selectedMediaIds.find(id => images.some(image => image.id === id));
  return images.find(image => image.id === selectedId) ?? null;
}
