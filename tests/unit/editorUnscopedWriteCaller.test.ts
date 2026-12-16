// @vitest-environment node
import { afterEach, beforeEach, expect, it } from 'vitest';
import { create, type StateCreator } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import {
  getUnscopedEditorWrites,
  reportUnscopedEditorWrite,
  resetUnscopedEditorWrites,
} from '../../src/services/project/repository/transaction/editorUnscopedWrites';
import {
  installStoreMutationBoundary,
  withRepositoryStoreMutation,
} from '../../src/services/project/repository/transaction/storeMutationBoundary';

interface Probe { value: number; later: () => Promise<void> }
// An inner middleware like the mutation lease, under a name no file-name list knows: a minified build looks like this.
const qx = <T,>(initializer: StateCreator<T>): StateCreator<T> => (set, get, store) => {
  const zq = ((...args: Parameters<typeof set>) => set(...args)) as typeof set;
  store.setState = zq;
  return initializer(zq, get, store);
};
const useProbe = create<Probe>()(subscribeWithSelector(withRepositoryStoreMutation('probe', qx<Probe>((set) => ({
  value: 0,
  later: async () => {
    await Promise.resolve();
    set({ value: 2 });
  },
})))));

beforeEach(() => {
  resetUnscopedEditorWrites();
  // Every write counts as unscoped content here.
  installStoreMutationBoundary({
    assertAllowed: () => {},
    beginAction: () => null,
    prepare: (domain, _before, patch, _replacing, entries) => reportUnscopedEditorWrite(domain, Object.keys(patch as object), entries),
    finish: () => {},
    endAction: () => {},
  });
});
afterEach(() => installStoreMutationBoundary(null));

function writeFromService(value: number): void {
  useProbe.setState({ value });
}

it('names the writer, not a store wrapper, without relying on file names', () => {
  writeFromService(1);
  const [write] = getUnscopedEditorWrites();
  expect(write).toMatchObject({ domain: 'probe', fields: ['value'] });
  expect(write!.caller).toMatch(/^writeFromService /);
  expect(write!.caller).toContain('editorUnscopedWriteCaller.test.ts');
});

it('names an action that writes after an await', async () => {
  await useProbe.getState().later();
    expect(getUnscopedEditorWrites().map(write => write.caller)).toEqual([expect.stringMatching(/later/)]);
});

it('adds the next frames as plain positions, and reports each caller once', () => {
  writeFromService(1);
  writeFromService(3);
  const writes = getUnscopedEditorWrites();
  expect(writes).toHaveLength(1);
  const { frames } = writes[0]!;
  expect(frames.length).toBeGreaterThan(0);
  expect(frames.length).toBeLessThanOrEqual(6);
  for (const frame of frames) expect(frame).toMatch(/^[^\s()?]+:\d+:\d+$/);
  expect(frames[0]).toContain('editorUnscopedWriteCaller.test.ts');
});

it('falls back to file names where the browser has no captureStackTrace', () => {
  const errors = Error as unknown as { captureStackTrace?: unknown };
  const original = errors.captureStackTrace;
  errors.captureStackTrace = undefined;
  try {
    writeFromService(4);
  } finally {
    errors.captureStackTrace = original;
  }
  // Without the cut, the first frame no file name marks as plumbing counts: here the boundary of this test.
  const [write] = getUnscopedEditorWrites();
  expect(write!.caller).toContain('editorUnscopedWriteCaller.test.ts');
  for (const frame of write!.frames) expect(frame).toMatch(/^[^\s()?]+:\d+:\d+$/);
});

// Firefox and Safari have no captureStackTrace and write frames as `name@place`; V8 can write them so for the test.
function withForeignStackFormat(format: 'firefox' | 'safari', action: () => void): void {
  const errors = Error as unknown as {
    captureStackTrace?: unknown;
    prepareStackTrace?: (error: Error, sites: NodeJS.CallSite[]) => string;
  };
  const { captureStackTrace, prepareStackTrace } = errors;
  errors.captureStackTrace = undefined;
  errors.prepareStackTrace = (_error, sites) => sites.map(site => {
    const place = `${site.getFileName() ?? ''}:${site.getLineNumber()}:${site.getColumnNumber()}`;
    const name = site.getFunctionName() ?? '';
    if (format === 'safari') return name ? `${name}@${place}` : place;
    return `${name ? `withRepositoryStoreMutation/</${name}` : ''}@${place}`;
  }).join('\n');
  try {
    action();
  } finally {
    errors.captureStackTrace = captureStackTrace;
    errors.prepareStackTrace = prepareStackTrace;
  }
}

it.each(['firefox', 'safari'] as const)('names the writer from a %s stack, never an unknown caller', (format) => {
  withForeignStackFormat(format, () => writeFromService(5));
  const [write] = getUnscopedEditorWrites();
  expect(write!.caller).not.toBe('unknown caller');
  expect(write!.caller).toMatch(/^writeFromService \(/);
  expect(write!.caller).toContain('editorUnscopedWriteCaller.test.ts');
  expect(write!.frames.length).toBeGreaterThan(0);
  for (const frame of write!.frames) expect(frame).toMatch(/^[^\s()?]+:\d+:\d+$/);
});
