// The catalogs of the languages against the source (scripts/i18nCatalog.mjs): no entry the source no longer
// uses, the same placeholders, every plural form, each text in one area, and a current glossary page.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GLOSSARY_PAGE, areaOfText, arrangeLanguage, buildGlossary, catalogLanguages, checkLanguage, extractSourceTexts, renameText,
} from '../../scripts/i18nCatalog.mjs';
import { findBareTexts, wrapFile } from '../../scripts/i18nSource.mjs';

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
      import { tr } from './i18n/rich';
      export const a = [t('Save'), t('{done} of {total}', { done: 1, total: 2 }), tx('verb', 'Open'), plural(2, '{count} clip', '{count} clips'), msg('Later'), t(name), tr('Hold {key}', { key })];`,
    'src/other.ts': `const t = (text: string) => text; export const b = t('Not marked');`,
    'src/components/timeline/Ruler.tsx': `import { t } from '../../i18n'; export const c = [t('Zoom'), t('Save')];`,
    'src/i18n/catalogs/de/index.ts': `import type { Catalog } from '../../catalog';\nimport { merge } from '../../catalog';\nimport { app } from './app';\nexport default merge(app);`,
    'src/i18n/catalogs/de/app.ts': `export const app = {
      '{done} of {total}': '{done} von {all}', 'verb|Open': 'Öffnen',
      '{count} clips': { other: '{count} Clips' }, 'Gone': 'Weg', 'Zoom': 'Zoom', 'Hold {key}': '{key} halten' };`,
    'src/i18n/catalogs/de/shared.ts': `export const shared = { 'Save': 'Speichern' };`,
    'src/i18n/catalogs/de/two.ts': `export const two = { 'Save': 'Sichern' };`,
  });
  const source = extractSourceTexts(root);
  const result = checkLanguage('de', source, root);

  it('reads only calls of the i18n functions, with contexts, plurals, marked texts and sentences with parts', () => {
    expect([...source.texts.keys()].toSorted()).toEqual(['Hold {key}', 'Later', 'Save', 'Zoom', 'verb|Open', '{count} clips', '{done} of {total}']);
    expect(source.dynamic).toEqual(['src/panel.tsx:3']);
  });

  it('puts a text into the area that uses it, and into the shared area when several do', () => {
    expect(areaOfText(source.texts.get('Zoom')!.files)).toBe('timeline');
    expect(areaOfText(source.texts.get('Later')!.files)).toBe('app');
    expect(areaOfText(source.texts.get('Save')!.files)).toBe('shared');
  });

  it('reports run-time imports, wrong placeholders, missing plural forms, unused, misplaced and doubled entries', () => {
    expect(result.errors).toEqual([
      'src/i18n/catalogs/de/index.ts: imports "../../catalog" at run time; a catalog may import types and the files of its own folder only',
      'app.ts: "{done} of {total}" uses {all}, {done} but the source text uses {done}, {total}',
      'app.ts: "{count} clips" lacks the plural form "one"',
      'app.ts: "Gone" is not used in the source any more',
      'app.ts: "Zoom" belongs in timeline.ts; run: node scripts/i18n.mjs arrange',
      '"Save" stands in shared.ts and in two.ts; keep one',
    ]);
  });

  it('lists the texts that are still English', () => {
    expect(result.missing).toEqual(['Later']);
  });

  it('arranges the entries into their areas, keeps the translations and reports a text with two translations', () => {
    const conflicts = arrangeLanguage('de', root, source);
    expect(conflicts).toEqual([`"Save": shared.ts has 'Speichern', two.ts has 'Sichern'; the first is kept`]);
    const arranged = checkLanguage('de', source, root);
    expect(arranged.errors.filter(error => /belongs in|stands in|imports/.test(error))).toEqual([]);
    expect(fs.readdirSync(path.join(root, 'src/i18n/catalogs/de')).toSorted()).toEqual(['app.ts', 'index.ts', 'shared.ts', 'timeline.ts']);
    expect(fs.readFileSync(path.join(root, 'src/i18n/catalogs/de/timeline.ts'), 'utf8')).toContain("'Zoom': 'Zoom',");
  });

  it('renames an English text in the source and in the catalog and keeps its translation', () => {
    const changed = renameText('Zoom', 'Zoom level', root);
    expect(changed.toSorted()).toEqual(['src/components/timeline/Ruler.tsx', 'src/i18n/catalogs/de/timeline.ts']);
    expect(fs.readFileSync(path.join(root, 'src/components/timeline/Ruler.tsx'), 'utf8')).toContain("t('Zoom level')");
    expect(fs.readFileSync(path.join(root, 'src/i18n/catalogs/de/timeline.ts'), 'utf8')).toContain("'Zoom level': 'Zoom',");
  });
});

describe('texts in the JSX that do not go through the language system', () => {
  const file = path.join(os.tmpdir(), 'i18n-bare-sample.tsx');
  const code = `import { useState } from 'react';
export function Sample({ t, count, name }: { t: number; count: number; name: string }) {
  return (
    <div title="Close the panel" data-kind="Not text">
      <style>{\`.a { color: red; }\`}</style>
      <button aria-label={t > 0 ? 'Pause' : 'Play'}>
        Save all
      </button>
      <p>Delete {count} clips</p>
      <p>Hold <kbd>Alt</kbd> and drag</p>
      <span>{name || 'Untitled'}</span>
      <i>px</i>
    </div>
  );
}
`;

  it('tells the texts that stand alone from pieces of a sentence and skips code and units', () => {
    const found = findBareTexts(file, code);
    expect(found.simple.map(text => text.text)).toEqual(['Close the panel', 'Pause', 'Play', 'Save all', 'Alt', 'Untitled']);
    expect(found.manual.map(text => `${text.why}: ${text.text}`)).toEqual([
      'piece of a sentence: Delete', 'piece of a sentence: clips', 'piece of a sentence: Hold', 'piece of a sentence: and drag',
    ]);
  });

  it('wraps the texts that stand alone and picks another name when t is taken', () => {
    const wrapped = wrapFile(file, os.tmpdir(), code)!;
    expect(wrapped).toContain("import { t as translate } from './src/i18n';");
    expect(wrapped).toContain("title={translate('Close the panel')}");
    expect(wrapped).toContain("aria-label={t > 0 ? translate('Pause') : translate('Play')}");
    expect(wrapped).toMatch(/\n {8}\{translate\('Save all'\)\}\n/);
    expect(wrapped).toContain("{name || translate('Untitled')}");
    expect(wrapped).toContain('<p>Delete {count} clips</p>');
    expect(findBareTexts(file, wrapped).simple).toEqual([]);
  });
});
