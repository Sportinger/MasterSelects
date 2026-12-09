import { isCommentKey } from '../../collab/comments/commentKeys';
import { rootKey, type EntityReader } from '../../collab/operations/aggregate';
import type { EntityDTO, EntityKey, JsonValue } from '../project/repository/contracts';
import { decodeProjectDomains, PROJECT_ENTITY_KEY } from '../project/repository/domains/projectDomains';
import { entityDependencies, entityKey } from '../project/repository/domains/jsonBoundary';
import { decodeEntities } from '../project/repository/transaction/editorDomainProjection';
import type { LogicalEntityChange } from '../project/repository/transaction/ProjectTransactionCoordinator';
import type { ProjectFile } from '../project/types/project.types';
import { readAggregate } from '../../collab/operations/aggregate';

const MEDIA = entityKey('membership', 'project', 'media'),
  COMPOSITIONS = entityKey('membership', 'project', 'compositions');
export const idOfKey = (key: EntityKey): string => decodeURIComponent(key.split('/')[2] ?? '');
export function members(entities: EntityReader, list: EntityKey): EntityKey[] {
  const value = readAggregate(entities, list)?.value;
  return Array.isArray(value)
    ? value.flatMap(item =>
        item && typeof item === 'object' && !Array.isArray(item) && typeof item.$repositoryEntity === 'string'
          ? [item.$repositoryEntity]
          : [],
      )
    : [];
}
const difference = (a: readonly string[], b: readonly string[]): string[] => {
  const other = new Set(b);
  return a.filter(item => !other.has(item));
};

/** What a set of entity changes touches. Only these objects are decoded, so cost follows the edit, not the project. */
export interface ChangeFocus {
  before: EntityReader;
  after: EntityReader;
  media: EntityKey[];
  mediaList: boolean;
  /** Clips to decode per touched composition. */
  compositions: Map<string, Set<EntityKey>>;
  compositionList: boolean;
  /** Some domain outside media and compositions changed. */
  other: boolean;
}
export function focusChanges(changes: readonly LogicalEntityChange[], after: EntityReader): ChangeFocus {
  const old = new Map(changes.map(change => [change.entityKey, change.before]));
  const before: EntityReader = { get: key => (old.has(key) ? (old.get(key) ?? undefined) : after.get(key)) };
  const roots = new Set(changes.map(change => rootKey(change.entityKey)));
  const media = new Set<EntityKey>(),
    compositions = new Map<string, Set<EntityKey>>();
  const clipsOf = (id: string) => {
    let clips = compositions.get(id);
    if (!clips) {
      clips = new Set();
      compositions.set(id, clips);
    }
    return clips;
  };
  let other = false;
  for (const root of roots) {
    const [domain, encodedOwner, id] = root.split('/'),
      owner = decodeURIComponent(encodedOwner ?? '');
    if (domain === 'clip') clipsOf(owner).add(root);
    else if (domain === 'track') clipsOf(owner);
    else if (domain === 'composition') clipsOf(decodeURIComponent(id!));
    else if (domain === 'media') media.add(root);
    else if (domain === 'membership' && (id === 'clips' || id === 'tracks')) {
      const clips = clipsOf(owner);
      if (id === 'clips') {
        const was = members(before, root),
          is = members(after, root);
        for (const key of [...difference(is, was), ...difference(was, is)]) clips.add(key);
      }
    } else if (
      !isCommentKey(root) &&
      root !== MEDIA &&
      root !== COMPOSITIONS &&
      !root.startsWith('source-identity:') &&
      !root.startsWith('result:')
    )
      other = true;
  }
  for (const [list, add] of [
    [MEDIA, (key: EntityKey) => media.add(key)],
    [COMPOSITIONS, (key: EntityKey) => clipsOf(idOfKey(key))],
  ] as const) {
    if (roots.has(list)) {
      const was = members(before, list),
        is = members(after, list);
      for (const key of [...difference(is, was), ...difference(was, is)]) add(key);
    }
  }
  for (const [id, clips] of compositions) {
    const list = entityKey('membership', id, 'clips'),
      key = entityKey('composition', 'project', id),
      value = after.get(key)?.value;
    const isNew = !before.get(key) !== !after.get(key);
    // Projects from before saved durations derive the composition length from all clips.
    const legacy = typeof (value as { durationLocked?: unknown } | undefined)?.durationLocked !== 'boolean';
    if (isNew || legacy) for (const clip of [...members(before, list), ...members(after, list)]) clips.add(clip);
  }
  return {
    before,
    after,
    media: [...media],
    mediaList: roots.has(MEDIA),
    compositions,
    compositionList: roots.has(COMPOSITIONS),
    other,
  };
}

/** Decodes the touched objects of one side of a change into project form. */
export function decodeFocus(focus: ChangeFocus, side: 'before' | 'after', workspace: JsonValue): ProjectFile {
  const source = focus[side],
    entities = new Map<EntityKey, EntityDTO>();
  const only = (list: EntityKey, keys: readonly EntityKey[]): void => {
    entities.set(list, {
      type: 'domain-membership',
      schemaVersion: 1,
      value: keys.map(key => ({ $repositoryEntity: key })),
      references: [],
      blobs: [],
    });
    for (const key of keys) collect(key);
  };
  const collect = (key: EntityKey): void => {
    if (entities.has(key)) return;
    const entity = source.get(key);
    if (!entity) return;
    const {
      $sourceIdentity: _identity,
      $resultBindings: _bindings,
      ...value
    } = (
      entity.value && typeof entity.value === 'object' && !Array.isArray(entity.value) ? entity.value : {}
    ) as Record<string, JsonValue>;
    entities.set(key, entity);
    for (const dependency of entityDependencies(
      entity.value && typeof entity.value === 'object' && !Array.isArray(entity.value) ? value : entity.value,
    ))
      collect(dependency);
  };
  only(
    MEDIA,
    members(source, MEDIA).filter(key => focus.media.includes(key)),
  );
  const listed = new Set(members(source, COMPOSITIONS)),
    referenced = new Set<EntityKey>();
  for (const [id, clips] of focus.compositions) {
    if (!listed.has(entityKey('composition', 'project', id))) continue;
    const list = entityKey('membership', id, 'clips');
    only(
      list,
      members(source, list).filter(key => clips.has(key)),
    );
    for (const clip of clips) {
      const nested = (readAggregate(source, clip)?.value as { compositionId?: unknown } | undefined)?.compositionId;
      if (typeof nested === 'string') referenced.add(entityKey('composition', 'project', nested));
    }
  }
  const touched = [...listed].filter(key => focus.compositions.has(idOfKey(key)));
  // A nested composition only lends its length here.
  for (const key of referenced)
    if (listed.has(key) && !focus.compositions.has(idOfKey(key))) {
      only(entityKey('membership', idOfKey(key), 'clips'), []);
      touched.push(key);
    }
  only(COMPOSITIONS, touched);
  collect(PROJECT_ENTITY_KEY);
  return decodeProjectDomains(decodeEntities(entities), workspace, [], () => {});
}
