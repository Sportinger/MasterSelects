/** Every persisted DTO key must name its storage owner; adding a field breaks its map. */
export type FieldClass = 'content' | 'workspace' | 'journal' | 'resolver' | 'cache' | 'derived' | 'runtime' | 'container' | 'mixed';
export interface FieldOwnership { readonly class: FieldClass; readonly owner: string; }
export type FieldOwnershipMap<T> = { readonly [K in keyof T]-?: FieldOwnership };
export type ClassifiedValues = Partial<Record<FieldClass, Record<string, unknown>>>;
/**
 * What to do with a persisted field that has no storage owner. Without a handler it throws (a new field someone
 * forgot to classify). A handler skips the field: only the import of an old package passes one, because fields
 * the editor retired since must not make the whole project unopenable.
 */
export type UnknownFieldHandler = (path: string) => void;
export function classifyFields(value: object, ownership: Record<string, FieldOwnership>, onUnknownField?: UnknownFieldHandler): ClassifiedValues {
  const groups: ClassifiedValues = {};
  for (const [key, item] of Object.entries(value)) {
    const field = Object.hasOwn(ownership, key) ? ownership[key] : undefined;
    if (!field) {
      if (!onUnknownField) throw new TypeError(`Unclassified persisted field: ${key}`);
      onUnknownField(key); continue;
    }
    if (item !== undefined) (groups[field.class] ??= {})[key] = item;
  }
  return groups;
}
