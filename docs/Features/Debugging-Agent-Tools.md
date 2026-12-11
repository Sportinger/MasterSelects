# Agent debug tools

For developers and agents. Overview: [Debugging and logging](./Debugging.md).

The development server exposes the running editor to agents and scripts: an HTTP bridge to the AI tools, export and screenshot probes, a harness for project folders, and timing and quality tools. All of it exists only in development builds.

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 120" role="img" aria-labelledby="agent-tools-title">
<title id="agent-tools-title">An agent or script posts to /api/ai-tools on the Vite dev server with the bearer token from .ai-bridge-token; the dev bridge plugin forwards the call over HMR to the chosen browser tab, which runs the tool from the shared AI-tool registry with the devBridge caller context and returns the result.</title>
<rect class="docs-diagram-clip" x="10" y="35" width="150" height="50" rx="6" />
<text x="85" y="58" text-anchor="middle">agent or script</text>
<text x="85" y="75" text-anchor="middle">Bearer token</text>
<rect class="docs-diagram-clip" x="210" y="35" width="170" height="50" rx="6" />
<text x="295" y="58" text-anchor="middle">Vite dev server</text>
<text x="295" y="75" text-anchor="middle">/api/ai-tools</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="430" y="35" width="140" height="50" rx="6" />
<text x="500" y="58" text-anchor="middle">HMR bridge</text>
<text x="500" y="75" text-anchor="middle">target tab</text>
<rect class="docs-diagram-clip" x="620" y="35" width="130" height="50" rx="6" />
<text x="685" y="58" text-anchor="middle">AI-tool registry</text>
<text x="685" y="75" text-anchor="middle">devBridge context</text>
<path d="M160 60 L206 60" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M380 60 L426 60" stroke="currentColor" stroke-width="1.5" fill="none" />
<path d="M570 60 L616 60" stroke="currentColor" stroke-width="1.5" fill="none" />
</svg>
<figcaption>The same registry serves the in-app chat; dev-only handlers such as debugExport answer only on the devBridge surface.</figcaption>
</figure>

### HTTP bridge

In development, the HMR-backed browser client registers the dev HTTP bridge. It dispatches through the shared AI-tool registry with the `devBridge` caller context:

```text
POST /api/ai-tools
```

It supports the `_list` and `_status` meta-commands, plus targeted execution against a connected browser tab through the HMR bridge.

For bridge preflight, `GET /api/ai-tools` reports connected browser tabs without auth, while `GET /api/ai-tools/auth-check` validates the bearer token without dispatching a browser tool. This catches stale `.ai-bridge-token` files when multiple dev servers are running.

```powershell
$token = Get-Content -Path .ai-bridge-token -Raw
$headers = @{ Authorization = "Bearer $token"; 'Content-Type' = 'application/json' }
Invoke-RestMethod -Uri 'http://localhost:5173/api/ai-tools/auth-check' -Method Get -Headers $headers
```

The worker-first platform-evidence helper wraps these checks:

```powershell
npm run worker-first:platform:doctor -- --latest-per-platform
npm run worker-first:platform:status -- --latest-per-platform
npm run worker-first:platform:macos-runbook
```

`doctor` prints matrix status, platform proof summaries, bridge tab status,
fresh/stale tab counts, and `Bridge auth: ok` or the token error. `collect`
first waits for a fresh dev-bridge target tab to register
(`lastSeenAgoMs <= 10000` and not unresponsive), then waits `--wait-ms` again
after target-tab selection before dispatching the proof tool; the default is
5000ms. If doctor reports `Fresh tabs: 0/...`, foreground or reload the target
browser tab before collecting. Collection reports include readiness metadata
(`targetPollCount`, `targetWaitedMs`, selected tab before/after settle, and
actual settle wait) so a package can be audited for the required post-load wait.
`status`, `verify`, and `doctor` read matching companion `*.report.json` files
when present and print a non-blocking readiness audit (`missing report`,
`legacy report`, or `invalid`). Failed `collect` payloads are written as
`*.failed.json`, never `*.package.json`, so incomplete runs cannot displace the
latest valid per-platform package. `macos-runbook` prints the exact real-Mac
Safari/Firefox collection commands for the remaining platform packages; it is
not synthetic platform evidence.

### Export debug via bridge

Use `debugExport` when the UI export fails or appears stuck and the dev server plus browser tab are already running. It is a dev-bridge-only handler, not a public chat tool. With `download: true` the browser saves the file as `<filename>.<container>`: `filename` (without the extension) names it, otherwise the export settings' name; the result reports the saved name. The tutorial pipeline exports episodes this way and picks the file up from the Downloads folder.

```powershell
$token = Get-Content -Path .ai-bridge-token -Raw
$headers = @{ Authorization = "Bearer $token"; 'Content-Type' = 'application/json' }

$body = @{
  tool = 'debugExport'
  args = @{
    startTime = 0
    durationSeconds = 1.0
    width = 640
    height = 360
    fps = 15
    includeAudio = $false
    exportMode = 'fast'
    download = $false
    maxRuntimeMs = 25000
  }
} | ConvertTo-Json -Depth 6

Invoke-RestMethod -Uri 'http://localhost:5173/api/ai-tools' -Method Post -Headers $headers -Body $body
```

For the current timeline and export defaults:

```powershell
$body = @{ tool = 'debugExport'; args = @{ includeAudio = $true; exportMode = 'fast'; download = $false } } | ConvertTo-Json -Depth 6
Invoke-RestMethod -Uri 'http://localhost:5173/api/ai-tools' -Method Post -Headers $headers -Body $body
```

The result includes blob size/type, progress samples, settings, engine state before/after export, and recent export/GPU warnings or errors. `maxRuntimeMs` cancels the export cleanly before the dev-bridge request appears hung. A blob with `size > 0` proves the browser `FrameExporter` path can render and encode. If the UI still fails afterward, inspect `ExportPanel`, preset state, progress state, and download handling.

If logs show `WebGPU device lost during export` and `getStats` reports `renderLoop.isRunning=false`, `renderDispatcher=null`, or `targetCanvasCount=0`, the browser engine is in a stale device state. Use `reloadApp` or hard-reload the tab before retesting. Windows `powerPreference` warnings and NativeHelper WebSocket failures are not automatically export blockers.

### Full-app screenshots and UI probes

For a visual UI failure, select the intended browser session explicitly and call `captureAppScreenshot` on the `devBridge` surface. The default captures the visible app viewport; `fullPage: true` captures the complete scrolling document. Output scaling is reduced automatically when needed to stay within bridge-safe image dimensions. Before capturing, the tool re-presents the preview on three consecutive frames, because WebKit can read a WebGPU canvas back from an older swap-chain buffer; on a slow GPU a capture taken right after a seek can still precede the new frame, so prefer `captureFrame` (GPU readback) to judge preview content. The result is returned as MCP image content and its base64 payload is omitted from durable traces.

Use `clickAppControl` to reproduce a visible button, link, disclosure, or other specific control without switching to a separate browser automation stack. Use `probeSameOriginRequest` to inspect a failing local `/api/` call from the authenticated tab; it returns selected headers and a bounded redacted body instead of exposing cookies or unrestricted URLs. All three tools are development-only and must be called with an explicit target session when multiple tabs are present.

### Testing project folders without a person

Native folder dialogs (Open existing, Reconnect media, granting folder access)
cannot be driven by automation. `scripts/local-project-harness.mjs` runs these
flows end to end in an isolated Google Chrome profile (default under `/tmp`) against
a dev server (default `http://localhost:5174/editor`):

- the project folder, and any `--mount name=/path` (optionally filtered with
  `--mount-include name=<regex>`), is served read-only on `127.0.0.1` and copied
  once into the harness profile's OPFS; later runs reuse the copy;
- `showDirectoryPicker` returns real directory handles from that copy, so the
  editor's File System Access path and UI run unchanged; the original folders are
  never written;
- steps: `open` (Choose-project dialog or File → Open Project...), `restore` (wait
  for the automatic reopen), `pick:<dir>` / `pick:@<mount>` (answer the next folder
  dialog), `click:<button regex>`, `waitText:<regex>`, `wait:<ms>`,
  `eval:<expression>`, `shot:<png file>` (a screenshot at that point of the run);
  confirm dialogs are accepted;
- `--keep-open` leaves the visible window open after the steps, also after a failed
  step, until it is closed, so a person can look at the loaded project. With
  `--debug-port <port>` a second script can attach to that window
  (Playwright `chromium.connectOverCDP('http://127.0.0.1:<port>')`) and keep working in it.

The JSON report has a timed progress trace (load phases, "saved items recovered",
missing-media notices), the final visible state and the editor's warnings/errors
with stacks. To read stores in `eval`, import the module URL the app actually
loaded (Vite adds `?t=` after edits), e.g.
`performance.getEntriesByType('resource').map(e => e.name).filter(u => u.includes('/src/stores/mediaStore/index.ts')).at(-1)`.
Headless Chrome gets only the software WebGPU adapter, so GPU-heavy work such as
simulation preparation is not representative there; folder, repository, load and
relink behavior is.

### Keyframe disclosure timing

Development `POST /api/debug/action` supports `measure-keyframe-disclosure` with an explicit top-level `targetTabId` and `args: { trackId, clipId?, profile? }`. Wait for project loading to finish and keep the editor visible. It optionally selects the clip, toggles the track twice, measures synchronous React commit time and the following two animation frames, and restores selection/disclosure. `paintedMs: null` means the paint deadline expired or the tab became hidden. The result includes selected IDs and diamond counts so empty/unloaded rows cannot be mistaken for a successful dense-row benchmark. Optional CPU sampling covers the initial selection; bridge transport and tool preview capture are excluded from reported times.

### Pinned Windows quality campaigns

Internal campaign tooling in `scripts/windows-quality/` freezes the existing
eight-case Windows beta corpus, source inputs, reference media and environment
receipt before execution. Use the adapter README for provisioning and commands.
A campaign requires an explicit exclusive desktop grant and keeps original reports,
process records and artifact hashes after failure or interruption. A passing small
campaign does not establish full editor coverage or authorize a release.

The static feature inventory and its byte-provenance checks live under
`tests/windows-quality/inventory/`; only immutable inventory JSON descriptions
belong under `tests/playwright/campaigns/`. Historical CRLF-archive references and
exact-Git references remain separate. Validate each against its declared source
bytes, rather than normalizing a changed checkout to make a check pass.

Qualification reports must record which checks actually ran and which native,
deployment and recovery proofs remain missing. Internal producer/receiver adapters
reside in the separate Social service;
synthetic adapter reports never substitute for observed editor failures.

Complete Pages artifact checks additionally live in
`scripts/windows-quality/pages-artifact.mjs` and `qualify-pages-artifact.mjs`.
They bind frontend, compiled Functions, routes and private configuration inputs,
reject changes during staging, and require an independently retained seal hash.
Their package-byte result does not qualify browser behavior, production bindings,
authenticated API behavior or deployment/recovery. See the adapter README for
the explicit-path qualification command and filesystem regression controls.

## Key files

| File | Role |
|---|---|
| `tools/devBridge/vitePlugin.ts` | HTTP bridge in the dev server |
| `src/services/aiTools/devBridge/browser/client.ts`, `src/services/aiTools/bridge.ts` | browser side of the bridge |
| `src/services/aiTools/appScreenshot.ts` | `captureAppScreenshot` |
| `src/services/aiTools/devBridge/browser/debugActions/index.ts` | `/api/debug/action` actions |
| `scripts/run-worker-first-platform-evidence.mjs` | worker-first platform evidence |
| `scripts/local-project-harness.mjs` | project folder harness |
| `scripts/windows-quality/` | Windows quality campaigns |

## Contracts and invariants

- The bridge, `debugExport`, `captureAppScreenshot`, `clickAppControl` and `probeSameOriginRequest` exist only in development and need the bearer token from `.ai-bridge-token`.
- With more than one tab connected, every call names its target session.
- Screenshot payloads are omitted from durable traces; `probeSameOriginRequest` never returns cookies or unrestricted URLs.
- The project harness never writes the original folders.
- Failed evidence collections are written as `*.failed.json`, never `*.package.json`.
- Stores keep their instance across Vite code updates (see [Code updates while a project is open](#code-updates-while-a-project-is-open)).

## Tests

Under `tests/unit/`: `devBridgePresence.test.ts`, `devBridgeTargetRouting.test.ts`, `appScreenshot.test.ts`, `workerFirstPlatformEvidenceCli.test.ts`, `openLocalProject.test.ts`.

## Debugging

- HTTP 401 "Invalid bridge token": the token rotated (dev server restart, a second Vite instance or a vitest run); read `.ai-bridge-token` again. `GET /api/ai-tools/auth-check` tells it apart from a missing tab.
- `Fresh tabs: 0/...` in the worker-first doctor: foreground or reload the target tab.
- `WebGPU device lost during export` with `renderLoop.isRunning=false`: `reloadApp`, then retest.

### Code updates while a project is open

The media and timeline stores keep their instance across Vite code updates (`import.meta.hot.data`, kept at once,
not only on dispose): after an update elsewhere, Vite may load a second copy of a store module without disposing the
first. Without that, a second, empty store takes over the project repository boundary while the editor still shows the
first one, and every edit is refused with `Composition "Comp 1" is not part of the open project` (seen 2026-10-26). A store
that registers at the repository boundary a second time logs `[Repository] The "<domain>" store was created a second
time (a code update?)`; reload the editor when edits are refused after that.
