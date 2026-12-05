import type { EntityDTO } from '../../contracts';
import type { ProjectFile } from '../../../types/project.types';
import { encodeProjectDomains } from '../../domains/projectDomains';
import type { DomainMutationPlan } from '../domainMutationAdapter';
import { existingAggregate, object } from './aggregatePlan';

/** Empty skeleton is used only for encoding touched DTOs. It is never published. */
export function projectSkeleton(fields: Partial<ProjectFile> = {}): ProjectFile {
  return { version: 1, name: '', createdAt: '', updatedAt: '', settings: { width: 1920, height: 1080, frameRate: 30, sampleRate: 48000 },
    media: [], compositions: [], folders: [], activeCompositionId: null, openCompositionIds: [], expandedFolderIds: [], ...fields };
}
export interface EncodedPatchOptions {
  /**
   * The fields carry the complete value of every owned key, so its workspace views are replaced
   * as a whole: a key whose workspace part became empty clears its stored view (with nothing
   * stored, queueEditorRepositoryView writes nothing). Without this, decoding merges the old
   * workspace fields back into the new content: the last removed MIDI parameter binding returned
   * after a reload as a fragment `{ currentValue }` and broke every incoming MIDI message.
   * Keys encoded from a skeleton and granularized afterwards must not set it.
   */
  replaceWorkspace?: boolean;
}
export function encodedPatch(plan: DomainMutationPlan, entities: ReadonlyMap<string, EntityDTO>, fields: Partial<ProjectFile>,
  keys: readonly string[], options: EncodedPatchOptions = {}): void {
  const encoded = encodeProjectDomains(projectSkeleton(fields));
  for (const key of keys) plan.aggregates.push({ key, before: existingAggregate(entities, key), after: existingAggregate(encoded.entities, key) });
  const workspace = object(encoded.workspace);
  // Local patches preserve durable/resolver/cache distinctions established by the codecs.
  for (const category of ['fields', 'resolvers', 'nested']) {
    const values = object(workspace[category]);
    for (const [key, value] of Object.entries(values)) {
      if (keys.some(owned => key === owned || key.startsWith(`${owned}/`))) plan.views.push({ key: `codec/${category}/${key}`, value: value as import('../../contracts').JsonValue });
    }
    if (options.replaceWorkspace) for (const owned of keys) if (!(owned in values)) plan.views.push({ key: `codec/${category}/${owned}`, value: {} });
  }
  plan.journals.push(...encoded.journals.map(({ id, value }) => ({ id, value })));
}
