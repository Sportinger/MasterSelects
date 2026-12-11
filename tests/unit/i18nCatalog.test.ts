// The catalogs of the languages against the source (scripts/i18nCatalog.mjs): no entry the source no longer
// uses, the same placeholders, every plural form, each text in one area, and a current glossary page.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GLOSSARY_PAGE, buildGlossary, catalogLanguages, checkLanguage, extractSourceTexts } from '../../scripts/i18nCatalog.mjs';

function project(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-'));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), content);
  }
  return root;
}

describe('the catalogs in this repository', () => {
  const source = extractSourceTexts();

  it('marks texts without mistakes', () => {
    expect(source.problems).toEqual([]);
    expect(source.texts.size).toBeGreaterThan(0);
  });

  it.each(catalogLanguages())('%s has no errors', (language) => {
    expect(checkLanguage(language, source).errors).toEqual([]);
  });

  it('has a current glossary page (node scripts/i18n.mjs glossary)', () => {
    expect(fs.readFileSync(GLOSSARY_PAGE, 'utf8')).toBe(buildGlossary());
  });
});

describe('what the check finds', () => {
  const root = project({
    'src/panel.tsx': `import { t, tx, plural, msg } from './i18n';
      export const a = [t('Save'), t('{done} of {total}', { done: 1, total: 2 }), tx('verb', 'Open'), plural(2, '{count} clip', '{count} clips'), msg('Later'), t(name)];`,
    'src/other.ts': `const t = (text: string) => text; export const b = t('Not marked');`,
    'src/i18n/catalogs/de/index.ts': `import type { Catalog } from '../../catalog';\nimport { merge } from '../../catalog';\nimport { one } from './one';\nexport default merge(one);`,
    'src/i18n/catalogs/de/one.ts': `export const one = {
      'Save': 'Speichern', '{done} of {total}': '{done} von {all}', 'verb|Open': 'Öffnen',
      '{count} clips': { other: '{count} Clips' }, 'Gone': 'Weg' };`,
    'src/i18n/catalogs/de/two.ts': `export const two = { 'Save': 'Sichern' };`,
  });
  const source = extractSourceTexts(root);
  const result = checkLanguage('de', source, root);

  it('reads only calls of the i18n functions, with contexts, plurals and marked texts', () => {
    expect([...source.texts.keys()].toSorted()).toEqual(['Later', 'Save', 'verb|Open', '{count} clips', '{done} of {total}']);
    expect(source.dynamic).toEqual(['src/panel.tsx:2']);
  });

  it('reports wrong placeholders, missing plural forms, unused and doubled entries', () => {
    expect(result.errors).toEqual([
      'src/i18n/catalogs/de/index.ts: imports "../../catalog" at run time; a catalog may import types and the files of its own folder only',
      'one.ts: "{done} of {total}" uses {all}, {done} but the source text uses {done}, {total}',
      'one.ts: "{count} clips" lacks the plural form "one"',
      'one.ts: "Gone" is not used in the source any more',
      '"Save" stands in one.ts and in two.ts; keep one',
    ]);
  });

  it('lists the texts that are still English', () => {
    expect(result.missing).toEqual(['Later']);
  });
});
