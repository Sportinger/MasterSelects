# Chunk recovery and deploys

For developers and agents. Overview: [Debugging and logging](./Debugging.md).

A tab opened before a deploy asks for chunk files the new deployment does not have. The editor recovers with a guarded reload, shows a root error screen instead of an empty page, and the deploy keeps the last deployments' chunks available. This page covers those paths and the startup compatibility module.

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 130" role="img" aria-labelledby="chunk-recovery-title">
<title id="chunk-recovery-title">A failed dynamic import, a React lazy render error, a failed CSS preload or a project storage worker that fails on startup all lead into chunkLoadRecovery; it checks cooldown, unsaved work, connection and visibility, then reloads or shows the plain-DOM reload notice.</title>
<rect class="docs-diagram-lane" x="10" y="8" width="200" height="26" rx="4" />
<text x="110" y="26" text-anchor="middle">vite:preloadError</text>
<rect class="docs-diagram-lane" x="10" y="38" width="200" height="26" rx="4" />
<text x="110" y="56" text-anchor="middle">React lazy render error</text>
<rect class="docs-diagram-lane" x="10" y="68" width="200" height="26" rx="4" />
<text x="110" y="86" text-anchor="middle">CSS preload failure</text>
<rect class="docs-diagram-lane" x="10" y="98" width="200" height="26" rx="4" />
<text x="110" y="116" text-anchor="middle">storage worker startup</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="280" y="40" width="200" height="50" rx="6" />
<text x="380" y="62" text-anchor="middle">chunkLoadRecovery</text>
<text x="380" y="79" text-anchor="middle">cooldown, veto, online</text>
<rect class="docs-diagram-clip" x="550" y="20" width="200" height="36" rx="6" />
<text x="650" y="43" text-anchor="middle">reload</text>
<rect class="docs-diagram-clip" x="550" y="74" width="200" height="36" rx="6" />
<text x="650" y="97" text-anchor="middle">reload notice</text>
<path d="M210 21 L276 55" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M210 51 L276 60" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M210 81 L276 70" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M210 111 L276 76" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M480 58 L546 40" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M480 72 L546 92" stroke="currentColor" stroke-width="1.5" fill="none" />
</svg>
<figcaption>One session cooldown and the unsaved-work veto cover every path.</figcaption>
</figure>

### Chunk-load recovery

A failed dynamic import can request one reload, with a 60-second session cooldown.
The `vite:preloadError` event must retain its default behavior: cancelling it makes
Vite resolve the failed import as `undefined`, causing a secondary React lazy-module
error. Requesting navigation is not proof that navigation completed; an unsaved-project
warning may cancel it. Preserve the original rejection so diagnostics and callers
retain the actual module failure.

More paths, and two wait conditions, lead into the same recovery (`src/runtime/chunkLoadRecovery.ts`):

- **React render errors.** A rejected `React.lazy` import is consumed by React and
  surfaces as a render error; no window hook sees it. The root error screen (below)
  passes such errors to `recoverFromChunkRenderError()`, so a failed `App-<hash>.js`
  reloads the page instead of staying on an error.
- **Offline.** When `navigator.onLine` is false the reload waits for the `online`
  event (`reload_waiting_online`) instead of failing again and spending the cooldown.
  Mobile tabs resumed from the background hit this most.
- **Background page.** The reload waits until the page is visible (`reload_waiting_visible`):
  phones cut the requests of a page that goes to the background.
- **Failed CSS preloads** ("Unable to preload CSS for …") count as chunk failures.
  A failed `<link rel="modulepreload">` does not: it is only a hint, and the import
  that needs the module reports its own result through `vite:preloadError`. Firefox
  153/154 fire `error` on the preload of the entry chunk while that chunk runs fine;
  counting it would reload a working editor and leave the "could not be loaded" notice on
  screen. It is logged as a warning breadcrumb, not as an error.
- **Project storage worker that fails before answering.** A worker 404 raises no
  chunk error, only `Project storage worker failed (storage phase: startup …)`.
  `StorageWorkerClient` reports such a failure (`src/runtime/workerLoadFailure.ts`);
  the recovery fetches the current page with `no-store` and reloads only when the
  server now serves another build (app version or module entry differs). A real
  worker error on the current build stays a visible error without a reload.

When the automatic reload is not possible (cooldown, unsaved project) or waits for
the connection, a plain-DOM notice (`src/runtime/chunkRecoveryNotice.ts`, outside
React so it survives an unmounted root) explains why and offers a Reload button.

### Protecting edits during chunk recovery

Project auto-sync registers a lightweight veto for automatic chunk-error reloads while an open project is dirty or the workspace contains unsaved work before a project file exists. Projectless store edits survive repeated auto-sync setup and HMR; existing media, timeline clips and chat messages are also checked when no project is open. Hydration/save mirroring does not mark new edits. The boot module queries this without importing editor stores. A veto records `reload_deferred`, leaves the original import rejected, and consumes neither the reload flag nor the cooldown marker. Creating/saving a clean project allows subsequent recovery. Explicit project closure clears the transient edit marker. Teardown removes the guard. Manual navigation uses the same unsaved-work condition. No automatic save is started; this does not fix the failed network request or promise that a failed lazy component can retry without a later reload. Store changes made while the repository hydrates (`withRepositoryHydration`: restoring the scratch workspace at startup, projection activation, composition switches) do not count as projectless edits, so an untouched editor neither vetoes chunk recovery nor asks for confirmation on leave.

### Root error screen

Every entry (editor, Chat, Medium, `/m`, landing, review, stage) renders inside
`AppErrorBoundary` (`src/components/common/AppErrorScreen.tsx`). A render error that
no inner boundary catches does not empty the page: it shows **Something went
wrong** with the error line, **Reload** (keyboard focus starts there) and **Copy
details** (error, stacks, version, build and page path, never the query). The screen
reports the crash once as `react_root_screen` with the component stack, logs a
`AppErrorScreen` warning, stops playback, and hands a stale-chunk error to
`recoverFromChunkRenderError()`. It does not save: a crashed render can leave
half-updated state, so the last save stays as it is and Reload opens it again.

When a project is open, the screen also offers **Open previous version**: for a saved
state that crashes again on every Reload. It opens the project one revision earlier and
reloads; each further press goes one revision further back. Nothing newer is deleted.
Details are in [Project Repository](Project-Repository.md#open-previous-version). A press
is counted as the diagnostic `project_previous_version` (steps and whether the project is
shared, no names or ids).

### Keeping old chunks available across deploys

Cloudflare Pages serves only the files of the active deployment, so a tab opened
before a deploy fails to lazy-load its old chunk names afterwards (404, unless the
edge cache still holds them). `npm run deploy:retain-assets` lists the last eight
production deployments (`wrangler pages deployment list`), crawls each one's entry
pages and `/assets/` chunks from its own `<id>.masterselects.pages.dev` URL and copies
missing hashed files into `dist/assets`. Pages deduplicates uploads by hash, so the
retained files add no upload cost; about 200 files per deployment are added. Old tabs
then keep working until they reload; the recovery above covers anything older.

The build itself fails when chunks depend on each other in a circle, for example through
a module that only passes on another module's export (`tools/chunkCycleGuard.ts`). Import
from the module that defines the export, such as `services/project/ProjectFileService`;
the error names the import to change. A circle inside one chunk is only found by starting
the build (`npm run test:build-boot`).

Retention only helps when it runs before the upload, so production deploys go through
`npm run deploy:pages` (`scripts/deploy-pages.mjs`, checks in
`scripts/deploy-pages-checks.mjs`) instead of a manual `wrangler pages deploy`. It
stops with `NOT DEPLOYED` and the failed check unless all of these hold: a green
`Security Checks` run for HEAD (or HEAD only changes the version lines and release
files of a green commit); the live kernel accepting the build's tool catalog (below);
a `dist` built by `npm run build:deploy` from exactly HEAD
with `sourceDirty: false` and the `package.json` version; the new build's own entry
chunks and `projectStorage.worker-*.js`; that build starting in a headless browser
(`npm run test:build-boot`: `/editor` and the phone editor `/m` reach their project list, storage worker running, no
uncaught error, every lazily loaded chunk initializes; Security Checks run it too,
because a circular import can break only the bundle); and, after retention, the live deployment's
entry chunks and its storage worker in `dist/assets`. `--dry-run` runs every check and
the retention into `dist` and prints the deploy command instead of running it;
`--skip-build` checks an existing `dist`. The checkout must be clean before the build.

The kernel rejects a chat start (`400 invalid_request`) whose tool catalog it does not
know. Before the build the script therefore compares the pinned digest in
`fastV2StartContract.ts` with `intelligence.editorToolCatalogDigests` from the live
`/kernel/health`. If the digest is not listed, deploy a kernel that accepts it first. A
kernel that does not report the list yet needs `--kernel-pin <digest>`: it confirms by
hand that this digest is accepted, and counts only for the build's own digest.

`build:deploy` runs `docs:build`, whose sync writes the generated, untracked docs-site pages
(`docs-site/src/content/docs/features/`, `getting-started/overview.md`,
`docs-site/public/assets/`) from `docs/Features` at HEAD. A tracked file among them
that changes does not stop the deploy, and the script names it. Any other file the
build changes stops it. The script also runs when started on Windows, where
its path is a drive path rather than a `file://` string.

Both deploy scripts start their tools through `scripts/run-command.mjs` without a
shell: `git` and `gh` run directly, `npx wrangler` runs the project's own
`node_modules/wrangler/bin/wrangler.js` with node, and only the `npm`/`npx` `.cmd`
shims on Windows go through `cmd.exe` with every argument quoted and escaped (no
DEP0190 warning, no unescaped arguments). A missing program is named (`git was not
found`), and a missing or logged-out GitHub CLI stops the CI check with "GitHub CLI gh
was not found / is not authenticated; run `gh auth login`". `--dist <dir>` other than
`dist` requires `--skip-build`, because `build:deploy` always writes `dist`; build
there with `vite build --outDir <dir>` first. The build plugins in
`tools/buildAssetPlugins.ts` write the FFmpeg core and the compressed SAM2 runtime into
the resolved `build.outDir`/`build.assetsDir`, and write nothing when the dev server
closes. `.gitattributes` keeps `*.mjs`, `*.cjs`, `*.sh` and other shebang scripts LF on
Windows checkouts, since a CRLF after `#!` breaks shells and vitest imports;
`tests/unit/scriptLineEndings.test.ts` guards that.

The pre-module bootstrap (`public/app-bootstrap.js`) only records the running version
and logs `[Version] Update detected`. It does not reload or clear Cache Storage:
the loaded page already is the deployed build, so such a reload would double every recovery
reload above, could alternate between two builds while a deploy propagates, and
would delete downloaded AI models (depth, roto, face, audio and landmark caches) on every
deploy. Worker-failure and chunk reloads share one session cooldown and the
unsaved-project guard, so a tab that fails again right after its recovery reload shows
the Reload notice instead of reloading in a loop.

### Copying-sort startup compatibility

`main.tsx` loads `runtime/arrayCopySorting.ts` immediately after boot diagnostics and before the UI graph. It installs `Array.prototype.toSorted` only when unavailable, preserving native implementations and sorting a fresh dense array rather than mutating application state. This addresses the missing-method startup errors seen in Chrome 109 sessions; it does not supply missing GPU, storage or media APIs. The isolated-browser check removes the native method before navigation and verifies the editor shell renders without a `toSorted` error. Unit coverage includes frozen state, stable equal-key order, sparse arrays, array-like inputs, custom iterators/species and invalid arguments.

`projectStorage.worker.ts` loads the same compatibility module before its repository
imports. Workers have their own JavaScript globals and do not inherit the main
window's polyfills. This prevents canonical record serialization and scratch
recovery from failing with `Object.keys(...).toSorted is not a function` in older
worker runtimes. The worker-entry regression check removes the native method and
serializes a nested recovery record without loading the UI entry point.

## Key files

| File | Role |
|---|---|
| `src/runtime/chunkLoadRecovery.ts` | recovery, cooldown, veto |
| `src/runtime/workerLoadFailure.ts`, `chunkRecoveryNotice.ts` | worker failures, reload notice |
| `src/components/common/AppErrorScreen.tsx` | root error screen |
| `public/app-bootstrap.js` | version check before the modules |
| `src/runtime/arrayCopySorting.ts` | `toSorted` for older runtimes |
| `scripts/deploy-pages.mjs`, `deploy-pages-checks.mjs` | guarded deploy |
| `scripts/retain-deployed-assets.mjs` | chunks of the last eight deployments |
| `scripts/run-command.mjs` | tool start without a shell |
| `tools/chunkCycleGuard.ts`, `tools/buildAssetPlugins.ts` | build checks and assets |
| `scripts/check-built-editor.mjs` | `test:build-boot` |

## Contracts and invariants

- `vite:preloadError` keeps its default behaviour; the original rejection is preserved.
- Chunk and worker reloads share one 60-second session cooldown and the unsaved-work veto; a veto consumes neither.
- The root error screen never saves.
- Production deploys go only through `npm run deploy:pages`.
- Scripts with a shebang stay LF in every checkout (`.gitattributes`).

## Tests

Under `tests/unit/`: `chunkLoadRecovery.test.ts`, `AppErrorScreen.test.tsx`, `appBootstrapVersionCheck.test.ts`, `arrayCopySorting.test.ts`, `projectStorageWorkerCompatibility.test.ts`, `chunkCycleGuard.test.ts`, `deployPagesGuard.test.ts`, `retainDeployedAssets.test.ts`, `deployRunCommand.test.ts`, `buildAssetPlugins.test.ts`, `scriptLineEndings.test.ts`. `npm run test:build-boot` starts the built bundle in a headless browser.

## Debugging

- Diagnostics name the recovery step: `reload_waiting_online`, `reload_waiting_visible`, `reload_deferred`.
- `[Version] Update detected` in the console: the page found a newer deployment.
- `NOT DEPLOYED` from `deploy:pages` names the failed check; `--dry-run` runs every check without deploying.
