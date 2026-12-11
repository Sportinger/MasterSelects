// Finds the texts in the JSX of the source that do not go through the language system yet, and wraps
// the ones that can be wrapped mechanically in `t()`. Used by scripts/i18n.mjs (`bare`, `wrap`) and by
// tests/unit/i18nCatalog.test.ts. Rules and the functions themselves: docs/Features/Languages.md.
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

/** Attributes whose value a person reads. */
export const TEXT_ATTRIBUTES = new Set(['title', 'aria-label', 'aria-description', 'aria-valuetext', 'aria-roledescription',
  'placeholder', 'alt', 'label', 'tooltip', 'description', 'hint']);
/** An element of this kind next to a text means the text is part of a sentence with markup in it. */
const INLINE_ELEMENTS = new Set(['b', 'strong', 'em', 'i', 'a', 'code', 'span', 'kbd', 'u', 'small', 'mark', 'sub', 'sup']);
const UNIT = /^(px|pt|em|ms|s|fps|dB|Hz|kHz|KB|MB|GB|deg|bpm|x)$/;
const GERMAN = /[äöüÄÖÜß]/;
const I18N_NAMES = ['t', 'tx', 'tr', 'plural', 'msg', 'msgx'];

/** Names that are the same in every language. */
const NAME = /^(MasterSelects|OptiX)$/;

/** Something to translate: at least two letters, and not just a unit, a product name or a symbol (`&times;`). */
export const isReadable = text => {
  const plain = text.replace(/&[#\w]+;/g, ' ').replace(/[`·:|/\\-]/g, ' ').trim();
  return (plain.match(/\p{L}/gu)?.length ?? 0) >= 2 && !UNIT.test(plain) && !NAME.test(plain);
};

/** The text React shows for a JSX text node: lines trimmed and joined with one space. */
export function jsxTextValue(raw) {
  const lines = raw.split(/\r?\n/);
  return lines
    .map((line, index) => (index > 0 ? line.replace(/^[ \t]+/, '') : line))
    .map((line, index) => (index < lines.length - 1 ? line.replace(/[ \t]+$/, '') : line))
    .filter(line => line !== '')
    .join(' ');
}

const escaped = text => text.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n');
const quote = text => (text.includes("'") && !text.includes('"')
  ? `"${escaped(text)}"`
  : `'${escaped(text).replace(/'/g, "\\'")}'`);
/** Code, not language: the content of <style> and <script>. */
const inCodeElement = node => {
  for (let up = node.parent; up; up = up.parent) {
    if (ts.isJsxElement(up)) return ['style', 'script'].includes(up.openingElement.tagName.getText());
  }
  return false;
};
const stringOf = node => (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : null);
const isTrivia = node => ts.isJsxText(node) && node.text.trim() === '';
const isComment = node => ts.isJsxExpression(node) && !node.expression;

/** The string literals an expression can end up as: `a ? 'X' : 'Y'`, `value || 'X'`, `('X')`. */
function literalLeaves(expression, leaves = []) {
  if (!expression) return leaves;
  if (stringOf(expression) !== null) leaves.push(expression);
  else if (ts.isParenthesizedExpression(expression)) literalLeaves(expression.expression, leaves);
  else if (ts.isConditionalExpression(expression)) { literalLeaves(expression.whenTrue, leaves); literalLeaves(expression.whenFalse, leaves); }
  else if (ts.isBinaryExpression(expression) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(expression.operatorToken.kind)) {
    literalLeaves(expression.right, leaves);
  } else if (ts.isBinaryExpression(expression) && expression.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) literalLeaves(expression.right, leaves);
  return leaves;
}

/** Whether a text child stands alone, or is a piece of a sentence that continues in its neighbours. */
function sentencePiece(node) {
  const siblings = node.parent && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent)) ? node.parent.children.filter(kid => !isTrivia(kid) && !isComment(kid)) : [node];
  const index = siblings.indexOf(node);
  const carriesText = kid => (ts.isJsxText(kid) && isReadable(jsxTextValue(kid.text)))
    || (ts.isJsxExpression(kid) && literalLeaves(kid.expression).some(leaf => isReadable(leaf.text)));
  if (siblings.filter(carriesText).length > 1) return true;
  for (const neighbour of [siblings[index - 1], siblings[index + 1]]) {
    if (!neighbour) continue;
    if (ts.isJsxExpression(neighbour)) return true; // a value inside the sentence: needs a {placeholder}
    const tag = ts.isJsxElement(neighbour) ? neighbour.openingElement.tagName.getText() : ts.isJsxSelfClosingElement(neighbour) ? neighbour.tagName.getText() : '';
    if (INLINE_ELEMENTS.has(tag)) return true;
  }
  return false;
}

/** Names bound in the file, to see whether `t` is already taken (a time, a track, a tab). */
function boundNames(sourceFile) {
  const names = new Set();
  const visit = node => {
    const name = node.name;
    if (name && ts.isIdentifier(name) && (ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)
      || ts.isFunctionDeclaration(node) || ts.isImportSpecifier(node) || ts.isImportClause(node) || ts.isNamespaceImport(node))) names.add(name.text);
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return names;
}

function i18nImport(sourceFile) {
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !/(^|\/)i18n(\/rich)?$/.test(statement.moduleSpecifier.text ?? '')) continue;
    const bindings = statement.importClause?.namedBindings;
    const elements = bindings && ts.isNamedImports(bindings) ? bindings.elements : [];
    return { statement, names: new Map(elements.map(element => [(element.propertyName ?? element.name).text, element.name.text])) };
  }
  return null;
}

/**
 * The texts of one file that are not translated yet.
 * `simple`: can be wrapped as it stands. `manual`: a piece of a sentence, a template or an entity; a person
 * or agent rewrites it with placeholders. Each: { line, text, start, end, replacement? }.
 */
export function findBareTexts(file, content = fs.readFileSync(file, 'utf8')) {
  const sourceFile = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const imported = i18nImport(sourceFile);
  const local = new Set(imported ? I18N_NAMES.map(name => imported.names.get(name)).filter(Boolean) : []);
  const simple = [], manual = [];
  const lineOf = node => sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
  const wrapped = node => { // already inside t(), msg(), ...
    for (let up = node.parent; up && !ts.isJsxElement(up) && !ts.isJsxAttribute(up); up = up.parent) {
      if (ts.isCallExpression(up) && ts.isIdentifier(up.expression) && local.has(up.expression.text)) return true;
    }
    return false;
  };
  const note = (list, node, text, extra = {}) => list.push({ line: lineOf(node), text, start: node.getStart(sourceFile), end: node.getEnd(), ...extra });
  const leaves = (expression, piece) => {
    for (const leaf of literalLeaves(expression)) {
      if (!isReadable(leaf.text) || wrapped(leaf)) continue;
      if (GERMAN.test(leaf.text)) note(manual, leaf, leaf.text, { why: 'not English' });
      else if (piece) note(manual, leaf, leaf.text, { why: 'piece of a sentence' });
      else note(simple, leaf, leaf.text, { call: quote(leaf.text) });
    }
  };
  const visit = node => {
    if ((ts.isJsxText(node) || ts.isJsxExpression(node)) && inCodeElement(node)) return;
    if (ts.isJsxText(node)) {
      const text = jsxTextValue(node.text).trim();
      if (isReadable(text)) {
        const lead = node.text.match(/^\s*/)[0], tail = node.text.match(/\s*$/)[0];
        if (/&[#\w]+;/.test(text)) note(manual, node, text, { why: 'has an entity' });
        else if (GERMAN.test(text)) note(manual, node, text, { why: 'not English' });
        else if (sentencePiece(node)) note(manual, node, text, { why: 'piece of a sentence' });
        else simple.push({ line: sourceFile.getLineAndCharacterOfPosition(node.pos + lead.length).line + 1, text, start: node.pos, end: node.end, lead, tail, braces: true, call: quote(text) });
      }
    } else if (ts.isJsxExpression(node) && node.expression && node.parent && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      if (ts.isTemplateExpression(node.expression) && isReadable(node.expression.getText(sourceFile).replace(/\$\{[^}]*\}/g, ''))) note(manual, node, node.expression.getText(sourceFile), { why: 'template' });
      else leaves(node.expression, sentencePiece(node));
    } else if (ts.isJsxAttribute(node) && TEXT_ATTRIBUTES.has(node.name.getText(sourceFile)) && node.initializer) {
      const value = node.initializer;
      if (ts.isStringLiteral(value)) {
        if (isReadable(value.text)) {
          if (GERMAN.test(value.text)) note(manual, value, value.text, { why: 'not English' });
          else note(simple, value, value.text, { braces: true, call: quote(value.text) });
        }
      } else if (ts.isJsxExpression(value) && value.expression) {
        if (ts.isTemplateExpression(value.expression) && isReadable(value.expression.getText(sourceFile).replace(/\$\{[^}]*\}/g, ''))) note(manual, value, value.expression.getText(sourceFile), { why: 'template' });
        else leaves(value.expression, false);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return { sourceFile, imported, simple, manual };
}

/** Wraps the `simple` texts of a file in t() and adds the import. Returns the new content, or null when nothing changed. */
export function wrapFile(file, root = process.cwd(), content = fs.readFileSync(file, 'utf8')) {
  const { sourceFile, imported, simple } = findBareTexts(file, content);
  if (!simple.length) return null;
  const bound = boundNames(sourceFile);
  const name = imported?.names.get('t') ?? ['t', 'translate', 'translateText'].find(candidate => !bound.has(candidate));
  let result = content;
  for (const edit of simple.toSorted((a, b) => b.start - a.start)) {
    const call = `${name}(${edit.call})`;
    const text = edit.braces ? `${edit.lead ?? ''}{${call}}${edit.tail ?? ''}` : call;
    result = result.slice(0, edit.start) + text + result.slice(edit.end);
  }
  if (!imported?.names.has('t')) {
    let from = path.relative(path.dirname(file), path.join(root, 'src/i18n')).split(path.sep).join('/');
    if (!from.startsWith('.')) from = `./${from}`;
    const line = `import { ${name === 't' ? 't' : `t as ${name}`} } from '${from}';\n`;
    const imports = sourceFile.statements.filter(ts.isImportDeclaration);
    const at = imports.length ? imports.at(-1).getEnd() : sourceFile.statements[0]?.getFullStart() ?? 0;
    result = imports.length ? `${result.slice(0, at)}\n${line.trimEnd()}${result.slice(at)}` : result.slice(0, at) + line + result.slice(at);
  }
  return result;
}

/** Not part of the language system: itself, and the legal texts, which exist as whole documents per language. */
export const OUTSIDE = ['src/i18n', 'src/components/common/legal', 'src/test'];

/** The .tsx files of the interface: no tests, nothing of `OUTSIDE`. */
export function interfaceFiles(root = process.cwd(), dir = path.join(root, 'src')) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (!OUTSIDE.some(outside => full === path.join(root, outside)) && entry.name !== '__tests__') files.push(...interfaceFiles(root, full)); }
    else if (entry.name.endsWith('.tsx') && !/\.test\.tsx$/.test(entry.name)) files.push(full);
  }
  return files.sort();
}
