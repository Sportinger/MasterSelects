import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const tokens = readFileSync('src/styles/tokens.css', 'utf8');
const menu = readFileSync('src/components/common/menuDialogs.css', 'utf8');

/** Every rule body for exactly this selector, joined (a selector may have several rules). */
function block(source: string, selector: string): string {
  const bodies: string[] = [];
  let at = source.indexOf(`${selector} {`);
  while (at >= 0) {
    const open = at + selector.length + 2;
    bodies.push(source.slice(open, source.indexOf('}', open)));
    at = source.indexOf(`${selector} {`, open);
  }
  expect(bodies.length, selector).toBeGreaterThan(0);
  return bodies.join('\n');
}
const declarations = (source: string) => new Map([...source.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(match => [match[1], match[2].trim()]));

describe('account menus in every theme', () => {
  it('keep the dark tokens inside their dark frame, so text stays readable in the light and midnight themes', () => {
    const dark = declarations(block(tokens, ':root'));
    const frame = declarations(block(menu, ':root :is(.welcome-overlay, .collab-dialog).ms-menu-dialog'));
    const themed = new Set<string>();
    for (const theme of ['light', 'midnight']) for (const name of declarations(block(tokens, `[data-theme="${theme}"]`)).keys()) themed.add(name);
    const used = [...themed].filter(name => /^--(accent|bg-|border|text-|danger|success|warning|info|veil|shadow|scrollbar|purple)/.test(name));
    expect(used.length).toBeGreaterThan(30);
    for (const name of used) expect(frame.get(name), name).toBe(dark.get(name));
  });

  it('outrank the light-theme frame of the welcome overlay whatever order the sheets load in', () => {
    expect(menu).not.toMatch(/(^|[^:]\s)\.welcome-overlay\.ms-menu-dialog/m);
    expect(menu).toContain(':root :is(.welcome-overlay, .collab-dialog).ms-menu-dialog {');
  });
});
