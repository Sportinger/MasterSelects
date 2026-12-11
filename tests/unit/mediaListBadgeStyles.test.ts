import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The filling P badge of a proxy in progress lost its CSS in a timeline refactor and showed as plain
 * text "PP 8%". Every class the Media list renders must have a rule, so this cannot happen silently again.
 */
const root = path.resolve(__dirname, '../../src');
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
  .flatMap(entry => entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);
const css = walk(root).filter(file => file.endsWith('.css')).map(file => readFileSync(file, 'utf8')).join('\n');
const hasRule = (name: string) => new RegExp(`\\.${name.replace(/-/g, '\\-')}(?![\\w-])`).test(css);
const listDir = path.join(root, 'components/panels/media/list');

describe('Media list badges keep their styles', () => {
  it.each(readdirSync(listDir).filter(file => file.endsWith('.tsx')))('%s uses no class without a CSS rule', file => {
    const source = readFileSync(path.join(listDir, file), 'utf8');
    const names = new Set([...source.matchAll(/className="([^"]+)"/g)].flatMap(match => match[1].split(/\s+/)));
    expect([...names].filter(name => !hasRule(name))).toEqual([]);
  });

  it('styles the filling P badge like the A badge', () => {
    for (const name of ['proxy-fill-badge', 'proxy-fill-bg', 'proxy-fill-progress']) expect(hasRule(name), name).toBe(true);
    expect(css).toMatch(/\.media-panel\.wood \.proxy-fill-badge/);
  });
});
