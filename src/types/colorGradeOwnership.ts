import { appendNodeToChain, removeNodesFromChain } from './colorGraphChain';
import {
  cloneColorCorrectionState,
  ensureColorCorrectionState,
  type ColorCorrectionState,
  type ColorGradeVersion,
} from './colorCorrection';

export type ColorGradeMode = 'local' | 'remote';

/** Durable, source-owned grade data. Clip-local editor UI state is intentionally excluded. */
export interface RemoteColorGradeState {
  version: 1;
  enabled: boolean;
  activeVersionId: string;
  versions: ColorGradeVersion[];
}

export interface RemoteColorGradeClipLike {
  mediaFileId?: string;
  source?: { mediaFileId?: string } | null;
  colorGradeMode?: ColorGradeMode;
  colorCorrection?: ColorCorrectionState;
  localColorCorrection?: ColorCorrectionState;
}

export function getColorGradeSourceId(clip: RemoteColorGradeClipLike): string | undefined {
  return clip.source?.mediaFileId ?? clip.mediaFileId;
}

/** A version without its clip-only nodes; the chain is bridged so the shared nodes stay connected. */
function sharedVersion(version: ColorGradeVersion): ColorGradeVersion {
  const clipOnly = new Set(version.nodes.filter(node => node.scope === 'clip').map(node => node.id));
  return clipOnly.size === 0 ? version : removeNodesFromChain(version, clipOnly);
}

/** Puts a clip's own nodes of a version back after the shared nodes, spliced in front of the output. */
function withClipNodes(shared: ColorGradeVersion, own: ColorGradeVersion | undefined): ColorGradeVersion {
  const clipNodes = own?.nodes.filter(node => node.scope === 'clip') ?? [];
  if (clipNodes.length === 0) return shared;
  const ids = new Set(clipNodes.map(node => node.id));
  const base = removeNodesFromChain(shared, new Set(shared.nodes.filter(node => ids.has(node.id)).map(node => node.id)));
  const outputIndex = base.nodes.findIndex(node => node.type === 'output');
  const at = outputIndex < 0 ? base.nodes.length : outputIndex;
  let next: ColorGradeVersion = { ...base, nodes: [...base.nodes.slice(0, at), ...structuredClone(clipNodes), ...base.nodes.slice(at)] };
  for (const node of clipNodes) next = appendNodeToChain(next, node.id);
  return next;
}

export function extractRemoteColorGrade(
  correction: ColorCorrectionState | undefined,
): RemoteColorGradeState {
  const normalized = cloneColorCorrectionState(ensureColorCorrectionState(correction));
  return {
    version: 1,
    enabled: normalized.enabled,
    activeVersionId: normalized.activeVersionId,
    // Clip-only nodes stay with their clip; everything else is shared (2026-11-17).
    versions: normalized.versions.map(sharedVersion),
  };
}

export function applyRemoteColorGrade(
  current: ColorCorrectionState | undefined,
  remote: RemoteColorGradeState,
): ColorCorrectionState {
  const currentState = ensureColorCorrectionState(current);
  // Versions are shared by everything that shares the grade; which version is active stays with the
  // clip (a camera's projection and normal looks chosen per piece, 2026-11-17). A clip whose version
  // no longer exists, or that had no grade yet, takes the owner's active version.
  const keepsOwnVersion = current !== undefined && remote.versions.some(version => version.id === currentState.activeVersionId);
  const ownVersions = new Map(current === undefined ? [] : currentState.versions.map(version => [version.id, version] as const));
  const normalizedRemote = cloneColorCorrectionState(ensureColorCorrectionState({
    ...remote,
    versions: remote.versions.map(version => withClipNodes(version, ownVersions.get(version.id))),
    activeVersionId: keepsOwnVersion ? currentState.activeVersionId : remote.activeVersionId,
    ui: currentState.ui,
  }));
  return {
    ...normalizedRemote,
    ui: structuredClone(currentState.ui),
  };
}

/** The shared part of a grade: switching a clip's active version is not a change to share. */
export function remoteColorGradeFingerprint(grade: RemoteColorGradeState): string {
  return JSON.stringify({
    version: grade.version,
    enabled: grade.enabled,
    versions: grade.versions,
  });
}

export function remoteColorGradesEqual(
  left: RemoteColorGradeState | undefined,
  right: RemoteColorGradeState | undefined,
): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  return remoteColorGradeFingerprint(left) === remoteColorGradeFingerprint(right);
}

export function synchronizeRemoteGradeClips<T extends RemoteColorGradeClipLike>(
  clips: T[],
  mediaFileId: string,
  grade: RemoteColorGradeState,
): T[] {
  let changed = false;
  const nextClips = clips.map(clip => {
    if (clip.colorGradeMode !== 'remote' || getColorGradeSourceId(clip) !== mediaFileId) {
      return clip;
    }
    const currentGrade = extractRemoteColorGrade(clip.colorCorrection);
    if (remoteColorGradesEqual(currentGrade, grade)) {
      return clip;
    }
    changed = true;
    return {
      ...clip,
      colorCorrection: applyRemoteColorGrade(clip.colorCorrection, grade),
    };
  });
  return changed ? nextClips : clips;
}

export function updateClipColorCorrectionWithRemoteSync<
  T extends RemoteColorGradeClipLike & { id: string },
>(
  clips: T[],
  clipId: string,
  updater: (current: ColorCorrectionState | undefined) => ColorCorrectionState,
): T[] {
  const target = clips.find(clip => clip.id === clipId);
  if (!target) return clips;
  const colorCorrection = updater(target.colorCorrection);
  const updatedClips = clips.map(clip => clip.id === clipId
    ? { ...clip, colorCorrection }
    : clip);
  const mediaFileId = target.colorGradeMode === 'remote'
    ? getColorGradeSourceId(target)
    : undefined;
  return mediaFileId
    ? synchronizeRemoteGradeClips(updatedClips, mediaFileId, extractRemoteColorGrade(colorCorrection))
    : updatedClips;
}

export interface LabelGroupClipLike extends RemoteColorGradeClipLike {
  id: string;
  trackId: string;
  labelColor?: string;
  source?: { mediaFileId?: string; type?: string } | null;
}

/**
 * Adjustment layers with the same label color on the same track share one grade: editing one
 * updates all of them, keeping each clip's own UI state. Another track (for example a "single"
 * layer above) and uncolored clips stay independent (2026-11-16, Roman).
 */
export function synchronizeLabelGroupGrade<T extends LabelGroupClipLike>(clips: T[], clipId: string): T[] {
  const target = clips.find(clip => clip.id === clipId);
  const label = target?.labelColor;
  if (!target || !label || label === 'none' || target.source?.type !== 'motion-adjustment' || !target.colorCorrection) return clips;
  const grade = extractRemoteColorGrade(target.colorCorrection);
  let changed = false;
  const next = clips.map(clip => {
    if (clip.id === clipId || clip.trackId !== target.trackId || clip.labelColor !== label || clip.source?.type !== 'motion-adjustment') return clip;
    if (clip.colorCorrection && remoteColorGradesEqual(extractRemoteColorGrade(clip.colorCorrection), grade)) return clip;
    changed = true;
    return { ...clip, colorCorrection: applyRemoteColorGrade(clip.colorCorrection, grade) };
  });
  return changed ? next : clips;
}
