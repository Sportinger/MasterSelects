import { canonicalProjectKeyframe } from '../../projectKeyframeCodec';
import type { ProjectFile } from '../../types/project.types';
import type { ProjectClip } from '../../types/composition.types';
import { RepositoryError } from '../contracts';
import { encodeProjectDomains, type EncodedProjectDomains } from '../domains/projectDomains';
import { Logger } from '../../../logger';

const log = Logger.create('LegacyProjectImport');

/** Older packages persisted runtime keyframes; canonical membership owns their clip ID. */
export function normalizeLegacyClipKeyframes(clip: ProjectClip): ProjectClip {
  let changed = false;
  const keyframes = clip.keyframes.map(frame => {
    const legacy = frame as typeof frame & { clipId?: unknown };
    if (!Object.hasOwn(legacy, 'clipId')) return frame;
    if (legacy.clipId !== clip.id) throw new RepositoryError('corrupt', 'Legacy keyframe belongs to a different clip');
    changed = true;
    // Every authored curve/link field survives. encodeLegacyProject reports unknown fields.
    return canonicalProjectKeyframe(legacy);
  });
  return changed ? { ...clip, keyframes } : clip;
}

/** Detached canonical conversion; original package bytes and source evidence are untouched. */
export function normalizeLegacyProjectForRepository(project: ProjectFile): ProjectFile {
  let changed = false;
  const compositions = project.compositions.map(composition => {
    const clips = composition.clips.map(normalizeLegacyClipKeyframes);
    if (clips.every((clip, index) => clip === composition.clips[index])) return composition;
    changed = true; return { ...composition, clips };
  });
  return changed ? { ...project, compositions } : project;
}

/**
 * Encodes an old package. Fields the editor no longer stores (such as `youtube`, the saved search results every
 * project carried from January to June 2026) are left out and named in the log instead of refusing the project;
 * the original project file stays in the repository byte for byte.
 */
export function encodeLegacyProject(project: ProjectFile): EncodedProjectDomains {
  const skipped = new Map<string, number>();
  const encoded = encodeProjectDomains(normalizeLegacyProjectForRepository(project), {
    onUnknownField: path => { const field = path.replace(/\/\d+(?=\/|$)/g, '/*'); skipped.set(field, (skipped.get(field) ?? 0) + 1); },
  });
  if (skipped.size) log.warn('Old project: fields this version no longer stores were left out; the original file is kept', Object.fromEntries(skipped));
  return encoded;
}
