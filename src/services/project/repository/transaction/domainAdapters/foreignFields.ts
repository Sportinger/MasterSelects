import type { EntityDTO, JsonValue } from '../../contracts';
import { encodeAggregate } from '../../domains/jsonBoundary';
import type { DomainSchema } from '../../domains/nestedOwnership';
import { domainSchemas, namedSchemas } from '../../domains/nestedSchemas';
import type { AggregateMutation, DomainMutationPlan } from '../domainMutationAdapter';
import { decodeOwnedAggregate } from './aggregatePlan';

/**
 * A field this editor does not know was written by a newer one (another member of a shared project, or the same
 * project opened in an older tab). The stores drop it on reading, so an edit of the same object must put it back.
 */
interface ForeignField { path: (string | { id: string })[]; name: string; value: JsonValue; kind: string }
type JsonObject = { [name: string]: JsonValue };

const SCHEMA_OF: Record<string, string> = { clip: 'ProjectClip', track: 'ProjectTrack', composition: 'ProjectComposition', media: 'ProjectMediaFile' };
const isObject = (value: JsonValue | undefined): value is JsonObject => !!value && typeof value === 'object' && !Array.isArray(value);
/** Objects of another kind do not take over fields, for example after a source was replaced. */
const kindOf = (value: JsonObject): string => JSON.stringify([value.type ?? null, value.kind ?? null]);

function leaves(ids: readonly (string | null | undefined)[]): DomainSchema[] {
  return ids.flatMap(id => { const schema = id ? domainSchemas[id] : undefined; return !schema ? [] : schema.variants ? leaves(schema.variants) : [schema]; });
}
function collect(value: JsonValue, schemas: readonly DomainSchema[], path: ForeignField['path'], found: ForeignField[]): void {
  if (!schemas.length || !value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    const elements = leaves(schemas.map(schema => schema.element));
    if (elements.length) for (const item of value) if (isObject(item) && typeof item.id === 'string') collect(item, elements, [...path, { id: item.id }], found);
    return;
  }
  const objects = schemas.filter(schema => !('element' in schema)), open = objects.some(schema => !schema.fields || 'dictionary' in schema);
  for (const [name, child] of Object.entries(value)) {
    if (name.startsWith('$')) continue;
    const fields = objects.flatMap(schema => schema.fields && Object.hasOwn(schema.fields, name) ? [schema.fields[name]!] : []);
    if (fields.length) collect(child, leaves(fields.map(field => field.node)), [...path, name], found);
    else if (open) collect(child, leaves(objects.map(schema => schema.dictionary)), [...path, name], found);
    else if (objects.length) found.push({ path, name, value: child, kind: kindOf(value) });
  }
}

const known = new WeakMap<EntityDTO, readonly ForeignField[]>();
function foreignFields({ key, before }: AggregateMutation): readonly ForeignField[] {
  const schema = SCHEMA_OF[key.slice(0, key.indexOf('/'))], root = before.get(key);
  if (!schema || !root) return [];
  let found = known.get(root);
  if (!found) { const fields: ForeignField[] = []; collect(decodeOwnedAggregate(key, before), leaves([namedSchemas[schema]]), [], fields); known.set(root, found = fields); }
  return found;
}

/** Keeps fields of newer editors on every object this plan rewrites. Fields this editor knows are never touched. */
export function keepForeignFields(plan: DomainMutationPlan): DomainMutationPlan {
  for (const aggregate of plan.aggregates) {
    const root = aggregate.after.get(aggregate.key);
    const foreign = root ? foreignFields(aggregate) : [];
    if (!root || !foreign.length) continue;
    const value = decodeOwnedAggregate(aggregate.key, aggregate.after);
    for (const field of foreign) {
      let owner: JsonValue | undefined = value;
      for (const step of field.path) {
        if (typeof step !== 'string') owner = Array.isArray(owner) ? owner.find(item => isObject(item) && item.id === step.id) : undefined;
        else owner = isObject(owner) && Object.hasOwn(owner, step) ? owner[step] : undefined;
      }
      if (isObject(owner) && !Object.hasOwn(owner, field.name) && kindOf(owner) === field.kind) owner[field.name] = field.value;
    }
    const encoded = encodeAggregate(aggregate.key, root.type, value, root.blobs);
    encoded.set(aggregate.key, { ...encoded.get(aggregate.key)!, references: root.references });
    aggregate.after = encoded;
  }
  return plan;
}
