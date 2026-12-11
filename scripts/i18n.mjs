#!/usr/bin/env node
// Languages of the interface (docs/Features/Languages.md).
//   node scripts/i18n.mjs check            errors in the catalogs, and how much each language covers
//   node scripts/i18n.mjs missing de [dir] the texts a language still lacks, optionally below one source folder
//   node scripts/i18n.mjs glossary         writes docs/Features/Language-Glossary.md
//   node scripts/i18n.mjs long de [dir]    translations much longer than the English text
//   node scripts/i18n.mjs where <text>     where a text is used and what it is called in each language
//   node scripts/i18n.mjs list [area]      every text with its translations, tab-separated
//   node scripts/i18n.mjs rename <a> <b>   changes an English text in the source and in every catalog
//   node scripts/i18n.mjs arrange          puts every catalog entry into the file of its area, sorted
//   node scripts/i18n.mjs bare [folder]    texts in the JSX that do not go through t() yet
//   node scripts/i18n.mjs wrap [folder]    wraps those of them that stand alone in t()
import fs from 'node:fs';
import path from 'node:path';
import { findBareTexts, interfaceFiles, wrapFile } from './i18nSource.mjs';
import { findLanguageReach, languageReachBySource } from './i18nReach.mjs';
import {
  GLOSSARY_PAGE, areaOfText, arrangeLanguage, buildGlossary, catalogLanguages, checkLanguage, extractSourceTexts, readCatalog, renameText,
} from './i18nCatalog.mjs';

const [command = 'check', ...rest] = process.argv.slice(2);

if (command === 'glossary') {
  fs.writeFileSync(GLOSSARY_PAGE, buildGlossary());
  console.log(`Wrote ${GLOSSARY_PAGE}`);
} else if (command === 'missing') {
  const [language, dir] = rest;
  if (!language) { console.error('Usage: node scripts/i18n.mjs missing <language> [source folder]'); process.exit(2); }
  const source = extractSourceTexts();
  const result = checkLanguage(language, source);
  for (const key of result.missing) {
    const files = [...source.texts.get(key).files];
    if (!dir || files.some(file => file.startsWith(dir))) console.log(`${JSON.stringify(key)}  ${files[0]}`);
  }
} else if (command === 'long') {
  // Translations much longer than the English text: shorten them, the layout is made for the English length.
  const [language, dir] = rest;
  if (!language) { console.error('Usage: node scripts/i18n.mjs long <language> [source folder]'); process.exit(2); }
  const source = extractSourceTexts();
  const result = checkLanguage(language, source);
  let shown = 0;
  for (const entry of result.long) {
    if (dir && ![...source.texts.get(entry.key).files].some(file => file.startsWith(dir))) continue;
    console.log(`+${entry.over}  ${JSON.stringify(entry.english)} (${entry.english.length})  ->  ${JSON.stringify(entry.text)} (${entry.text.length})`);
    shown += 1;
  }
  console.log(`${shown} translations are over the length limit.`);
} else if (command === 'arrange') {
  const source = extractSourceTexts();
  for (const language of catalogLanguages()) {
    for (const conflict of arrangeLanguage(language, process.cwd(), source)) console.error(`warning (${language}): ${conflict}`);
  }
  fs.writeFileSync(GLOSSARY_PAGE, buildGlossary());
  console.log('Arranged the catalogs and rewrote the glossary page.');
} else if (command === 'where') {
  // Where a text is used and what it is called in each language; a part of the text is enough.
  const needle = rest.join(' ').toLowerCase();
  if (!needle) { console.error('Usage: node scripts/i18n.mjs where <text or part of it>'); process.exit(2); }
  const source = extractSourceTexts();
  const catalogs = catalogLanguages().map(language => [language, new Map(readCatalog(language).entries.map(entry => [entry.key, entry.value]))]);
  for (const [key, used] of source.texts) {
    const translations = catalogs.map(([language, entries]) => [language, entries.get(key)]);
    if (!key.toLowerCase().includes(needle) && !translations.some(([, value]) => JSON.stringify(value ?? '').toLowerCase().includes(needle))) continue;
    console.log(`${JSON.stringify(key)}  [${areaOfText(used.files)}]`);
    for (const [language, value] of translations) console.log(`  ${language}: ${value === undefined ? '(not translated)' : JSON.stringify(value)}`);
    for (const file of used.files) console.log(`  ${file}`);
  }
} else if (command === 'list') {
  // Every text of one area (or of all) with its translations, as tab-separated lines.
  const [area] = rest;
  const source = extractSourceTexts();
  const catalogs = catalogLanguages().map(language => new Map(readCatalog(language).entries.map(entry => [entry.key, entry.value])));
  console.log(['area', 'English', ...catalogLanguages(), 'first file'].join('\t'));
  for (const [key, used] of [...source.texts].sort((a, b) => a[0].localeCompare(b[0], 'en'))) {
    const own = areaOfText(used.files);
    if (area && own !== area) continue;
    console.log([own, key, ...catalogs.map(entries => JSON.stringify(entries.get(key) ?? '')), [...used.files][0]].join('\t'));
  }
} else if (command === 'rename') {
  const [from, to] = rest;
  if (!from || !to) { console.error('Usage: node scripts/i18n.mjs rename "<English text now>" "<new English text>"'); process.exit(2); }
  const changed = renameText(from, to);
  if (!changed.length) { console.error(`"${from}" is not marked anywhere; find it with: node scripts/i18n.mjs where "<part>"`); process.exit(1); }
  for (const file of changed) console.log(file);
  for (const language of catalogLanguages()) arrangeLanguage(language);
  fs.writeFileSync(GLOSSARY_PAGE, buildGlossary());
  console.log(`Renamed in ${changed.length} files; the translations are kept. Check whether they still fit.`);
} else if (command === 'bare' || command === 'wrap') {
  // bare: texts in the JSX that do not go through t() yet. wrap: wraps the ones that stand alone.
  const root = process.cwd();
  const only = rest[0] ? path.resolve(rest[0]) : null;
  let simple = 0, manual = 0, changed = 0;
  for (const file of interfaceFiles(root)) {
    if (only && !file.startsWith(only)) continue;
    const found = findBareTexts(file);
    simple += found.simple.length; manual += found.manual.length;
    const relative = path.relative(root, file);
    if (command === 'bare') for (const text of [...found.simple, ...found.manual]) console.log(`${relative}:${text.line}  ${text.why ?? 'stands alone'}  ${JSON.stringify(text.text.slice(0, 90))}`);
    else { const wrapped = wrapFile(file, root); if (wrapped !== null) { fs.writeFileSync(file, wrapped); changed += 1; } }
  }
  console.log(command === 'wrap' ? `Wrapped ${simple} texts in ${changed} files; ${manual} need a person (node scripts/i18n.mjs bare).` : `${simple} texts stand alone (wrap does them), ${manual} need a person.`);
} else if (command === 'check') {
  const source = extractSourceTexts();
  let failed = source.problems.length > 0;
  for (const problem of source.problems) console.error(`error: ${problem}`);
  console.log(`${source.texts.size} texts are marked in the source, ${source.dynamic.length} calls translate a text from a table.`);
  for (const language of catalogLanguages()) {
    const result = checkLanguage(language, source);
    for (const error of result.errors) console.error(`error (${language}): ${error}`);
    failed ||= result.errors.length > 0;
    console.log(`${language}: ${result.total - result.missing.length} of ${result.total} translated, ${result.missing.length} still English, ${result.long.length} longer than the layout allows for (node scripts/i18n.mjs long ${language}).`);
  }
  // The server must not load the language module; workers get English there (see scripts/i18nReach.mjs).
  const reach = findLanguageReach();
  for (const { source, entries, chain } of languageReachBySource(reach.filter(entry => entry.kind === 'server'))) {
    console.error(`error: ${source} loads the language module into ${entries.length} server functions; use msg() from 'i18n/mark' there and t() where the text is shown. Chain: ${chain.join(' -> ')}`);
    failed = true;
  }
  const workers = [...new Set(reach.filter(entry => entry.kind === 'worker').map(entry => entry.chain[0]))];
  if (workers.length) console.log(`${workers.length} workers load the language module and make their texts in English: ${workers.map(file => path.basename(file)).join(', ')}.`);
  const page = fs.existsSync(GLOSSARY_PAGE) ? fs.readFileSync(GLOSSARY_PAGE, 'utf8') : '';
  if (page !== buildGlossary()) { console.error(`error: ${GLOSSARY_PAGE} is out of date; run: node scripts/i18n.mjs glossary`); failed = true; }
  process.exit(failed ? 1 : 0);
} else {
  console.error(`Unknown command "${command}". Use check, missing, long, where, list, rename, arrange, glossary, bare or wrap.`);
  process.exit(2);
}
