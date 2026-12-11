// `msg()` without the rest of the language system: for modules that the server (`functions/`) also loads,
// and for small workers that should not pull in `src/i18n/index.ts` with its top-level await.

/**
 * Marks a text for translation without translating it here: for tables whose texts are shown later with
 * `t(entry.label)`, and for texts made in a worker or on the server. Returns the text unchanged;
 * `scripts/i18n.mjs` finds it like a `t()` call.
 */
export const msg = <T extends string>(text: T): T => text;

/**
 * `msg()` for a word with two meanings: marks the text under a context and returns it unchanged. Show it with
 * `tx(context, entry.label)`. `msgx('math', 'Add')` and `tx('math', node.label)` give "Addieren", while a plain
 * "Add" stays "Hinzufügen".
 */
export const msgx = <T extends string>(_context: string, text: T): T => text;
