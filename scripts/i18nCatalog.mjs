// Reads the texts the source code marks for translation and the catalogs of the languages, compares
// them and writes the glossary page. Used by scripts/i18n.mjs and tests/unit/i18nCatalog.test.ts.
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export const SOURCE_DIR = 'src';
export const CATALOG_DIR = 'src/i18n/catalogs';
export const GLOSSARY_PAGE = 'docs/Features/Language-Glossary.md';
const LANGUAGE_NAMES = { de: 'Deutsch' };

/**
 * The areas of the interface, by source folder (first match wins). A text used in one area stands in
 * that area's catalog file; a text used in several stands in `shared`. So the place of a text follows
 * from where it is used, and `arrange` puts it there.
 */
export const AREAS = [
  ['src/components/panels/properties/', 'properties', 'The Properties panel'],
  ['src/components/panels/nodes/', 'nodes', 'The node workspace'],
  ['src/components/panels/flashboard/', 'flashboard', 'FlashBoard and the assistant'],
  ['src/components/panels/media', 'media', 'The Media panel'],
  ['src/components/panels/documents/', 'documents', 'Documents'],
  ['src/components/panels/three-d-scan/', 'scan', '3D scan'],
  ['src/components/panels/', 'panels', 'The other panels'],
  ['src/components/common/', 'common', 'Toolbar, menus, dialogs, settings and account'],
  ['src/components/mobileSkin/', 'phone', 'The phone editor'],
  ['src/components/export/', 'export', 'Export'],
  ['src/components/timeline/', 'timeline', 'The timeline'],
  ['src/components/preview/', 'preview', 'The preview'],
  ['src/components/collab/', 'collab', 'Working together and the cloud'],
  ['src/components/', 'editor', 'Other parts of the editor window'],
  ['src/marketing/', 'website', 'The start page'],
  ['src/effects/', 'effects', 'Effects and transitions'],
  ['src/transitions/', 'effects', 'Effects and transitions'],
  ...['operators', 'nodeGraph', 'nodePreview', 'parameterSources', 'flock', 'motionDesign'].map(folder => [`src/services/${folder}/`, 'operators', 'Nodes, operators, ports and their descriptions']),
  ['src/engine/', 'operators', 'Nodes, operators, ports and their descriptions'],
  ['src/services/', 'services', 'Messages and names from the services'],
  ['src/stores/', 'stores', 'Messages and names from the timeline, media and project stores'],
  ['src/', 'app', 'Everything else without a window of its own'],
];
export const SHARED_AREA = 'shared';
const AREA_TITLES = new Map([...AREAS.map(([, area, title]) => [area, title]), [SHARED_AREA, 'Texts used in several areas']]);

export const areaOfFile = file => AREAS.find(([prefix]) => file.startsWith(prefix))?.[1] ?? 'app';
/** The area of a text from the files that use it. */
export function areaOfText(files) {
  const areas = new Set([...files].map(areaOfFile));
  return areas.size === 1 ? [...areas][0] : SHARED_AREA;
}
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
    if (!ts.isImportDeclaration(statement) || !/(^|\/)i18n(\/(rich|mark))?$/.test(statement.moduleSpecifier.text ?? '')) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const element of bindings.elements) {
      const original = (element.propertyName ?? element.name).text;
      if (['t', 'tx', 'tr', 'plural', 'msg', 'msgx'].includes(original)) names.set(element.name.text, original);
    }
  }
  return names;
}

/** What one file marks: [key, text, plural] entries, the lines of calls without a written-out text, and mistakes. */
function fileMarks(root, full) {
  const content = fs.readFileSync(full, 'utf8');
  const marks = [], dynamic = [], problems = [];
  if (!content.includes('i18n')) return { marks, dynamic, problems };
  const sourceFile = ts.createSourceFile(full, content, ts.ScriptTarget.Latest, true, full.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const names = importedNames(sourceFile);
  if (!names.size) return { marks, dynamic, problems };
  const file = path.relative(root, full).split(path.sep).join('/');
  const visit = node => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && names.has(node.expression.text)) {
      const kind = names.get(node.expression.text);
      const [first, second, third] = node.arguments;
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      if (kind === 't' || kind === 'msg' || kind === 'tr') {
        const text = literalText(first);
        if (text === null) dynamic.push(`${file}:${line}`);
        else marks.push([text, text, false]);
      } else if (kind === 'tx' || kind === 'msgx') {
        const context = literalText(first), text = literalText(second);
        if (context !== null && text !== null) marks.push([`${context}|${text}`, text, false]);
        // tx('math', entry.label) and tx(entry.context, entry.label) show a text that msgx() marked where it is defined.
        else if (kind === 'tx' && text === null) dynamic.push(`${file}:${line}`);
        else problems.push(`${file}:${line}: ${kind}() needs a written-out context and text`);
      } else {
        const one = literalText(second), other = literalText(third);
        if (one === null || other === null) problems.push(`${file}:${line}: plural() needs both texts written out`);
        else marks.push([other, other, true]);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return { marks, dynamic, problems };
}

const CACHE_VERSION = 4;
/** Unchanged files are not parsed again: the tool is called often, and the source has thousands of files. */
function readMarksCache(root) {
  try {
    const cache = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/.cache/i18n/marks.json'), 'utf8'));
    return cache.version === CACHE_VERSION ? cache.files : {};
  } catch { return {}; }
}
function writeMarksCache(root, files) {
  const dir = path.join(root, 'node_modules/.cache/i18n');
  if (!fs.existsSync(path.join(root, 'node_modules'))) return;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const temporary = path.join(dir, `marks.${process.pid}.tmp`);
    fs.writeFileSync(temporary, JSON.stringify({ version: CACHE_VERSION, files }));
    fs.renameSync(temporary, path.join(dir, 'marks.json'));
  } catch { /* no node_modules or read-only: the next run parses again */ }
}

/**
 * Every text the source marks: key -> { text, plural, files }. `dynamic` lists the calls whose text is
 * not written out (`t(entry.label)`): their texts must be marked with `msg()` where they are defined.
 */
export function extractSourceTexts(root = process.cwd()) {
  const texts = new Map();
  const dynamic = [];
  const problems = [];
  const cached = readMarksCache(root), fresh = {};
  let changed = false;
  for (const full of sourceFiles(root)) {
    const file = path.relative(root, full).split(path.sep).join('/');
    const stat = fs.statSync(full);
    const stamp = `${stat.mtimeMs}:${stat.size}`;
    let entry = cached[file];
    if (!entry || entry.stamp !== stamp) { entry = { stamp, ...fileMarks(root, full) }; changed = true; }
    if (entry.marks.length || entry.dynamic.length || entry.problems.length) fresh[file] = entry;
    else fresh[file] = { stamp, marks: [], dynamic: [], problems: [] };
    for (const [key, text, plural] of entry.marks) {
      const known = texts.get(key) ?? { text, plural, files: new Set() };
      if (known.plural !== plural) problems.push(`${file}: "${key}" is used both with and without a number`);
      known.files.add(file);
      texts.set(key, known);
    }
    dynamic.push(...entry.dynamic);
    problems.push(...entry.problems);
  }
  if (changed || Object.keys(cached).length !== Object.keys(fresh).length) writeMarksCache(root, fresh);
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

/**
 * How long a translation may be before it is listed as too long. The interface is laid out for the
 * English texts: a label, button or menu entry that grows much longer is cut off or pushes its neighbours.
 * Short texts get a little room (a three-letter word may become six letters), sentences a third more.
 */
export const lengthLimit = english => (english.length <= 24 ? Math.ceil(english.length * 1.35) + 3 : Math.ceil(english.length * 1.3));

/** Errors stop a release; `missing` are texts still shown in English; `long` are translations over the length limit. */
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
    const area = areaOfText(used.files);
    if (area !== entry.area) errors.push(`${entry.area}.ts: "${entry.key}" belongs in ${area}.ts; run: node scripts/i18n.mjs arrange`);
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
  const long = [];
  for (const entry of byKey.values()) {
    const english = source.texts.get(entry.key)?.text;
    if (!english) continue;
    for (const text of typeof entry.value === 'string' ? [entry.value] : Object.values(entry.value)) {
      const limit = lengthLimit(english);
      if (text.length > limit) { long.push({ key: entry.key, english, text, over: text.length - limit, area: entry.area }); break; }
    }
  }
  long.sort((a, b) => b.over - a.over);
  return { language, errors, missing, long, entries: [...byKey.values()], total: source.texts.size };
}

/** A name rather than a sentence: short, no placeholder, no sentence punctuation. */
const isTerm = text => !/\{\w+\}/.test(text) && text.split(/\s+/).length <= 4 && !/[.!?…:]$/.test(text) && /[A-Za-z]/.test(text);
const cell = text => text.replace(/\|/g, '\\|');
const areaTitle = area => AREA_TITLES.get(area) ?? area.charAt(0).toUpperCase() + area.slice(1);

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

const js = text => (text.includes("'") && !text.includes('"') ? `"${text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n')}"`
  : `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`);
const jsValue = value => (typeof value === 'string' ? js(value)
  : `{ ${Object.entries(value).map(([form, text]) => `${form}: ${js(text)}`).join(', ')} }`);
/** The name of an area's table: `exportTexts`, so an area called `export` or `default` is still a valid name. */
const constName = area => `${area.replace(/[-_](\w)/g, (_, letter) => letter.toUpperCase()).replace(/^[^a-zA-Z]+/, '')}Texts`;

/**
 * Rewrites the catalog files of a language: every entry in the file of the area that uses it, sorted,
 * and the index that joins them. Translations are kept as they are; an entry the source no longer uses
 * stays where it is (the check reports it). Returns the entries that exist twice with different texts.
 */
export function arrangeLanguage(language, root = process.cwd(), source = extractSourceTexts(root)) {
  const { entries } = readCatalog(language, root);
  const byArea = new Map();
  const seen = new Map();
  const conflicts = [];
  for (const entry of entries) {
    const first = seen.get(entry.key);
    if (first) {
      if (JSON.stringify(first.value) !== JSON.stringify(entry.value)) conflicts.push(`"${entry.key}": ${first.area}.ts has ${jsValue(first.value)}, ${entry.area}.ts has ${jsValue(entry.value)}; the first is kept`);
      continue;
    }
    seen.set(entry.key, entry);
    const used = source.texts.get(entry.key);
    const area = used ? areaOfText(used.files) : entry.area;
    byArea.set(area, [...(byArea.get(area) ?? []), entry]);
  }
  const dir = path.join(root, CATALOG_DIR, language);
  for (const name of fs.readdirSync(dir)) if (name.endsWith('.ts')) fs.rmSync(path.join(dir, name));
  const areas = [...byArea.keys()].sort();
  for (const area of areas) {
    const lines = byArea.get(area).sort((a, b) => a.key.localeCompare(b.key, 'en')).map(({ key, value }) => {
      const line = `  ${js(key)}: ${jsValue(value)},`;
      return line.length <= 118 ? line : `  ${js(key)}:\n    ${jsValue(value)},`;
    });
    fs.writeFileSync(path.join(dir, `${area}.ts`), [
      "import type { Catalog } from '../../catalog';",
      '',
      `/** ${AREA_TITLES.get(area) ?? area}. Which file a text stands in and the order come from \`node scripts/i18n.mjs arrange\`; edit the translations. */`,
      `export const ${constName(area)}: Catalog = {`,
      ...lines,
      '};',
      '',
    ].join('\n'));
  }
  fs.writeFileSync(path.join(dir, 'index.ts'), [
    `// The catalog of "${language}", one file per area of the interface. Written by \`node scripts/i18n.mjs arrange\`.`,
    '//',
    '// This chunk is loaded while every module that uses `t()` waits for it (src/i18n/index.ts). It must not',
    '// import anything from the app at run time, or the built bundle waits on itself and the page stays empty:',
    '// types and the area files of this folder only.',
    "import type { Catalog } from '../../catalog';",
    ...areas.map(area => `import { ${constName(area)} } from './${area}';`),
    '',
    `const catalog: Catalog = { ${areas.map(area => `...${constName(area)}`).join(', ')} };`,
    'export default catalog;',
    '',
  ].join('\n'));
  return conflicts;
}

/** Changes an English text everywhere: in the source calls and as the key of every catalog. Returns the files changed. */
export function renameText(from, to, root = process.cwd()) {
  const changed = [];
  const targets = [...sourceFiles(root)];
  for (const language of catalogLanguages(root)) {
    const dir = path.join(root, CATALOG_DIR, language);
    targets.push(...fs.readdirSync(dir).filter(name => name.endsWith('.ts') && name !== 'index.ts').map(name => path.join(dir, name)));
  }
  for (const full of targets) {
    const content = fs.readFileSync(full, 'utf8');
    if (!content.includes(from.split('\n')[0].slice(0, 20))) continue;
    const sourceFile = parse(full);
    const inCatalog = full.startsWith(path.join(root, CATALOG_DIR));
    const names = inCatalog ? null : importedNames(sourceFile);
    if (names && !names.size) continue;
    const edits = [];
    const visit = node => {
      if (inCatalog) {
        if (ts.isPropertyAssignment(node) && literalText(node.name) === from) edits.push(node.name);
      } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && names.has(node.expression.text)) {
        for (const argument of node.arguments) if (literalText(argument) === from) edits.push(argument);
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    if (!edits.length) continue;
    let result = content;
    for (const node of edits.sort((a, b) => b.getStart() - a.getStart())) result = result.slice(0, node.getStart()) + js(to) + result.slice(node.getEnd());
    fs.writeFileSync(full, result);
    changed.push(path.relative(root, full).split(path.sep).join('/'));
  }
  return changed;
}
