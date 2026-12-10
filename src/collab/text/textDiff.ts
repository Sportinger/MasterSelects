/** Character edits between two texts, for turning a finished input into typing that merges with others. */

/** Replace `remove` characters at `at` (in the old text) with `insert`. Sorted, never overlapping. */
export interface TextEdit {
  at: number;
  remove: number;
  insert: string;
}

/** One edit around the changed middle: what typing, pasting or replacing all gives. */
export function singleEdit(before: string, after: string): TextEdit[] {
  if (before === after) return [];
  const limit = Math.min(before.length, after.length);
  let start = 0;
  while (start < limit && before.charCodeAt(start) === after.charCodeAt(start)) start++;
  let end = 0;
  while (
    end < limit - start &&
    before.charCodeAt(before.length - 1 - end) === after.charCodeAt(after.length - 1 - end)
  )
    end++;
  return [{ at: start, remove: before.length - end - start, insert: after.slice(start, after.length - end) }];
}

/** Above this many differing characters the exact diff costs too much; the edits become one region. */
const MAX_DIFFERENCES = 1000;

/**
 * Exact edits (Myers): every unchanged character stays where it is, so typing of others in between survives.
 * Falls back to `singleEdit` for very different texts and says so through `coarse`.
 */
export function textEdits(before: string, after: string): { edits: TextEdit[]; coarse: boolean } {
  const n = before.length,
    m = after.length,
    max = n + m,
    offset = max + 1,
    trace: Int32Array[] = [];
  const v = new Int32Array(2 * max + 3);
  let found = -1;
  for (let d = 0; d <= Math.min(max, MAX_DIFFERENCES) && found < 0; d++) {
    // Only diagonals -d-1 .. d+1 are read in this round and on the way back: memory grows with d², not with d·n.
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!) ? v[offset + k + 1]! : v[offset + k - 1]! + 1;
      let y = x - k;
      while (x < n && y < m && before.charCodeAt(x) === after.charCodeAt(y)) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
  }
  if (found < 0) return { edits: singleEdit(before, after), coarse: true };
  // Walk back through the trace; collect removed and inserted characters per old position.
  const edits: TextEdit[] = [];
  let x = n,
    y = m;
  for (let d = found; d > 0; d--) {
    const round = trace[d]!,
      at = (k: number) => round[d + 1 + k]!;
    const k = x - y,
      down = k === -d || (k !== d && at(k - 1) < at(k + 1)),
      previousK = down ? k + 1 : k - 1,
      previousX = at(previousK),
      previousY = previousX - previousK;
    while (x > previousX && y > previousY) {
      x--;
      y--;
    }
    if (down) edits.push({ at: previousX, remove: 0, insert: after[previousY]! });
    else edits.push({ at: previousX, remove: 1, insert: '' });
    x = previousX;
    y = previousY;
  }
  return { edits: joinEdits(edits.toReversed()), coarse: false };
}

/** Neighbouring single-character edits as one. */
function joinEdits(edits: readonly TextEdit[]): TextEdit[] {
  const joined: TextEdit[] = [];
  for (const edit of edits) {
    const last = joined.at(-1);
    if (last && last.at + last.remove === edit.at) {
      last.remove += edit.remove;
      last.insert += edit.insert;
    } else joined.push({ ...edit });
  }
  return joined;
}

/** `text` with the edits applied, for checks. */
export function applyEdits(text: string, edits: readonly TextEdit[]): string {
  let result = '',
    position = 0;
  for (const edit of edits) {
    result += text.slice(position, edit.at) + edit.insert;
    position = edit.at + edit.remove;
  }
  return result + text.slice(position);
}

/**
 * Where position `index` of `from` lies in `to`, when `to` came from `from` by these edits. A position inside a
 * removed range moves to its start; text inserted exactly there comes before it.
 */
export function mapIndex(index: number, edits: readonly TextEdit[]): number {
  let shift = 0;
  for (const edit of edits) {
    if (edit.at + edit.remove <= index) shift += edit.insert.length - edit.remove;
    else if (edit.at < index) return edit.at + shift;
    else break;
  }
  return index + shift;
}

/** `edits` made on some text, moved onto that text after `seen` (others' edits on the same text) were applied. */
export function rebaseEdits(edits: readonly TextEdit[], seen: readonly TextEdit[]): TextEdit[] {
  return edits.map(edit => {
    const at = mapIndex(edit.at, seen);
    return { at, remove: Math.max(0, mapIndex(edit.at + edit.remove, seen) - at), insert: edit.insert };
  });
}

/**
 * The text of a field after both sides changed it from `base`: `mine` (this person's input not stored yet) laid onto
 * `theirs` (the stored text, with others' typing). Nothing of either side is dropped unless one removed what the
 * other changed.
 */
export function rebaseText(base: string, mine: string, theirs: string): string {
  if (mine === base || mine === theirs) return theirs;
  if (theirs === base) return mine;
  return applyEdits(theirs, rebaseEdits(textEdits(base, mine).edits, textEdits(base, theirs).edits));
}
