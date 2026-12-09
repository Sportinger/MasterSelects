import type {
  BlobReference,
  EntityDTO,
  EntityKey,
  JsonValue,
  RecordReference,
} from '../../services/project/repository/contracts';
import { encodeAggregate } from '../../services/project/repository/domains/jsonBoundary';
import { canonicalJson } from '../../services/project/repository/segments/canonical';

export type JsonObject = { [key: string]: JsonValue };
export interface EntityReader {
  get(key: EntityKey): EntityDTO | undefined;
}
/** One logical object: its repository entity with the structural blocks resolved. */
export interface Aggregate {
  type: string;
  value: JsonValue;
  blobs: BlobReference[];
  references: RecordReference[];
}
export interface EntityWrite {
  entityKey: EntityKey;
  before: EntityDTO | null;
  after: EntityDTO | null;
}

/** Bindings the repository stores beside the encoded value, also when that value is a block shape. */
const BINDINGS = ['$sourceIdentity', '$resultBindings'] as const;

export const isObject = (value: JsonValue | undefined): value is JsonObject =>
  !!value && typeof value === 'object' && !Array.isArray(value);
export const rootKey = (key: EntityKey): EntityKey => key.split('/block/')[0]!;
export function sameJson(a: JsonValue | undefined, b: JsonValue | undefined): boolean {
  return (
    a === b ||
    (a !== undefined &&
      b !== undefined &&
      typeof a === 'object' &&
      typeof b === 'object' &&
      canonicalJson(a) === canonicalJson(b))
  );
}

/** Equal content. Where the records of an entity lie on this disk is not content. */
export function sameContent(a: EntityDTO | null | undefined, b: EntityDTO | null | undefined): boolean {
  return a === b || (!!a && !!b && canonicalJson({ ...a, references: [] }) === canonicalJson({ ...b, references: [] }));
}

/** Resolves structural blocks of `key` only; references to other objects stay references. Collects the blocks read. */
function unpackOwned(key: EntityKey, entities: EntityReader, blocks: Set<EntityKey>): JsonValue {
  const read = (id: EntityKey): JsonValue => {
    const entity = entities.get(id);
    if (!entity) throw new TypeError(`Missing structural block: ${id}`);
    if (id !== key) {
      if (blocks.has(id)) throw new TypeError(`Repeated structural block: ${id}`);
      blocks.add(id);
    }
    return unpack(entity.value);
  };
  const unpack = (value: JsonValue): JsonValue => {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(unpack);
    if (typeof value.$repositoryEntity === 'string')
      return value.$repositoryEntity.startsWith(`${key}/block/`) ? read(value.$repositoryEntity) : value;
    if (value.$repositoryShape === 'string') return (unpack(value.blocks!) as string[]).join('');
    if (value.$repositoryShape === 'array') return (unpack(value.blocks!) as JsonValue[][]).flat();
    if (value.$repositoryShape === 'object') return Object.fromEntries(unpack(value.entries!) as [string, JsonValue][]);
    return Object.fromEntries(Object.entries(value).map(([name, child]) => [name, unpack(child)]));
  };
  return read(key);
}

export function readAggregate(entities: EntityReader, key: EntityKey): Aggregate | null {
  const root = entities.get(key);
  if (!root) return null;
  let value = unpackOwned(key, entities, new Set());
  if (isObject(root.value) && isObject(value)) {
    const bindings = BINDINGS.filter(name => name in (root.value as JsonObject));
    if (bindings.length)
      value = { ...value, ...Object.fromEntries(bindings.map(name => [name, (root.value as JsonObject)[name]!])) };
  }
  return { type: root.type, value, blobs: root.blobs, references: root.references };
}

function encode(key: EntityKey, aggregate: Aggregate): Map<EntityKey, EntityDTO> {
  let value = aggregate.value,
    bindings: JsonObject | null = null;
  if (isObject(value) && BINDINGS.some(name => name in (value as JsonObject))) {
    const rest = { ...value };
    bindings = {};
    for (const name of BINDINGS)
      if (name in rest) {
        bindings[name] = rest[name]!;
        delete rest[name];
      }
    value = rest;
  }
  const encoded = encodeAggregate(key, aggregate.type, value, aggregate.blobs);
  const root = encoded.get(key)!;
  encoded.set(key, {
    ...root,
    value: bindings ? { ...(root.value as JsonObject), ...bindings } : root.value,
    references: aggregate.references,
  });
  return encoded;
}

/** Entity writes that turn the stored object into `next` (null deletes it). Unchanged blocks are not written. */
export function aggregateWrites(entities: EntityReader, key: EntityKey, next: Aggregate | null): EntityWrite[] {
  const previous = new Set<EntityKey>();
  if (entities.get(key)) {
    unpackOwned(key, entities, previous);
    previous.add(key);
  }
  const encoded = next ? encode(key, next) : new Map<EntityKey, EntityDTO>();
  const writes: EntityWrite[] = [];
  for (const [entityKey, after] of encoded) {
    const before = entities.get(entityKey) ?? null;
    if (!sameContent(before, after)) writes.push({ entityKey, before, after });
  }
  for (const entityKey of previous)
    if (!encoded.has(entityKey)) writes.push({ entityKey, before: entities.get(entityKey)!, after: null });
  return writes;
}

/** Deterministic 106-bit content print (two cyrb53 lanes). Detects divergence and change; not a security hash. */
export function contentPrint(text: string): string {
  const lane = (seed: number): string => {
    let h1 = 0xdeadbeef ^ seed,
      h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ code, 2654435761);
      h2 = Math.imul(h2 ^ code, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
  };
  return lane(0) + lane(0x9e3779b9);
}
