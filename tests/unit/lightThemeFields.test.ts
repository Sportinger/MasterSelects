import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Value fields in the Properties and Export panels sit on --input-bg, which is light in the light theme. A fixed dark
// background or a fixed white text there makes the value unreadable in one of the themes (Output → Name was black
// with dark text in 3.8.2). Their colours come from tokens.
const SHEETS = [
  'src/components/export/ExportInspector.css',
  'src/components/export/ExportPanel.css',
  'src/components/panels/properties/resolveInspector/ResolveInspector.css',
  'src/components/panels/properties/CaptionTab.css',
  'src/components/panels/properties/PropertiesPanel.css',
  'src/styles/shared-controls.css',
];
const FIELD = /(^|[\s,>])input\b|textarea|(^|[\s,>])select\b|-select\b|draggable-number-input|resolve-inspector-field\b(?!-static\b)[^,{]*\.draggable-number\b|field-static output/;
const FIXED = /^\s*(background(?:-color)?|color)\s*:\s*([^;]*?(#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b)[^;]*);/gim;

function fieldRules(css: string): Array<{ selector: string; fixed: string[] }> {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Array<{ selector: string; fixed: string[] }> = [];
  for (const match of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = match[1].trim().replace(/\s+/g, ' ');
    if (!FIELD.test(selector) || /\[data-theme|:hover|:focus|::placeholder|option\b|checkbox|range|touch/.test(selector)) continue;
    const fixed = [...match[2].matchAll(FIXED)].map(hit => hit[0].trim()).filter(hit => !/var\(|transparent/.test(hit));
    rules.push({ selector, fixed });
  }
  return rules;
}
const tokenBlock = (theme: string | null) => {
  const tokens = readFileSync('src/styles/tokens.css', 'utf8');
  const head = theme ? `[data-theme="${theme}"] {` : ':root {';
  const at = tokens.indexOf(head);
  return tokens.slice(at, tokens.indexOf('\n}', at));
};

describe('value fields in the Properties and Export panels in every theme', () => {
  it('take their background and text colours from tokens, never fixed dark or white ones', () => {
    let checked = 0;
    const fixed: string[] = [];
    for (const sheet of SHEETS) {
      for (const rule of fieldRules(readFileSync(sheet, 'utf8'))) {
        checked += 1;
        for (const hit of rule.fixed) fixed.push(`${sheet}: ${rule.selector} → ${hit}`);
      }
    }
    expect(fixed).toEqual([]);
    expect(checked).toBeGreaterThan(10);
  });

  it('write white on the dark field and the theme text on the light one', () => {
    expect(tokenBlock(null)).toMatch(/--input-text: #fff;/);
    expect(tokenBlock(null)).toMatch(/--input-text-editing: #d7e7fb;/);
    expect(tokenBlock('light')).toMatch(/--input-text: var\(--text-primary\);/);
    expect(tokenBlock('light')).toMatch(/--input-text-editing: var\(--text-primary\);/);
  });
});
