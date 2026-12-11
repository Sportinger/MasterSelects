// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeployGuardError, deployPages, isDocsSyncOutput } from '../../scripts/deploy-pages.mjs';
import { findLazyChunks } from '../../scripts/check-built-editor.mjs';
import { checkGreenCi, checkOwnBuild, onlyVersionLinesChanged, readEditorCatalogDigest } from '../../scripts/deploy-pages-checks.mjs';
import { HOSTED_AGENT_FAST_V2_EDITOR_TOOL_CATALOG_DIGEST } from '../../src/services/kernelClient/hostedAgent/fastV2StartContract';

const HEAD = 'a'.repeat(40);
const HEALTH = 'https://fassandra.de/kernel/health';
const CONTRACT = 'src/services/kernelClient/hostedAgent/fastV2StartContract.ts';
const PIN = `sha256:${'1'.repeat(64)}`;
const OTHER_PIN = `sha256:${'2'.repeat(64)}`;
const healthWith = (intelligence: Record<string, unknown>) => JSON.stringify({ ok: true, intelligence });
const PREVIOUS = 'https://prev123.masterselects.pages.dev';

let root: string;
let calls: string[][];
let served: Record<string, string>;

function writeBuild(overrides: Record<string, unknown> = {}): void {
  mkdirSync(path.join(root, 'dist', 'assets'), { recursive: true });
  writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '3.2.6' }));
  writeFileSync(path.join(root, 'dist', 'build-info.json'), JSON.stringify({
    schema: 'masterselects-build/v1', version: '3.2.6', buildId: '2026-10-21T20:00:00.000Z',
    sourceRevision: HEAD, sourceDirty: false, releaseId: `masterselects-3.2.6-${HEAD}`, ...overrides,
  }));
  mkdirSync(path.join(root, path.dirname(CONTRACT)), { recursive: true });
  writeFileSync(path.join(root, CONTRACT), `export const HOSTED_AGENT_FAST_V2_EDITOR_TOOL_CATALOG_DIGEST =\n  '${PIN}' as const;`);
  writeFileSync(path.join(root, 'dist', 'index.html'), '<script type="module" crossorigin src="/assets/index-new.js"></script>');
  writeFileSync(path.join(root, 'dist', 'assets', 'index-new.js'), 'new URL("/assets/projectStorage.worker-new1.js",import.meta.url)');
  writeFileSync(path.join(root, 'dist', 'assets', 'projectStorage.worker-new1.js'), 'self.onmessage=()=>{}');
}

function fakeRun(options: { greenRuns?: string[]; dirty?: boolean; statusAfterBuild?: string; startFails?: boolean } = {}) {
  let built = false;
  return (command: string, args: string[]): string => {
    calls.push([command, ...args]);
    const line = [command, ...args].join(' ');
    if (line === 'git rev-parse HEAD') return `${HEAD}\n`;
    if (line.startsWith('gh run list')) return JSON.stringify((options.greenRuns ?? [HEAD]).map(headSha => ({ headSha })));
    if (line.startsWith('git status')) {
      if (built && options.statusAfterBuild !== undefined) return options.statusAfterBuild;
      return options.dirty ? ' M src/App.tsx\n' : '';
    }
    if (line.startsWith('npx wrangler pages deployment list')) {
      return `Fetching deployments...\n${JSON.stringify([{ Deployment: `${PREVIOUS}/`, Source: 'bbbbbbb' }])}`;
    }
    if (line.startsWith('npx wrangler pages deploy ')) return '';
    if (line === 'node scripts/check-built-editor.mjs --dist dist') {
      if (options.startFails) throw new Error('exit 1');
      return '';
    }
    if (line.startsWith('npm run build:deploy')) { built = true; return ''; }
    throw new Error(`unexpected command: ${line}`);
  };
}

function deployCalls(): string[][] {
  return calls.filter(call => call.slice(0, 4).join(' ') === 'npx wrangler pages deploy');
}

async function runDeploy(argv: string[], run = fakeRun()) {
  return deployPages({ argv, cwd: root, run, log: () => {} });
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'deploy-pages-'));
  calls = [];
  served = {
    [HEALTH]: healthWith({ editorToolCatalogDigests: [OTHER_PIN, PIN] }),
    [`${PREVIOUS}/editor`]: '<script type="module" crossorigin src="/assets/index-prev.js"></script><link rel="stylesheet" href="/assets/index-prev.css">',
    [`${PREVIOUS}/assets/index-prev.js`]: 'const w=new URL("/assets/projectStorage.worker-prev1.js",import.meta.url);import("./App-prev.js")',
    [`${PREVIOUS}/assets/index-prev.css`]: 'body{}',
    [`${PREVIOUS}/assets/App-prev.js`]: 'export default 1',
    [`${PREVIOUS}/assets/projectStorage.worker-prev1.js`]: 'self.onmessage=()=>{}',
  };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (url in served
    ? new Response(served[url], { status: 200, headers: { 'content-type': 'application/javascript' } })
    : new Response('not found', { status: 404, headers: { 'content-type': 'text/html' } }))));
  writeBuild();
});

afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(root, { recursive: true, force: true });
});

describe('deploy:pages guard', () => {
  it('runs every check and retention in a dry run but never deploys', async () => {
    const result = await runDeploy(['--dry-run', '--skip-build']);
    expect(result.deployed).toBe(false);
    expect(deployCalls()).toEqual([]);
    for (const name of ['index-prev.js', 'index-prev.css', 'App-prev.js', 'projectStorage.worker-prev1.js']) {
      expect(existsSync(path.join(root, 'dist', 'assets', name))).toBe(true);
    }
    expect(result.deployArgs).toEqual(['wrangler', 'pages', 'deploy', 'dist', '--project-name', 'masterselects', '--branch', 'main']);
  });

  it('builds first and deploys with the documented flags once all checks pass', async () => {
    const result = await runDeploy([]);
    expect(result.deployed).toBe(true);
    const order = calls.map(call => call.slice(0, 4).join(' '));
    expect(order.indexOf('npm run build:deploy')).toBeLessThan(order.indexOf('npx wrangler pages deployment'));
    expect(deployCalls()).toEqual([['npx', 'wrangler', 'pages', 'deploy', 'dist', '--project-name', 'masterselects', '--branch', 'main']]);
  });

  it('refuses to deploy a build that does not start, also with --skip-ci', async () => {
    const error = await runDeploy(['--skip-build', '--skip-ci'], fakeRun({ startFails: true })).catch((caught: unknown) => caught);
    expect((error as DeployGuardError).step).toBe('Start check');
    expect(deployCalls()).toEqual([]);
  });

  it('refuses before the build when the live kernel does not accept the tool catalog, also with --kernel-pin', async () => {
    served[HEALTH] = healthWith({ editorToolCatalogDigests: [OTHER_PIN] });
    const error = await runDeploy(['--skip-ci', '--kernel-pin', PIN]).catch((caught: unknown) => caught);
    expect((error as DeployGuardError).step).toBe('Kernel check');
    expect((error as Error).message).toContain(`it accepts ${OTHER_PIN}`);
    expect(calls.some(call => call[0] === 'npm')).toBe(false);
    expect(deployCalls()).toEqual([]);
  });

  it('needs the build digest confirmed by hand while the live kernel does not report its catalogs', async () => {
    served[HEALTH] = healthWith({});
    for (const argv of [[], ['--kernel-pin', OTHER_PIN]]) {
      const error = await runDeploy(['--skip-build', ...argv]).catch((caught: unknown) => caught);
      expect((error as Error).message).toContain(`pass --kernel-pin ${PIN}`);
    }
    expect(deployCalls()).toEqual([]);
    expect((await runDeploy(['--skip-build', '--kernel-pin', PIN])).deployed).toBe(true);
  });

  it('refuses when the live kernel cannot be reached', async () => {
    delete served[HEALTH];
    const error = await runDeploy(['--skip-build', '--kernel-pin', PIN]).catch((caught: unknown) => caught);
    expect((error as Error).message).toContain(`${HEALTH} answered 404`);
    expect(deployCalls()).toEqual([]);
  });

  it('reads the digest from the real start contract', () => {
    expect(readEditorCatalogDigest(readFileSync(CONTRACT, 'utf8'))).toBe(HOSTED_AGENT_FAST_V2_EDITOR_TOOL_CATALOG_DIGEST);
  });

  it('finds the chunks the page loads later, also behind other chunks, but no worker scripts', () => {
    const write = (name: string, code: string) => writeFileSync(path.join(root, 'dist', 'assets', name), code);
    write('index-new.js', 'import{a}from"./shared-1.js";import"./side-1.js";const p=()=>import("./Panel-1.js");new URL("/assets/projectStorage.worker-new1.js",import.meta.url)');
    write('shared-1.js', 'export const a=()=>import(`./Dialog-1.js`)');
    write('Panel-1.js', 'import("./Deep-1.js")');
    expect(findLazyChunks(path.join(root, 'dist'))).toEqual(['Deep-1.js', 'Dialog-1.js', 'Panel-1.js']);
  });

  it('refuses to deploy when the previous storage worker could not be retained', async () => {
    delete served[`${PREVIOUS}/assets/projectStorage.worker-prev1.js`];
    const error = await runDeploy(['--skip-build']).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(DeployGuardError);
    expect((error as Error).message).toMatch(/storage worker projectStorage\.worker-prev1\.js of the previous deployment is not in dist\/assets/);
    expect(deployCalls()).toEqual([]);
  });

  it('refuses to deploy when the previous deployment serves no entry page', async () => {
    served = { [HEALTH]: served[HEALTH] };
    const error = await runDeploy(['--skip-build']).catch((caught: unknown) => caught);
    expect((error as Error).message).toMatch(/served no entry page/);
    expect((error as Error).message).toMatch(/no projectStorage\.worker-\*\.js is reachable/);
    expect(deployCalls()).toEqual([]);
  });

  it('refuses a build from a dirty checkout or another commit before touching deployments', async () => {
    writeBuild({ sourceDirty: true, sourceRevision: 'c'.repeat(40) });
    const error = await runDeploy(['--skip-build'], fakeRun({ dirty: true })).catch((caught: unknown) => caught);
    expect((error as DeployGuardError).step).toBe('Build check');
    expect((error as DeployGuardError).problems).toHaveLength(3);
    expect(calls.some(call => call.includes('deployment'))).toBe(false);
    expect(deployCalls()).toEqual([]);
  });

  it('deploys when the build only re-syncs the docs-site pages of a checkout that was clean before it', async () => {
    const logs: string[] = [];
    const run = fakeRun({ statusAfterBuild: ' M docs-site/src/content/docs/features/debugging.md\n?? docs-site/public/assets/workflows/\n' });
    const result = await deployPages({ argv: [], cwd: root, run, log: line => logs.push(line) });
    expect(result.deployed).toBe(true);
    expect(logs.some(line => /commit the docs-site sync/.test(line) && line.includes('debugging.md'))).toBe(true);
  });

  it('refuses to deploy when the build changes files outside the docs-site sync output', async () => {
    const run = fakeRun({ statusAfterBuild: ' M docs-site/src/content/docs/features/debugging.md\n M docs-site/package-lock.json\n' });
    const error = await runDeploy([], run).catch((caught: unknown) => caught);
    expect((error as DeployGuardError).step).toBe('Build check');
    expect((error as Error).message).toMatch(/outside the docs-site sync output: docs-site\/package-lock\.json$/m);
    expect(deployCalls()).toEqual([]);
  });

  it('refuses a dirty checkout before building', async () => {
    const error = await runDeploy([], fakeRun({ dirty: true })).catch((caught: unknown) => caught);
    expect((error as DeployGuardError).step).toBe('Checkout check');
    expect((error as Error).message).toMatch(/src\/App\.tsx/);
    expect(calls.some(call => call[1] === 'run' && call[2] === 'build:deploy')).toBe(false);
    expect(deployCalls()).toEqual([]);
  });

  it('refuses to deploy without a green Security Checks run', async () => {
    const error = await runDeploy(['--skip-build'], fakeRun({ greenRuns: [] })).catch((caught: unknown) => caught);
    expect((error as DeployGuardError).step).toBe('CI check');
    expect(calls.some(call => call[1] === 'run' && call[2] === 'build:deploy')).toBe(false);
    expect(deployCalls()).toEqual([]);
  });

  it('deploys without asking GitHub for Security Checks only with --skip-ci, and says so', async () => {
    const logs: string[] = [];
    const result = await deployPages({ argv: ['--skip-build', '--skip-ci'], cwd: root, run: fakeRun({ greenRuns: [] }), log: line => logs.push(line) });
    expect(result.deployed).toBe(true);
    expect(calls.some(call => call[0] === 'gh')).toBe(false);
    expect(logs.join('\n')).toMatch(/CI check skipped/);
  });
});

describe('deploy:pages tool errors', () => {
  function failingGh(error: Error) {
    const run = fakeRun();
    return (command: string, args: string[]): string => {
      if (command === 'gh') { calls.push([command, ...args]); throw error; }
      return run(command, args);
    };
  }

  it('explains a missing GitHub CLI instead of a raw spawn error', async () => {
    const missing = Object.assign(new Error('gh was not found; install it or add it to PATH'), { code: 'ENOENT' });
    const error = await runDeploy(['--skip-build'], failingGh(missing)).catch((caught: unknown) => caught);
    expect((error as DeployGuardError).step).toBe('CI check');
    expect((error as Error).message).toMatch(/GitHub CLI gh was not found; install it and run `gh auth login` \(it is required to prove a green Security Checks run/);
    expect(deployCalls()).toEqual([]);
  });

  it('explains an unauthenticated GitHub CLI', async () => {
    const unauthenticated = Object.assign(new Error('Command failed: gh run list'), {
      status: 4, stderr: 'To get started with GitHub CLI, please run:  gh auth login\n',
    });
    const error = await runDeploy(['--skip-build'], failingGh(unauthenticated)).catch((caught: unknown) => caught);
    expect((error as Error).message).toMatch(/GitHub CLI gh is not authenticated; run `gh auth login`/);
    expect(deployCalls()).toEqual([]);
  });

  it('refuses a custom --dist when it would build into dist', async () => {
    const error = await runDeploy(['--dist', 'out']).catch((caught: unknown) => caught);
    expect((error as DeployGuardError).step).toBe('Argument check');
    expect((error as Error).message).toMatch(/--dist out needs --skip-build/);
    expect(calls).toEqual([]);
  });
});

describe('deploy:pages entrypoint', () => {
  it('runs when started directly with node (file URL comparison, not a file:// string concat)', () => {
    const script = path.resolve(__dirname, '../../scripts/deploy-pages.mjs');
    const result = spawnSync(process.execPath, [script, '--no-such-flag'], { encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/NOT DEPLOYED\. Unknown argument: --no-such-flag/);
  });
});

describe('deploy:pages checks', () => {
  const bump = [
    '--- a/package.json', '+++ b/package.json', '@@ -3 +3 @@', '-  "version": "3.2.5",', '+  "version": "3.2.6",',
  ].join('\n');

  it('accepts a release commit that only bumps the version of a green commit', () => {
    const green = 'b'.repeat(40);
    const covered = checkGreenCi({
      head: HEAD,
      successfulRuns: [{ headSha: green }],
      describeRange: () => ({ files: ['package.json', 'package-lock.json', 'src/version.ts', 'src/changelog-data.json'], manifestDiff: bump }),
    });
    expect(covered).toEqual({ problems: [], coveredBy: green });
  });

  it('rejects a green parent when code or package scripts changed since', () => {
    const codeChange = checkGreenCi({
      head: HEAD, successfulRuns: [{ headSha: 'b'.repeat(40) }],
      describeRange: () => ({ files: ['src/version.ts', 'src/App.tsx'], manifestDiff: '' }),
    });
    expect(codeChange.coveredBy).toBeNull();
    expect(onlyVersionLinesChanged(`${bump}\n+    "deploy": "rm -rf /",`)).toBe(false);
    const notAncestor = checkGreenCi({ head: HEAD, successfulRuns: [{ headSha: 'b'.repeat(40) }], describeRange: () => null });
    expect(notAncestor.problems[0]).toMatch(/no green Security Checks run/);
  });

  it('treats only the docs-site sync output as derived build output', () => {
    expect(isDocsSyncOutput('docs-site/src/content/docs/features/product-analytics.md')).toBe(true);
    expect(isDocsSyncOutput('docs-site/src/content/docs/getting-started/overview.md')).toBe(true);
    expect(isDocsSyncOutput('docs-site/public/assets/workflows/export-settings.webp')).toBe(true);
    expect(isDocsSyncOutput('docs-site/package-lock.json')).toBe(false);
    expect(isDocsSyncOutput('docs/Features/Debugging.md')).toBe(false);
  });

  it('requires the new build to carry its own entry chunks and storage worker', () => {
    expect(checkOwnBuild({ indexHtmlReferences: new Set(['index-new.js']), hasAsset: () => true, assetNames: ['index-new.js'] }))
      .toEqual(['dist/assets contains no projectStorage.worker-*.js']);
    expect(checkOwnBuild({ indexHtmlReferences: new Set(), hasAsset: () => true, assetNames: ['projectStorage.worker-x1.js'] }))
      .toEqual(['dist/index.html references no /assets/ entry chunk']);
  });
});
