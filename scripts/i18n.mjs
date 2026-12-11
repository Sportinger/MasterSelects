#!/usr/bin/env node
// Languages of the interface (docs/Features/Languages.md).
//   node scripts/i18n.mjs check            errors in the catalogs, and how much each language covers
//   node scripts/i18n.mjs missing de [dir] the texts a language still lacks, optionally below one source folder
//   node scripts/i18n.mjs glossary         writes docs/Features/Language-Glossary.md
import fs from 'node:fs';
import { GLOSSARY_PAGE, buildGlossary, catalogLanguages, checkLanguage, extractSourceTexts } from './i18nCatalog.mjs';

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
} else if (command === 'check') {
  const source = extractSourceTexts();
  let failed = source.problems.length > 0;
  for (const problem of source.problems) console.error(`error: ${problem}`);
  console.log(`${source.texts.size} texts are marked in the source, ${source.dynamic.length} calls translate a text from a table.`);
  for (const language of catalogLanguages()) {
    const result = checkLanguage(language, source);
    for (const error of result.errors) console.error(`error (${language}): ${error}`);
    failed ||= result.errors.length > 0;
    console.log(`${language}: ${result.total - result.missing.length} of ${result.total} translated, ${result.missing.length} still English.`);
  }
  const page = fs.existsSync(GLOSSARY_PAGE) ? fs.readFileSync(GLOSSARY_PAGE, 'utf8') : '';
  if (page !== buildGlossary()) { console.error(`error: ${GLOSSARY_PAGE} is out of date; run: node scripts/i18n.mjs glossary`); failed = true; }
  process.exit(failed ? 1 : 0);
} else {
  console.error(`Unknown command "${command}". Use check, missing or glossary.`);
  process.exit(2);
}
