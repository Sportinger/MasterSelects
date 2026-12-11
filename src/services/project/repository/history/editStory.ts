import { compositionOf, readClips, readTracks, topFields } from '../../../../collab/operations/timelineState';
import type { EntityChange, EntityDTO, EntityKey, RecordReference, RepositoryProjection, RepositoryRecord, RevisionMetadata, RevisionPayload } from '../contracts';
import type { RepositorySession } from '../RepositorySession';
import { isAgentRevisionSource, isSystemRevisionSource } from '../transaction/historyNavigationPlan';
import { t } from '../../../../i18n';

export interface StoryClip { key: EntityKey; name: string; track: string; start: number; duration: number }
/** One edit of a composition, and the timeline right after it. */
export interface StoryStep { revisionId: string; label: string; author: string; agent: boolean; at: number; tracks: string[]; clips: StoryClip[]; changed: ReadonlySet<EntityKey> }
export interface EditStory { /** Oldest first. */ steps: StoryStep[]; /** Where older edits go on; null: this is the beginning. */ older: string | null }
type Request = Pick<RepositorySession['client'], 'request'>;
export const STORY_STEPS = 300;
const WALK = 2000;

/**
 * The way one composition took to a saved revision. Starts with the state of that revision and takes back one edit
 * after another, so it reads only what was changed, not every old project state.
 */
export async function readEditStory(client: Request, revisionId: string, composition: string, signal?: AbortSignal): Promise<EditStory> {
  const read = async (reference: RecordReference): Promise<RepositoryRecord> => client.request<RepositoryRecord>({ type: 'record', reference }, signal);
  const metadata = await client.request<RevisionMetadata | null>({ type: 'revision', revisionId }, signal);
  if (!metadata) throw new Error(t('This version is no longer available.'));
  const projection = await client.request<RepositoryProjection>({ type: 'projection', reference: metadata.reference, generation: 0 }, signal);
  const entities = new Map([...projection.entities].filter(([key]) => compositionOf(key) === composition));
  const steps: StoryStep[] = [];
  // Clips that an edit did not touch are the same objects in every step.
  let known = new Map<EntityKey, StoryClip>(), cursor: RecordReference | null = metadata.reference, next: string | null = revisionId;
  for (let walked = 0; cursor && steps.length < STORY_STEPS && walked < WALK; walked++) {
    const revision = (await read(cursor)).payload as unknown as RevisionPayload, blocks = await Promise.all((revision.changeBlocks ?? []).map(read));
    const changes = [...revision.changes, ...blocks.flatMap(block => (block.payload as unknown as { changes: EntityChange[] }).changes)].filter(change => compositionOf(change.entityKey) === composition);
    cursor = revision.parent; next = revision.parentRevisionId;
    if (!changes.length) continue;
    const changed = new Set(changes.map(change => change.entityKey.split('/block/')[0]!));
    if (!isSystemRevisionSource(revision.source)) {
      const clips = readClips(entities, composition).map(({ key, trackId, startTime, duration }) => known.get(key) ?? { key, track: trackId, start: startTime, duration, name: String(topFields(entities, key)?.name ?? 'Clip') });
      known = new Map(clips.map(clip => [clip.key, clip]));
      steps.push({ revisionId: revision.revisionId, label: revision.label, author: revision.author?.name ?? '', agent: revision.author?.kind === 'agent' || isAgentRevisionSource(revision.source), at: revision.createdAt, tracks: [...readTracks(entities, composition).keys()], clips, changed });
    }
    const before = await Promise.all(changes.map(async change => [change.entityKey, change.before && (await read(change.before)).payload as unknown as EntityDTO] as const));
    for (const [key, entity] of before) if (entity) entities.set(key, entity); else entities.delete(key);
    for (const key of changed) known.delete(key);
  }
  return { steps: steps.toReversed(), older: cursor ? next : null };
}
