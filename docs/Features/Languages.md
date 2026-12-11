[Back to Settings and appearance](./Settings.md)

# Languages

MasterSelects can show its interface in English or German. English is the standard; in the settings you choose another language or let the editor follow the language of your browser. The editor keeps the setting in this browser.

## Try it

1. Choose **Edit → Settings...**. The dialog opens on **General**.
2. Under **Language**, set **Language of the interface** to **Deutsch**.
3. The editor saves your project and loads again, now in German.

**Automatic (language of the browser)** follows the language your browser is set to: German in a German browser, English in every other.

**Good to know:** German is being added area by area. A text that has no translation yet stays English, so you may see both for a while. The names of things in both languages are listed in [Names in every language](./Language-Glossary.md).

## What changes and what does not

**Changes with the language:** the texts of the interface that are translated so far (the Preferences dialog with its General page, and the payment confirmation), the way numbers are written (46,522 in English, 46.522 in German) and the language of the legal texts.

**Stays as it is:** your project. Names of tracks, clips, compositions and markers are part of the project and are not translated. The documentation and the answers of the assistant are not tied to this setting.

**While an export runs** the language cannot be changed, because the change reloads the editor. Change it when the export has finished.

## Limits

- Two languages: English and German.
- The setting belongs to this browser on this device, not to your account or the project.
- If the texts of the chosen language cannot be loaded (for example without a connection), the editor starts in English and says so under **Language**.

## Technical details

For developers and agents. Code: `src/i18n/`, tool: `scripts/i18n.mjs`, tests: `tests/unit/i18n.test.ts` and `tests/unit/i18nCatalog.test.ts`.

**The English text is the key.** Write every text a person reads through the functions of `src/i18n`:

```tsx
import { t, tx, plural, msg, formatNumber } from '../../i18n';

<button>{t('Cancel')}</button>
t('{plan} plan activated', { plan })            // {name} is filled in
plural(count, '{count} clip', '{count} clips')  // picks the form for the number
tx('verb', 'Open')                              // same word, other meaning elsewhere: add a context
const tabs = [{ id: 'a', label: msg('Audio') }] // marked now, shown later with t(tab.label)
formatNumber(46522)
```

- A text without a translation is shown in English, so wrapping a text in `t()` is safe before it is translated.
- `t()` is a plain function and also works in constants at module level: `src/i18n/index.ts` loads the catalog of the chosen language with a top-level await, so every module that imports it runs afterwards. This is why a change of language reloads the page (`LanguageSetting.tsx`, through the saving reload of [App updates](./App-Updates.md)).
- Write the text out inside the call. `t(variable)` is only for texts that were marked with `msg()` where they are defined.
- Do not build sentences from pieces (`t('Delete') + ' ' + name`): word order differs between languages. Use one text with placeholders.
- Not translated: logs, tool results and schemas for the assistant, ids, and names stored in a project.
- A word with two meanings in a table: `msgx('lamp', 'Light')` where it is defined and `tx(entry.context, entry.label)` where it is shown. Ready-made helpers: `effectParamLabel(param)` for effect controls (`labelContext`), `nodeText(label)` for node, operator and port names.
- A message with values that is also data (log, tool result, stored in the project) keeps its English text and carries a template for the interface: `src/utils/localizedDetail.ts` (`describeLocalizedDetail`, `describeLocalizedText`). The log never gets the translation.
- Never compare or search a displayed text in code (`message.startsWith('Stopped')`): it differs per language. Use an id or a flag.

**Workers and the server.** A worker has no stored setting: the language module gives English there at once, without waiting. A text made inside a worker is sent in English and translated with `t(text)` where the interface shows it; mark it with `msg()`. Server functions (`functions/`) must not load the language module at all; a module they share with the editor imports `msg` from `src/i18n/mark`. `check` reports a server function that loads it and names the workers that do.

**Catalogs.** `src/i18n/catalogs/<language>/<area>.ts` maps English texts to the language, one file per area of the interface, joined in `index.ts`. The area follows from the source folder that uses the text (`AREAS` in `scripts/i18nCatalog.mjs`: properties, timeline, export, phone and so on); a text used in several areas stands in `shared.ts`. `arrange` sorts the entries into their files, so nobody chooses the place by hand. Style and fixed terms of a language are in its `README.md` (German: `src/i18n/catalogs/de/README.md`). A plural entry is an object with the forms of that language (`{ one: '{count} Clip', other: '{count} Clips' }`); a text with a context has the key `context|text`. Each language is its own chunk and is loaded only when chosen. Because every module that uses `t()` waits for this chunk, a catalog file may import types and the files of its own folder only: a run-time import from the app makes the built editor wait on itself and the page stays empty. `scripts/i18n.mjs check` reports such an import, and `npm run test:build-boot` starts the built editor in German.

**The setting** is kept in `localStorage` under `ms.language` (`en`, `de` or `auto`), outside the settings store, because it is read before any other module runs. `auto` takes the first language of `navigator.languages` that the interface has. Without a setting the interface is English; the legal texts then follow the browser's language as before.

**Checks.**

- `node scripts/i18n.mjs check` – errors: an entry the source no longer uses, placeholders that differ from the source text, a missing plural form, a text in two areas, a stale glossary page. It also prints how many texts each language covers. The same checks run in `tests/unit/i18nCatalog.test.ts`.
- `node scripts/i18n.mjs missing de src/components/timeline` – the texts German still lacks, here for one folder.
- `node scripts/i18n.mjs long de [folder]` – translations much longer than the English text (over 1.35 times plus 3 characters for texts up to 24 characters, 1.3 times above). The interface is laid out for the English length, so a long label is cut off or pushes its neighbours: shorten it.
- When a label cannot get shorter, fix the place so that English looks the same: a line that may be cut ends in "…" and carries the whole text as `title` (history count, analysis buttons); a single long compound word in a tight heading gets a soft hyphen in the translation (`'Analyse­karte'`), so it breaks like the two English words. A word that needs a shorter translation in one tight place than elsewhere gets a context there (`tx('window', 'Invert')` is "Außen", `tx('cleanup', 'Analyze')` is "Prüfen"). Check a CSS change in English too: a rule that only lets a row wrap can still move it in English when that row was already at its edge.
- `node scripts/i18n.mjs where "Text"` – where a text is used and what it is called in each language; `list [area]` prints every text of an area with its translations; `rename "old" "new"` changes an English text in the source and in every catalog and keeps the translations; `arrange` puts every entry into the file of its area.
- `node scripts/i18n.mjs bare [folder]` – texts in the JSX that do not go through `t()` yet; `wrap [folder]` wraps the ones that stand alone. A test keeps this list empty for the whole interface.
- `node scripts/i18n.mjs glossary` – rewrites [Names in every language](./Language-Glossary.md) from the catalogs.

**Adding a language:** add it to `LANGUAGES` in `src/i18n/languages.ts`, add a folder under `src/i18n/catalogs/` with an `index.ts`, and register its loader in `src/i18n/catalogs/index.ts`.
