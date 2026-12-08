import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// Firefox 159/161: opening the scopes failed with "create_shader_module Shader '' validation error",
// because naga does not accept storage or uniform pointers as function parameters.
const NAGA = [process.env.NAGA, join(homedir(), '.cargo/bin/naga'), '/usr/local/bin/naga', '/usr/bin/naga'].find(path => path && existsSync(path));
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? files(join(dir, entry.name)) : /\.(ts|wgsl)$/.test(entry.name) ? [join(dir, entry.name)] : []);

it('no shader takes a storage or uniform pointer as a function parameter', () => {
  const offenders = files('src').filter(file => /:\s*ptr<\s*(storage|uniform|workgroup)\b/.test(readFileSync(file, 'utf8')));
  expect(offenders).toEqual([]);
});

it.skipIf(!NAGA).each(['Histogram', 'Vectorscope', 'Waveform'])('%s scope shaders pass the Firefox validator', name => {
  const source = readFileSync(`src/engine/analysis/${name}Scope.ts`, 'utf8');
  const shaders = [...source.matchAll(/`([^`]*@(?:vertex|fragment|compute)[^`]*)`/g)].map(match => match[1]);
  expect(shaders.length).toBeGreaterThanOrEqual(2);
  const dir = mkdtempSync(join(tmpdir(), 'scope-wgsl-'));
  try {
    for (const [index, code] of shaders.entries()) {
      const file = join(dir, `${index}.wgsl`);
      writeFileSync(file, code);
      execFileSync(NAGA!, [file], { stdio: 'pipe' });
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it('no shader names a value "meta", which WGSL reserves and every browser rejects', () => {
  const offenders = files('src').filter(file => [...readFileSync(file, 'utf8').matchAll(/`([^`]*@(?:vertex|fragment|compute)[^`]*)`/g)]
    .some(([, code]) => /\b(?:let|var)\s+meta\b|\bfn\s+\w+\([^)]*\bmeta\s*:/.test(code)));
  expect(offenders).toEqual([]);
});
