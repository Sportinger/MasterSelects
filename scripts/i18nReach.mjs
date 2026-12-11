// Where the language module is loaded outside the page: workers and the server.
//
// `src/i18n/index.ts` reads the setting from localStorage and loads the catalog with a top-level await.
// - The server (`functions/`) must not load it at all: `check` reports every import chain as an error.
// - A worker has no localStorage. The module notices that and gives English at once, without waiting (a real
//   wait at the top of a worker module can lose the worker's first messages). The large workers load most of
//   the editor, so this is allowed; `check` names them. A text made inside a worker is therefore English: send
//   it as it is and translate it with `t(text)` where the interface shows it (mark it with `msg()`).

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const LANGUAGE_MODULE = 'src/i18n/index.ts';
const WORKER_START = /new\s+(?:Shared)?Worker\(\s*new URL\(\s*['"]([^'"]+)['"]|addModule\(\s*new URL\(\s*['"]([^'"]+)['"]/g;
const SKIP = /\.(test|spec)\.tsx?$|\.d\.ts$|(^|\/)(__tests__|__mocks__|test)\//;

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (entry.name !== 'node_modules') walk(full, files); }
    else if (/\.(ts|tsx|mts)$/.test(entry.name)) files.push(full);
  }
  return files;
}

function resolveImport(from, specifier) {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(from), specifier.replace(/\?.*$/, ''));
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}.mts`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** The modules a file loads at run time: static, re-exported and dynamic imports, without `import type`. */
function runtimeImports(file, content) {
  const sourceFile = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, false, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = [];
  const visit = node => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const named = clause?.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements : null;
      const typeOnly = clause?.isTypeOnly || (clause && !clause.name && named && named.length > 0 && named.every(element => element.isTypeOnly));
      if (!typeOnly) found.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && !node.isTypeOnly) {
      found.push(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
      found.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

/**
 * Import chains from a worker or a server function to the language module: the shortest one for every module
 * that imports it.
 * Returns [{ kind: 'worker' | 'server', chain: [file, ..., 'src/i18n/index.ts'] }].
 */
export function findLanguageReach(root = process.cwd()) {
  const relative = full => path.relative(root, full).split(path.sep).join('/');
  const sources = walk(path.join(root, 'src')).filter(file => !SKIP.test(relative(file)));
  const entries = new Map();
  for (const file of sources) {
    const name = relative(file);
    const content = fs.readFileSync(file, 'utf8');
    if (/(^src\/workers\/)|\.worker\.ts$|[wW]orklet\.ts$/.test(name)) entries.set(file, 'worker');
    for (const match of content.matchAll(WORKER_START)) {
      const target = resolveImport(file, match[1] ?? match[2]);
      if (target) entries.set(target, 'worker');
    }
  }
  for (const file of walk(path.join(root, 'functions'))) if (!SKIP.test(relative(file))) entries.set(file, 'server');

  const imports = new Map();
  const importsOf = file => {
    if (!imports.has(file)) {
      const content = fs.readFileSync(file, 'utf8');
      imports.set(file, runtimeImports(file, content).map(specifier => resolveImport(file, specifier)).filter(Boolean));
    }
    return imports.get(file);
  };
  const target = path.join(root, LANGUAGE_MODULE);
  const reach = [];
  for (const [entry, kind] of entries) {
    const from = new Map([[entry, null]]);
    const queue = [entry];
    while (queue.length) {
      const file = queue.shift();
      if (file === target) continue;
      for (const next of importsOf(file)) if (!from.has(next)) { from.set(next, file); queue.push(next); }
    }
    // One chain for every module that brings the language module in, not only the nearest one.
    for (const file of from.keys()) {
      if (file === target || !importsOf(file).includes(target)) continue;
      const chain = [relative(target)];
      for (let step = file; step; step = from.get(step)) chain.unshift(relative(step));
      reach.push({ kind, chain });
    }
  }
  return reach.sort((a, b) => a.chain.length - b.chain.length);
}

/** The module in each chain that brings the language module in, with the entry points it affects. */
export function languageReachBySource(reach) {
  const bySource = new Map();
  for (const { kind, chain } of reach) {
    const source = chain[chain.length - 2];
    const known = bySource.get(source) ?? { source, entries: [], chain };
    known.entries.push(`${kind} ${chain[0]}`);
    bySource.set(source, known);
  }
  for (const entry of bySource.values()) entry.entries.sort();
  return [...bySource.values()].sort((a, b) => b.entries.length - a.entries.length || a.source.localeCompare(b.source));
}
