import { afterEach, expect, it, vi } from 'vitest';
import { setRepositoryDomainPublication } from '../../src/services/project/repository/artifacts/RepositoryDomainPublication';
import { RepositoryError } from '../../src/services/project/repository/contracts';
import { scanRepositoryFiles } from '../../src/services/project/repository/lifecycle/repositoryFiles';

const entities = new Map(['church.glb', 'film.mp4'].map(name => [`artifact-file:RAW:${name}`, { type: 'repository-artifact-file', value: { artifactId: name } }]));
vi.mock('../../src/services/project/repository/lifecycle/editorRepositoryLifecycle', () => ({ getActiveRepositorySession: () => ({ coordinator: { getProjection: () => ({ entities }) } }) }));
const store = (error: Error) => setRepositoryDomainPublication({ readFile: async (_folder: string, name: string) => { if (name === 'church.glb') throw error; return new File(['x'], name); } } as never);
afterEach(() => setRepositoryDomainPublication(null));

it('still finds the other media when one file of a shared project is not on this device', async () => {
  store(new RepositoryError('corrupt', 'Required artifact file church.glb is missing'));
  expect([...(await scanRepositoryFiles('RAW')).keys()]).toEqual(['film.mp4']);
});
it('does not hide other failures', async () => {
  store(new RepositoryError('ownership', 'Another project is open')); await expect(scanRepositoryFiles('RAW')).rejects.toThrow('Another project');
});
