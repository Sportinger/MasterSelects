// Reads the texts the source code marks for translation and the catalogs of the languages, compares
// them and writes the glossary page. Used by scripts/i18n.mjs and tests/unit/i18nCatalog.test.ts.
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export const SOURCE_DIR = 'src';
export const CATALOG_DIR = 'src/i18n/catalogs';
export const GLOSSARY_PAGE = 'docs/Features/Language-Glossary.md';
const LANGUAGE_NAMES = { de: 'Deutsch' };
const PLACEHOLDER = /\{(\w+)\}/g;

const placeholdersOf = text => [...new Set([...text.matchAll(PLACEHOLDER)].map(match => match[1]))].sort();
const literalText = node => (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : null);
const parse = file => ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true,
  file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

function sourceFiles(root, dir = path.join(root, SOURCE_DIR)) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (full === path.join(root, CATALOG_DIR)) continue;
      files.push(...sourceFiles(root, full));
    } else if (/\.tsx?$/.test(entry.name) && !/\.(test|d)\.tsx?$/.test(entry.name)) files.push(full);
  }
  return files;
}

/** The names under which a file imports `t`, `tx`, `plural` and `msg` from the i18n module. */
function importedNames(sourceFile) {
  const names = new Map();
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !/(^|\/)i18n$/.test(statement.moduleSpecifier.text ?? '')) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const element of bindings.elements) {
      const original = (element.propertyName ?? element.name).text;
      if (['t', 'tx', 'plural', 'msg'].includes(original)) names.set(element.name.text, original);
    }
  }
  return names;
}

/**
 * Every text the source marks: key -> { text, plural, files }. `dynamic` lists the calls whose text is
 * not written out (`t(entry.label)`): their texts must be marked with `msg()` where they are defined.
 */
export function extractSourceTexts(root = process.cwd()) {
  const texts = new Map();
  const dynamic = [];
  const problems = [];
  const add = (key, text, plural, file) => {
    const known = texts.get(key) ?? { text, plural, files: new Set() };
    if (known.plural !== plural) problems.push(`${file}: "${key}" is used both with and without a number`);
    known.files.add(file);
    texts.set(key, known);
  };
  for (const full of sourceFiles(root)) {
    const sourceFile = parse(full);
    const names = importedNames(sourceFile);
    if (!names.size) continue;
    const file = path.relative(root, full).split(path.sep).join('/');
    const visit = node => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && names.has(node.expression.text)) {
        const kind = names.get(node.expression.text);
        const [first, second, third] = node.arguments;
        const line = sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        if (kind === 't' || kind === 'msg') {
          const text = literalText(first);
          if (text === null) dynamic.push(`${file}:${line}`);
          else add(text, text, false, file);
        } else if (kind === 'tx') {
          const context = literalText(first), text = literalText(second);
          if (context === null || text === null) problems.push(`${file}:${line}: tx() needs a written-out context and text`);
          else add(`${context}|${text}`, text, false, file);
        } else {
          const one = literalText(second), other = literalText(third);
          if (one === null || other === null) problems.push(`${file}:${line}: plural() needs both texts written out`);
          else add(other, other, true, file);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  return { texts, dynamic, problems };
}

export function catalogLanguages(root = process.cwd()) {
  const dir = path.join(root, CATALOG_DIR);
  return fs.readdirSync(dir, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
}

/** The entries of one language: [{ key, value, area }], value a string or an object of plural forms. */
export function readCatalog(language, root = process.cwd()) {
  const dir = path.join(root, CATALOG_DIR, language);
  const entries = [];
  const problems = [];
  for (const name of fs.readdirSync(dir).filter(file => file.endsWith('.ts')).sort()) {
    const area = name.replace(/\.ts$/, '');
    const where = `${CATALOG_DIR}/${language}/${name}`;
    // The catalog chunk is awaited by every module that uses t(): a run-time import from the app would
    // make the built bundle wait on itself (scripts/check-built-editor.mjs starts the build in German).
    for (const statement of parse(path.join(dir, name)).statements) {
      if (ts.isImportDeclaration(statement) && !statement.importClause?.isTypeOnly && !/^\.\/[\w-]+$/.test(statement.moduleSpecifier.text)) {
        problems.push(`${where}: imports "${statement.moduleSpecifier.text}" at run time; a catalog may import types and the files of its own folder only`);
      }
    }
    if (name === 'index.ts') continue;
    const visit = node => {
      if (ts.isVariableDeclaration(node) && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
        for (const property of node.initializer.properties) {
          const key = ts.isPropertyAssignment(property) ? literalText(property.name) : null;
          if (key === null) { problems.push(`${where}: an entry is not written as 'text': 'translation'`); continue; }
          const single = literalText(property.initializer);
          if (single !== null) { entries.push({ key, value: single, area }); continue; }
          if (!ts.isObjectLiteralExpression(property.initializer)) { problems.push(`${where}: "${key}" has no written-out translation`); continue; }
          const forms = {};
          for (const form of property.initializer.properties) {
            const formName = ts.isPropertyAssignment(form) ? form.name.getText().replace(/['"]/g, '') : null;
            const formText = formName ? literalText(form.initializer) : null;
            if (formText === null) problems.push(`${where}: "${key}" has a plural form that is not written out`);
            else forms[formName] = formText;
          }
          entries.push({ key, value: forms, area });
        }
        return;
      }
      ts.forEachChild(node, visit);
    };
    visit(parse(path.join(dir, name)));
  }
  return { entries, problems };
}

/** Errors stop a release; `missing` are texts still shown in English. */
export function checkLanguage(language, source, root = process.cwd()) {
  const { entries, problems } = readCatalog(language, root);
  const errors = [...problems];
  const byKey = new Map();
  let pluralCategories = ['other'];
  try { pluralCategories = new Intl.PluralRules(language).resolvedOptions().pluralCategories; } catch { errors.push(`"${language}" is not a language tag`); }
  for (const entry of entries) {
    const first = byKey.get(entry.key);
    if (first) { errors.push(`"${entry.key}" stands in ${first.area}.ts and in ${entry.area}.ts; keep one`); continue; }
    byKey.set(entry.key, entry);
    const used = source.texts.get(entry.key);
    if (!used) { errors.push(`${entry.area}.ts: "${entry.key}" is not used in the source any more`); continue; }
    const forms = typeof entry.value === 'string' ? { other: entry.value } : entry.value;
    if (used.plural !== (typeof entry.value !== 'string')) {
      errors.push(`${entry.area}.ts: "${entry.key}" ${used.plural ? 'is used with a number and needs plural forms' : 'is used without a number and needs one text'}`);
      continue;
    }
    if (used.plural) {
      for (const category of pluralCategories) if (!(category in forms)) errors.push(`${entry.area}.ts: "${entry.key}" lacks the plural form "${category}"`);
    }
    const expected = placeholdersOf(used.text).filter(name => !(used.plural && name === 'count'));
    for (const [form, text] of Object.entries(forms)) {
      const found = placeholdersOf(text).filter(name => !(used.plural && name === 'count'));
      if (expected.join() !== found.join()) {
        errors.push(`${entry.area}.ts: "${entry.key}"${used.plural ? ` (${form})` : ''} uses {${found.join('}, {')}} but the source text uses {${expected.join('}, {')}}`);
      }
    }
  }
  const missing = [...source.texts.keys()].filter(key => !byKey.has(key)).sort();
  return { language, errors, missing, entries: [...byKey.values()], total: source.texts.size };
}

/** A name rather than a sentence: short, no placeholder, no sentence punctuation. */
const isTerm = text => !/\{\w+\}/.test(text) && text.split(/\s+/).length <= 4 && !/[.!?…:]$/.test(text) && /[A-Za-z]/.test(text);
const cell = text => text.replace(/\|/g, '\\|');
const areaTitle = area => area.charAt(0).toUpperCase() + area.slice(1);

export function buildGlossary(root = process.cwd()) {
  const source = extractSourceTexts(root);
  const languages = catalogLanguages(root);
  const checked = languages.map(language => checkLanguage(language, source, root));
  const areas = new Map();
  for (const result of checked) {
    for (const entry of result.entries) {
      const english = source.texts.get(entry.key)?.text ?? entry.key;
      if (typeof entry.value !== 'string' || !isTerm(english)) continue;
      const rows = areas.get(entry.area) ?? new Map();
      const row = rows.get(entry.key) ?? { english, note: entry.key.includes('|') ? entry.key.split('|')[0] : '' };
      row[result.language] = entry.value;
      rows.set(entry.key, row);
      areas.set(entry.area, rows);
    }
  }
  const lines = [
    '# Names in every language',
    '',
    '<!-- Generated by `node scripts/i18n.mjs glossary` from src/i18n/catalogs. Do not edit by hand. -->',
    '',
    'What the parts of MasterSelects are called in each language of the interface: the name in English and the name you see after choosing another language in **Settings > General > Language**. Use it to find a control that a tutorial or this documentation names in English.',
    '',
    'Only names are listed, not sentences. A name that is missing here is still shown in English. How the languages work: [Languages](./Languages.md).',
    '',
  ];
  for (const area of [...areas.keys()].sort()) {
    lines.push(`## ${areaTitle(area)}`, '', `| English | ${languages.map(language => LANGUAGE_NAMES[language] ?? language).join(' | ')} |`, `|---|${languages.map(() => '---').join('|')}|`);
    const rows = [...areas.get(area).values()].sort((a, b) => a.english.localeCompare(b.english, 'en'));
    for (const row of rows) {
      lines.push(`| ${cell(row.english)}${row.note ? ` (${cell(row.note)})` : ''} | ${languages.map(language => cell(row[language] ?? '')).join(' | ')} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
