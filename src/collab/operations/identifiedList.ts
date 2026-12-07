import type { JsonValue } from '../../services/project/repository/contracts';
import { isObject } from './aggregate';

/** Identity of a list item: its `id`, or the object a membership entry points to. */
export function itemId(item: JsonValue): string | null {
  if (!isObject(item)) return null;
  if (typeof item.$repositoryEntity === 'string') return item.$repositoryEntity;
  return typeof item.id === 'string' ? item.id : null;
}
/** A list whose items can be addressed one by one. Everything else is one value. */
export function isIdentifiedList(value: JsonValue | undefined): value is JsonValue[] {
  if (!Array.isArray(value)) return false;
  const ids = value.map(itemId);
  return ids.every(id => id !== null) && new Set(ids).size === ids.length;
}
/** Index for an item that stood between two neighbours; the end when both are gone. */
export function insertionIndex(list: readonly JsonValue[], after: string | null, before: string | null): number {
  if (after === null) return 0;
  const previous = list.findIndex(item => itemId(item) === after);
  if (previous >= 0) return previous + 1;
  const next = before === null ? -1 : list.findIndex(item => itemId(item) === before);
  return next >= 0 ? next : list.length;
}
/** Ids that keep their relative order between two id sequences (longest increasing subsequence). */
export function stableIds(before: readonly string[], after: readonly string[]): Set<string> {
  const position = new Map(before.map((id, index) => [id, index]));
  const common = after.filter(id => position.has(id));
  const tails: number[] = [], previous: number[] = [];
  common.forEach((id, index) => {
    const value = position.get(id)!;
    let low = 0, high = tails.length;
    while (low < high) { const mid = (low + high) >> 1; if (position.get(common[tails[mid]!]!)! < value) low = mid + 1; else high = mid; }
    previous[index] = low ? tails[low - 1]! : -1;
    tails[low] = index;
  });
  const result = new Set<string>();
  for (let index = tails.at(-1) ?? -1; index >= 0; index = previous[index]!) result.add(common[index]!);
  return result;
}
