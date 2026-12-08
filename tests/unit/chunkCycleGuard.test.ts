// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { build } from 'vite';
import { chunkCycleGuard, findChunkCycles } from '../../tools/chunkCycleGuard';

// A build whose chunks depend on each other in a circle only warned, and worked or broke at startup
// depending on unrelated imports.

/** Builds in-memory modules with the guard. `a.js` and `b.js` get a chunk each. */
function buildModules(modules: Record<string, string>) {
  return build({
    configFile: false, logLevel: 'silent',
    plugins: [chunkCycleGuard(), { name: 'modules', resolveId: id => id.replace('./', '') in modules ? id.replace('./', '') : null, load: id => modules[id] ?? null }],
    build: { write: false, minify: false, rollupOptions: { input: 'entry.js', preserveEntrySignatures: 'strict', output: { manualChunks: id => ({ 'a.js': 'a', 'b.js': 'b' })[id] } } },
  });
}

describe('chunk cycle guard', () => {
  it('finds direct and indirect circles once and leaves shared chunks alone', () => {
    expect(findChunkCycles(new Map([
      ['entry', ['a', 'shared']], ['a', ['b']], ['b', ['c']], ['c', ['a', 'shared']], ['shared', []],
    ]))).toEqual([['a', 'b', 'c']]);
    expect(findChunkCycles(new Map([['entry', ['a', 'b']], ['a', ['b']], ['b', []]]))).toEqual([]);
  });

  it('stops a build whose chunks import each other and passes one whose chunks do not', async () => {
    await expect(buildModules({
      'entry.js': 'import { a } from "./a.js"; console.log(a());',
      'a.js': 'import { b } from "./b.js"; export const a = () => b(); export const base = 1;',
      'b.js': 'import { base } from "./a.js"; export const b = () => base;',
    })).rejects.toThrow(/Circular dependency between chunks/);
    await expect(buildModules({
      'entry.js': 'import { a } from "./a.js"; console.log(a());',
      'a.js': 'import { b } from "./b.js"; export const a = () => b();',
      'b.js': 'export const b = () => 1;',
    })).resolves.toBeDefined();
  });
});
