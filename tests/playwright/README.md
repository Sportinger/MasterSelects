# Playwright headed UI suite

This package is the real-browser layer above Vitest and the bridge-driven
verification runners. Feature actions under test must be performed through
Playwright locators, mouse, pointer, keyboard, file chooser, or download APIs.
The Dev Bridge may arrange deterministic state and inspect results, but must not
replace the UI action being verified.

## Local commands

```text
npm run test:e2e:ui
npm run test:e2e:headed
npm run test:e2e:smoke
npm run test:e2e:module -- --grep @module:masks
npm run test:e2e:canary
npm run test:e2e:nightly
npm run test:e2e:built
npm run test:e2e:release
npm run test:e2e:report
```

- `ui` opens Playwright UI mode for authoring and debugging.
- `headed` runs the selected suite in visible installed Chrome.
- `smoke` runs `@smoke` and Foundation journeys.
- `module` accepts a module tag through `--grep`.
- `canary` and `release` derive their module filters from
  `config/moduleGates.ts`; `release` includes only `required` modules.
- `built` creates the deploy artifact and checks it without the Dev Bridge.
  It creates a project through the current chooser using real browser storage
  (native file pickers disabled), then checks Preview transport and Export.
  The Windows beta journey separately covers native folder selection.
- `release` runs the full repository build/type gate, the built smoke, then the
  required headed Dev Bridge journeys.
- `report` opens the latest HTML report without rerunning tests.
- `nightly` runs only the long journeys under `nightly/` (see below).

Google Chrome Stable must be installed. The suite uses a fresh Playwright
BrowserContext and never a personal Chrome profile. Tests run serially with one
worker because media, GPU, audio, bridge, and filesystem state are not yet
qualified for parallel execution.

The default bootstrap uses the visible Choose project dialog to create a unique
project in that context's browser storage. Native file pickers are disabled only
for this portable entry flow; the Windows beta profile keeps its native folder
selection. Any autosave writes stay in the disposable context's test project.

## Fast export journeys

`export/fast/` checks the Fast (WebCodecs) export through the Export panel:
`output.spec.ts` covers containers, codecs, range, 1080p60, A/V sync and the codec lists;
`sources.spec.ts` covers source files (B-frames, HEVC, long GOP, variable frame rate, a
rotated phone MOV, PNG with alpha, MP3/WAV, WebM). Run only them with
`npm run test:e2e:module -- export/fast/` or one case with its catalog tag, e.g.
`--grep @case:export.mp4-h264-aac`.

- **One project per worker** (the frame-code Sammeltest start, `fixtures/frameCodeProject.ts`);
  each case opens its own new composition, so no case sees another case's clips or In/Out points.
- **Sources** come from `fixtures/fastExportSources.ts`: ffmpeg recipes rendered once into the
  [test media cache](#test-media-cache) (keyed by a hash of the recipe). Video frames are the v1 frame-code
  chart of `fixtures/frameCodeMedia.ts` plus a white flash square in the lower right corner on
  each whole second; audio has a 1 kHz click on each whole second. ffmpeg must be on the PATH or
  named by `MASTERSELECTS_E2E_FFMPEG`; without it the journeys fail with that hint.
- **Oracle** (`assertions/fastExportOracle.ts`): the exported file is decoded completely with
  ffmpeg outside the browser, every frame's code is read with `assertions/frameCodeOracle.ts`
  and compared with the expected source frame: the nearest source sample to the output time, a
  tie going to the later sample, as Fast export resolves it. Flash frames and clicks give the
  A/V offset.
- **Platform expectations** are part of the journeys, not skips: Chrome on Linux has no AAC
  or HEVC encoder (MP4 audio becomes Opus and reads "OPUS (fallback)", H.265 is disabled),
  Windows must offer and use HEVC.
- **Sources Fast export cannot read** (WebM/Matroska, AVI, MPEG-TS, Ogg) must stop with a
  visible message that names the container and points to Precise export, never a parser error.
- Exports stay in the OS temp folder and are deleted after the checks; each journey attaches
  a JSON summary.

## Nightly journeys

Long journeys (large exports, hour-long sources) live under `nightly/`. They are
excluded from every other run through `testIgnore`, including the Fassandra
auto-repair acceptance, which resets `grep` but keeps `testIgnore`; a `skip`
would fail that acceptance. Include them with `npm run test:e2e:nightly` or
`MASTERSELECTS_E2E_NIGHTLY=1`. Nightly journeys keep their large generated sources
in the [test media cache](#test-media-cache) and exported files in the OS temp
folder, delete exports after their checks and attach a JSON summary instead: a
test host returns at most 512 MB of evidence per run.

## Test media cache

Every generated test medium (frame-code clips, phone footage including the
10-minute and multi-GB recordings, Fast export sources, nightly sources) goes
through `fixtures/testMediaStore.ts` (`ensureTestMedia(key, generate)`). The key
is a relative path such as `frame-code-media/<name>.mp4`; its file name holds
every generator parameter and version, so a changed recipe gets a new name. A
file is resolved in this order:

1. **Local cache**: `~/.cache/masterselects-test-media/<key>`, shared by every
   worktree and kept on disk (not in a RAM tmpfs). `MASTERSELECTS_TEST_MEDIA_DIR`
   moves it; `MASTERSELECTS_PHONE_FOOTAGE_DIR` still moves the phone footage alone.
   The dev server allows this folder as a file root (`tools/devBridge/auth.ts`),
   so the journeys import from it directly; restart a running dev server once
   after changing `MASTERSELECTS_TEST_MEDIA_DIR`.
2. **Remote** (optional): copied with rsync over ssh (`BatchMode`, short connect
   timeout) into a temporary name, checked against the `<file>.sha256` sidecar
   (size and SHA-256) and only then renamed into place. A corrupt or partial
   remote copy is discarded and regenerated.
3. **Generation** with ffmpeg into the local cache. The file gets its sidecar and
   is uploaded to the remote in the background (file first, sidecar last). An
   upload never fails a test; a failure is logged once per process, and the file
   is offered again on its next use in a later run. A cached file is uploaded only
   while it still matches its sidecar; a mismatch is logged and nothing goes up.

The remote is `MASTERSELECTS_TEST_MEDIA_REMOTE`, else the first line of
`~/.config/masterselects/test-media-remote`, written as `<ssh-host>:<path>`
(or a local directory). `MASTERSELECTS_TEST_MEDIA_REMOTE=off` disables it. The
host and path stay out of the repository; without a remote (CI, Windows hosts,
no VPN) a single probe of a few seconds per process fails and every file is
generated locally, with one log line. Unit tests (vitest) use the remote only
when the environment variable names one. The ssh user needs write access to the
remote folder and rsync on both ends; the probe also checks rsync and sh on this
host and turns the remote off (one log line) when either is missing.

A lock file next to the target (`<file>.lock`, `fixtures/testMediaLock.ts`) keeps
two workers, worktrees or hosts from generating the same file twice; every file
appears by an atomic rename either way. Its heartbeat comes from a small separate
process, so a generator that blocks the event loop (spawnSync) keeps it fresh. A
lock is taken over when its process died, when its PID now belongs to another
process (start time from `/proc`), when its heartbeat stopped for 10 minutes on
this host without a start time to compare, or for 30 s on another host. Takeover
moves the lock to a unique name and checks it moved the stale one (a fresh lock
of another waiter is put back), and each holder releases only its own lock.
Under the lock, the temporaries an interrupted run left next to the file (killed
generator or download: `<file>.<pid>-<hex>.tmp…`, `.part`, rsync's hidden
`.<file>.….part.*`, lock leftovers) are removed first, once their process is gone
or after an hour without writes, never in their first minute; one log line per
cleanup. The phone footage's shared segment folder (`segments/<name>/`, used by
`long-10min` and `multi-gb`) has its own lock; finished segments of an interrupted
run are reused by the next generation, and otherwise removed on the next call
unless a `keepSegments` run marked them kept. Log lines start with `[test-media]`.

- **Seed the remote** by running the generators with the remote configured, for
  example `node scripts/generate-phone-footage.mjs all` or the journeys that use
  the media. Generated files are uploaded; cached files that never reached the
  remote (no `<file>.uploaded` marker for it) are uploaded on their next use.
- **Clear the local cache**: `rm -rf ~/.cache/masterselects-test-media` (or one
  subfolder, e.g. `phone-footage/`). The next run fetches from the remote.
- **Clear a remote file**: delete `<key>` and `<key>.sha256` in the remote folder
  over ssh. A remote file without its sidecar is ignored and regenerated.

## Performance journeys

`performance/inspector-latency.spec.ts` measures inspector drags (frame rate,
input to control and preview paint) next to deterministic store counters
(gesture-preview staging, one revision per gesture). Counters are hard
assertions; timing budgets are `perf-soft` annotations unless
`MASTERSELECTS_INSPECTOR_PERF=budget` or `strict` is set, and a loaded host is
annotated `host-busy`.
Details and numbers: `docs/Features/Inspector-Performance.md` ("Drag latency").

`performance/slot-live-latency.spec.ts` is a diagnostic benchmark (no budgets) for the Slot
Grid in live use. One worker-scoped, show-shaped project (`slotLiveProject.ts`, 3840×2160 at
25 fps): three "noise" compositions of ten solids with `analog-signal-lab` and a mask each (red,
green, blue), a 3D composition with two generated GLB boxes (`fixtures/glbBoxModel.ts`, test media
cache) and a camera, a nested composition (the noise comps in vertical thirds) and a magenta image
control, all in Slot Grid row A. An in-page recorder (`slotLiveRecorder.ts`) classifies the preview
canvas on every animation frame, so each run times a real click (composition tab or slot) to the
first frame of the new composition, flags off, `useLiveSlotTrigger`, and `useLiveSlotTrigger +
useWarmSlotDecks`; misses (content that never appears) are recorded, not failed. A last case
takes one CDP CPU profile per switch and breaks it down by function, file and area
(`slotLiveProfile.ts`). The JSON summary and `.cpuprofile` files land in
`test-results/playwright/slot-live-latency/`; `MASTERSELECTS_SLOT_BENCH_RUNS` (default 5),
`..._TIMEOUT_MS`, `..._LIVE_TIMEOUT_MS` and `..._PROFILE=0` tune it.

## Module and test tags

Every journey carries its canonical `@module:*` tag. Add `@smoke` only to the
short release-confidence path. Gate promotion happens only in
`config/moduleGates.ts`:

- `draft`: explicitly runnable by module only;
- `canary`: reported separately and non-blocking in release automation;
- `required`: blocking, zero-retry release coverage.

Do not mark a module `canary` or `required` before its deterministic test and
failure evidence exist.

## Runtime controls

The default server is Vite on `http://127.0.0.1:4173`. These optional variables
change the local runtime without editing the config:

| Variable | Meaning |
| --- | --- |
| `MASTERSELECTS_E2E_BASE_URL` | Override the page and readiness URL |
| `MASTERSELECTS_E2E_HOST` / `MASTERSELECTS_E2E_PORT` | Change the managed Vite server |
| `MASTERSELECTS_E2E_REUSE_SERVER=1` | Reuse a server already listening at the URL |
| `MASTERSELECTS_E2E_SKIP_WEB_SERVER=1` | Do not start a server |
| `MASTERSELECTS_E2E_BROWSER_CHANNEL` | Override installed browser channel |
| `MASTERSELECTS_E2E_HEADLESS=1` | Diagnostic headless run; release runs stay headed |
| `MASTERSELECTS_E2E_GATE=all|canary|required` | Explicit gate filter override |
| `MASTERSELECTS_E2E_REVIEW=1` | Pause a supported headed journey after its reference project is visibly ready |

Artifacts are written to `test-results/playwright/` and `playwright-report/`.
Failed tests retain trace, screenshot, and video evidence.

The Foundation profile tolerates one narrowly matched browser error: a refused
connection to the optional Native Helper at `ws://127.0.0.1:9876`. The owned
allowance lives in `assertions/consoleAssertions.ts`; every other console error
and every uncaught page error fails the Golden Smoke. Platform tests must start
the helper and do not inherit this exception when they verify that integration.
The managed Vite server does not start the local API: keep the API at
`127.0.0.1:8788` available for account and analytics requests. A missing API
produces console errors and correctly fails the final diagnostics assertion.

The managed E2E dev server keeps the source snapshot it booted with. Filesystem
changes do not trigger HMR or full-page reloads during a journey, while the
targeted Dev Bridge websocket remains active. This prevents unrelated workspace
agents from invalidating an in-progress headed test.

## Error storms and fault journeys

Journeys on the shared fixture (`fixtures/test.ts`) fail when the editor logs the same error
more than 20 times (`assertions/repeatedErrorAssertions.ts`): ids, UUIDs and numbers are
ignored when errors are compared, browser network load errors are not counted. Production 3.4.1
logged one failed waveform save 1004 times and one failed chat audit write 79 times while the
picture and the files stayed right, so no picture or file oracle noticed. Journeys with their own
setup (frame-code Sammeltests, phone journeys) do not inherit the check yet.

Fault journeys break the environment on purpose and check that the editor degrades instead of
looping. `persistence/project-folder-loss.spec.ts` removes the open browser project's folders
from the origin private file system, mutes an audio clip through the Volume inspector and keeps
editing: the processed waveform that can no longer be saved must be reported and retried at most
three times in 40 s (before the fix: 21 attempts, one per edit). Its second case edits after the
loss, expects the save status **Project files missing**, saves through Save As from that status and
reopens the saved project after a reload with the edit kept.

## Deterministic cases: the Vorschau-Wahrheit pattern

`foundation/preview-truth.spec.ts` is the reference for how a case proves what
the user sees. Build new cases the same way:

1. **Media that says what it is.** `fixtures/frameCodeMedia.ts` generates clips
   with ffmpeg at test time (cached in the [test media cache](#test-media-cache),
   no binary media in the repository). Every frame carries its number as 16
   black/white blocks with a check nibble, plus six colour bars and a grey ramp.
   The composition matches the clip's size and rate, so one composition frame is
   one source frame and the clip fills the preview.
2. **Pixels, not flags.** No engine "ready" signal proves that a frame reached
   the screen (they all fire before the paint; on Linux the preview is a 2D
   canvas painted asynchronously after a GPU readback). `fixtures/previewProbe.ts`
   screenshots the preview canvas and decodes the frame code
   (`assertions/frameCodeOracle.ts`). A black or flat image, a blend of two frames
   and a misread are invalid, never a wrong number; an inverted image still reads
   its number and says so.
3. **Wait for the right frame, never for time.** `probe.waitForFrame(n, { allowed })`
   reads until frame `n` shows on two consecutive reads. Frames that may show on
   the way are listed explicitly (`allowed`); any other valid frame fails at once,
   because the preview then showed a wrong picture. No `waitForTimeout`.
4. **Record when things became visible.** Every read is logged; failures print the
   compressed log ("273-9199 ms no preview yet · 9525-10086 ms flat/black ·
   10479 ms frame 0") and the first-frame case attaches it. Budgets are split:
   reload to preview (dev-server boot, generous) and preview to the right frame
   (the editor's own loading, strict).
5. **One case, one test, one shared project.** A worker-scoped fixture prepares
   the project once; each case resets what it depends on and verifies its start
   state through pixels. When the reset cannot reach it (a previous case left the
   preview stuck), it reloads the page and notes `reset-reload` on the case, so
   one defect never turns its neighbours red.
6. **The action under test goes through the UI** (buttons, effect picker,
   export panel); arrangement may use the Dev Bridge (creating the composition,
   importing the clip, selecting a clip on the canvas-drawn timeline).
7. **Effects are measured.** Invert: every colour bar equals 255 minus its value
   before (±4 per channel) and the frame code still reads, inverted.
8. **Exports are decoded outside the browser.** `readVideoFrameCodes` runs ffmpeg
   in Node and `checkFrameSequence` requires exactly frames `from … from+count-1`,
   none missing, doubled or out of order.
9. **Known product defects stay visible.** A case that fails because of a real
   defect is marked `test.fail(true, '<defect>')` with a comment naming it; when
   the fix lands, Playwright reports the case as unexpectedly passing and the
   marker goes.

**Playback across a gap** (`playback/gap-speed-playback.spec.ts`) times a clip entry during
playback. A screenshot per read takes 100-300 ms, too slow for that, so an in-page recorder copies
the preview canvas into a small 2D canvas on every animation frame together with the store's
playhead and the copies are decoded in Node with the same oracle (the recorder must first read the
screenshot's paused frame). Each case builds its own composition of two frame-code clips with linked
audio (`frameCodeClip` options `firstCode` 500 tells the second clip's frames apart, `audioHz` adds a
tone, `keyframeSeconds` sets a long GOP) at changed speeds, plays through the gap with the Play button
and requires the second clip's correct frame within 100 ms of the playhead entering it, nothing black
or wrong after it, and steady advance. A failure prints the frames around the entry and a log of the
video elements' seeks, loads, play and pause calls (inspection only).

**Dropping files from outside** (`foundation/drop-import.spec.ts`) is tested in
stages: stage 1 replays the drop inside the page (a `DataTransfer` with a real
`File`), stage 2 sends the drag through Chrome's own pipeline with a real file
path (`Input.dispatchDragEvent` over DevTools, as a file manager would; works
headless). Both drop the frame-code clip at a known time and prove the clip's
start (within one frame) and its frames in the preview. Stage 3, a real Explorer
drag, belongs to the Windows desktop host (`platform.windows-explorer-drop`).
The shared start of a frame-code Sammeltest lives in `fixtures/frameCodeProject.ts`.

**The mosaic** (`mosaic/`, SC-MOSAIC) applies the pattern to many features at
once: one 1920×1080 composition whose 16-px-aligned tiles each test one feature
(reference chart, keyframed transform, opacity and layer order, feathered mask,
nested compositions, speed and reverse), with a video clock and a keyframe ruler
on top and measured guard bands between the tiles. `mosaicLayout.ts` is the single
map for the build (`mosaicBuild.ts`, Dev Bridge) and the oracles (`mosaicOracle.ts`);
the expected value of every tile is computed from its parameters and the product
rule it cites (file and line in the comments). The worker builds once, reads the
paused preview at eight checkpoints and decodes one Fast export in full; every case
judges one tile in one source. Its clips are frame code v2 (`frameCodeClipV2`):
an identity row with the source number, codes inside an 8 % inset, BT.709 tags.
Edges are measured in luma, the only channel 4:2:0 video keeps at full resolution.

On Linux the Playwright Chrome gets ANGLE on Vulkan (WebGPU), XWayland for a
headed window and `--disable-vulkan-surface` headless (`chromeLaunchArgs` in
`config/runtimeProfile.ts`); every platform gets `--force-color-profile=srgb`, so
pixel reads do not depend on the monitor profile. Diagnostic headless runs on a
shared desktop: `MASTERSELECTS_E2E_HEADLESS=1 MASTERSELECTS_E2E_PORT=<free port>
npx playwright test tests/playwright/foundation/preview-truth.spec.ts`. The
clips need `ffmpeg` and `ffprobe` on the test host.

## When a test finds a defect

Growing the suite will keep finding real defects; that is its purpose (the first
five Vorschau-Wahrheit cases found two). Handle each one the same way:

1. **Classify first.** Is it the test (wrong expectation, locator, timing,
   arrangement) or the product? Re-run, read the observation log and the
   failure screenshot, reduce it to the smallest reproduction. Never weaken an
   oracle, widen a tolerance or add a sleep to make a case pass.
2. **A product defect stays visible.** Keep the case and mark it
   `test.fail(true, '<named defect>')` with a dated comment that says what the
   test saw. The shared project keeps going: the per-case reset falls back to a
   reload (noted as `reset-reload`), and in a build phase a failed UI step is
   recorded red and its result built through the Dev Bridge instead, so one
   defect costs only its own case and the rest keeps measuring.
3. **Fix it at the root, in the product.** Not in the test, not in the project
   content (see "Nodes and effects" in `AGENTS.md`). Use your own task branch,
   or hand a larger defect to a sub-agent in its own worktree, with the failing
   case as the reproduction. Before touching shared engine areas (playback,
   seek, render loop, export), tell the other agents working on MasterSelects
   which files you change, so nobody fixes the same thing twice; then add
   targeted unit tests and update the feature doc as `AGENTS.md` requires.
4. **Close the loop.** When the fix lands, Playwright reports the marked case as
   unexpectedly passing: remove the marker, run the spec three times in a row,
   and update the test catalog (state, spec; record a verification only for a
   revision that is merged).

## Phone journeys (/m)

The phone skin served at `/m` has its own config, `playwright.phone.config.ts`
(`npm run test:e2e:phone`), and its journeys live in `tests/playwright/mobile/`.
It reuses the runtime profile (`MASTERSELECTS_E2E_*` host, port, channel,
headless) and the Linux launch flags of the desktop suite, runs one worker and
Chromium only. Two projects: `pixel-7` (412x915, pixel ratio 2.625, mobile user
agent, touch) and `iphone-viewport` (390x844, touch). The second is viewport and
touch emulation in Chromium, not Safari; genuine Safari behaviour stays a
real-device gate.

- `mobile/phoneFixture.ts`: a worker-scoped phone context (device settings come
  from the project's `use` block, warm GPU as in the desktop fixtures) and one
  shared Sammeltest project built once: 20 generated frame-code clips at 360x640,
  30 fps, back to back on the main video track (two long ones, 18 short ones).
  The project is arranged through the Dev Bridge tools `createComposition` and
  `importLocalFiles`, the same existing path as `fixtures/frameCodeProject.ts`;
  the phone has no import UI before M1. Only arrangement and inspection use the
  bridge; the action under test is always touch on the phone UI. The page opens
  plain `/m` (never `?test`, which forces the desktop layout). Each test resets to
  playhead 0, nothing selected, the base timeline (undo, else re-import) and
  frame 0 in the preview (else a page reload, noted as `reset-reload`).
- `mobile/phoneTouch.ts`: real touch through DevTools
  (`Input.dispatchTouchEvent`): `tap`, one-finger `pan` with intermediate moves
  and `pinch` around a midpoint, paced by animation frames, not timers; plus
  `readPreviewFrame` (frame code of the preview through `PreviewProbe`) and a
  long-task / frame-gap recorder.
- `mobile/m0-touch.spec.ts`: the M0 acceptance, one case per test. The scroll
  case reports its numbers (attachment `scroll-performance.json`) and treats the
  50 ms limit as soft on hosts without a GPU; set `MASTERSELECTS_PHONE_PERF=strict`
  to fail on any long task.

- `mobile/m1Fixture.ts` + `mobile/m1-edit.spec.ts`: the M1 "Schneiden" acceptance
  (PLAN.md section 5, 12 cases plus an image/audio import case), the first suite
  that builds its project through the phone UI instead of the bridge. A
  worker-scoped phone context opens plain `/m` on the home. Case 1 creates the
  project through the home (format chip 9:16, name, Create) and checks the
  1080x1920 composition. Clips come in through the media sheet: `setInputFiles` on
  the hidden file inputs (`phone-media-input-visual` / `-audio`), one call per
  pick, so the call order is the pick order; generated frame-code clips (A 4 s,
  B 3 s, a 1 s clip), a PNG and a WAV tone, all 360x640 / 30 fps, cached next to
  the other frame-code media. Every action under test is real touch
  (`phoneTouch.ts`; the long-press reorder holds a counted number of animation
  frames, not a timer). The bridge only inspects (`getTimelineState`,
  `getMediaItems`) and arranges what is not under test (playhead, the export
  case's edit). **Per-test reset:** a UI-built project has no base revision to undo
  to, so each test opens a new empty 1080x1920 composition of the same phone
  project (`createComposition`), playhead 0, nothing selected, no sheet open;
  `ensureEditor` reopens the project from the home if a case left the page there.
  The export cases (8, 9) click Save/Share in the export sheet, capture the
  download (headless Chromium has no file share) and decode it in Node with
  `readVideoFrameCodes` (size and duration via ffprobe); case 9 stubs
  `navigator.share`/`canShare` in the page to see the `File`, then removes the
  stubs to prove the download fallback. Export cases need `ffmpeg`/`ffprobe` and a
  headless Chromium that can encode (H.264 or the VP9 fallback). Run:

- `mobile/m3-export-decoder-surfaces.spec.ts`: watches for the phone export that
  seeks for seconds per frame. For the export of a 2 s 1080x1920 phone recording
  it replaces `window.VideoDecoder` with the Android decoder model
  (`fixtures/androidDecoderModel.ts`: four output surfaces, as the Pixel 10 Pro's
  H.264 decoder; a sample is decoded only while one is free) and throttles the CPU
  4x (`MASTERSELECTS_E2E_CPU_THROTTLE`). Verdict: at most half of the export spent
  seeking (ExportDiagnostics phase totals through the bridge) and every frame checked
  with the phone footage oracle; the export log is attached
  (`MASTERSELECTS_E2E_EXPORT_DEBUG=1` adds the decoder's debug lines).
- `mobile/m5-assistant.spec.ts`: the assistant sheet opens the chat composer and
  closes again (no live chat run). `mobile/m6-entry.spec.ts`: a phone opening
  `/editor` lands on `/m`, **Full editor** opens and keeps the desktop editor across
  a reload, and the **Mobile** toggle brings the phone editor back. It uses its own
  context (`screen` set to the viewport so the phone check sees a phone screen),
  because it leaves `/m`.

```text
MASTERSELECTS_E2E_HEADLESS=1 MASTERSELECTS_E2E_PORT=5180 \
  npx playwright test -c playwright.phone.config.ts tests/playwright/mobile/m1-edit.spec.ts --project=pixel-7
```

```text
# against a Vite you started yourself (the token file must match the one Vite got)
MASTERSELECTS_E2E_HEADLESS=1 MASTERSELECTS_E2E_PORT=5180 MASTERSELECTS_E2E_SKIP_WEB_SERVER=1 \
  MASTERSELECTS_BRIDGE_TOKEN_FILE=test-results/playwright/.ai-bridge-token-5180 \
  npx playwright test -c playwright.phone.config.ts --project pixel-7
```

Let Playwright start Vite itself by leaving `MASTERSELECTS_E2E_SKIP_WEB_SERVER`
unset. The clips need `ffmpeg` on the test host, like the desktop frame-code cases.

## Real device

The emulated phone suite missed every recent production bug of the phone editor
(slow loads from Android folders, multi-GB recordings in export, jittered phone
timestamps). `playwright.device.config.ts` (`npm run test:e2e:device`) runs the
journeys on a real Android phone (tested on a Pixel 10 Pro, Android 16, Chrome)
over wireless adb, with generated phone recordings (`fixtures/phoneFootage.ts`;
never real media). The config refuses to load without `MASTERSELECTS_DEVICE=1`,
and the journey file ends in `.device.ts`, so no other config picks it up.

- **Connection** (`device/deviceConnection.ts`, `device/deviceAdb.ts`):
  `adb forward tcp:<port> localabstract:chrome_devtools_remote`, then
  `chromium.connectOverCDP` into Chrome's default context (a new context on
  Android Chrome has no network). The run works in **one test tab of its own**,
  marked by its URL fragment (`/m#masterselects-device-test`, plus `window.name`):
  every run reuses that tab (bring to front, boot `/m` again) and opens a new tab
  only when none exists, so runs never pile up editor tabs on one project storage
  (a second harness tab once showed the previous run's project). The fragment
  survives Android Chrome discarding and reloading the tab, which drops
  `window.name` and `sessionStorage`. A further marked editor tab is parked on
  `about:blank#masterselects-device-test`, never closed. The harness never
  navigates, reloads or closes the phone user's (unmarked) tabs and leaves its own tab
  open. It fails fast when the phone is locked (`isKeyguardShowing`), and refuses
  to start while an unmarked MasterSelects tab is open on the phone (the test tab
  restores the last project, and two tabs on one project compete for its storage;
  override with `MASTERSELECTS_DEVICE_ALLOW_EDITOR_TABS=1`). While
  connected it sends `KEYCODE_WAKEUP` every 20 s; no device setting is changed, no
  input goes through `adb shell input`, and only its own port mappings are removed.
- **Media in** (`device/deviceMedia.ts`): the page fetches the generated file and
  sets it on the hidden media input through a `DataTransfer`. Files up to 8 MB
  come from a Chrome route (no network); larger ones from a tiny token-protected
  server on the PC (`device/deviceMediaServer.ts`) over `adb reverse`.
- **Oracles:** preview frame codes from device screenshots of the preview canvas
  (`device/devicePreview.ts`, both code rows of the phone footage). One capture may
  take many seconds over wireless adb, so a device capture waits up to `UI_WAIT_MS`
  (a transport limit; desktop probes keep 5 s), and a target frame already seen
  gets its confirming read even when that capture ran past the deadline. The
  keyboard seek steps through the frames between start and target: the pictures of
  the frames strictly between them may show on the way (`seekPathPictures`; at a step
  whose source time is not clear, the picture of either rounding policy), but no
  neighbouring picture and none of a frame on a cut, so an off-by-one at a cut fails
  even while it only flickers; any other picture fails at once and the target must
  show in the end. D2 waits for the
  background copy into the project (`background-copy` report) and requires it to
  succeed, so the later cases and the reopen use the durable copy; the export is
  shared to a stubbed `navigator.share` in the test tab (nothing lands in the
  phone's Downloads), copied to the PC and decoded with the phone footage oracle;
  D6 also records the export's slow-frame warnings and `window.__MS_EXPORT_DIAGNOSTICS__` (phase
  totals and the FAST decoder counters, numbers only; docs/Features/Export.md, "Decoder surface
  budget");
  load times come from `window.__MS_PHONE_BOOT__`, `window.__MS_PROJECT_LOAD__`,
  `window.__MS_MEDIA_IMPORT__` (sanitized: phase names and milliseconds only) and
  the progress view. Budgets are soft (`expect.soft`), the numbers are attached to
  each case.
- **Page clock versus DevTools transport** (`device/deviceTelemetry.ts`,
  `installActionTimeline`): the page records, with its own clock, every touch and
  click on a test id and when the home, timeline, loading view, sheet and first
  clip tile appear or go. Create and import are reported as page phases (`tap`,
  `loading`, `home`; `tap`, `sheet`, `tile`) plus the rest of the PC wall time as
  "DevTools transport". On the Pixel the wireless adb DevTools link stalled for
  12-15 s while the page was idle (a console line logged at 3.9 s arrived on the
  PC at 16.5 s; 15 % ping loss), which once read as a 15 s Create. Only the page
  clock is judged (`MASTERSELECTS_DEVICE_TOTAL_BUDGET_MS` for Create,
  `MASTERSELECTS_DEVICE_IMPORT_BUDGET_MS` for Done to clip tile).
- **The same stalls inside the page** (`transportMs`, `device/deviceParsing.ts`): the
  page fetches its scripts from the PC over adb reverse, and the preview server asks
  for revalidation on every request, so each new storage worker fetches its script
  over that link. A stall during that fetch landed whole in `storage_open` (Create
  13.9 s, boot `repository-open` 14.7 s and 21.9 s; the storage work itself took
  about 0.1 s, the main thread was idle). Holding back the worker script on the
  desktop reproduces it exactly. The load report therefore splits off
  `workerStartMs` (storage_open until the worker first answered); the harness
  prints it as "storage worker start" and judges `storage_open`, the total and the
  Create page clock without it.
- **Taps** (`tapOn`, `device/deviceFixture.ts`): a tap is aimed only once the target
  and the visual viewport held still for 250 ms (`waitUntilStill`), and its down and
  up go out back to back (`PhoneTouch.tapAtOnce`). The title sheet focuses its field,
  the on-screen keyboard then lifts the sheet; a tap aimed before that missed Done and
  the sheet stayed open (D5, run 16; reproduced on the desktop by shrinking the
  viewport between aiming and tapping). A tap whose up waited for a page round trip
  could also be held for a whole transport stall and become a long press.
- **Journeys** (`device/device-journeys.device.ts`, serial, one catalog case per
  test, real touch for every action under test): D1 create a project in browser
  storage, D2 import a phone recording, D3 split at a frame-exact playhead, D4 trim
  both ends, D5 add a title, D6 export 1080x1920 and check every frame, D7 reload
  and reopen. Projects are always named `Device test <UTC stamp>`; the harness
  refuses to edit or open any other project. Afterwards the phone's "last
  project" is the Device test project; delete old ones from the phone home.
  Pure helpers are covered by `device/deviceParsing.test.ts` (vitest).

```text
adb pair <phone-ip>:<pair-port>        # once, code from Wireless debugging
adb connect <phone-ip>:<port>
MASTERSELECTS_DEVICE=1 npm run test:e2e:device
```

| Variable | Default | Meaning |
|---|---|---|
| `MASTERSELECTS_DEVICE` | unset | `1` enables the run |
| `MASTERSELECTS_DEVICE_SERIAL` | the only device | adb serial (`<ip>:<port>`) |
| `MASTERSELECTS_DEVICE_BASE_URL` | `https://www.masterselects.com` | editor origin; a LAN dev server (`npm run dev:lan`, `docs/Features/LAN-Device-Testing.md`) or `https://localhost:<port>` (port reversed automatically) |
| `MASTERSELECTS_DEVICE_REVERSE_PORTS` | none | more PC ports to reverse (e.g. `8787,8788`) |
| `MASTERSELECTS_DEVICE_FOOTAGE_PROFILE` | `android-h264` | profile from `fixtures/phoneFootageProfiles.ts` |
| `MASTERSELECTS_DEVICE_MEDIA_TRANSPORT` | `auto` | `route`, `reverse` or `auto` (by size) |
| `MASTERSELECTS_DEVICE_OUTPUT_DIR` | `<os.tmpdir()>/masterselects-device` | where exports land (checked for free space first) |
| `MASTERSELECTS_PHONE_FOOTAGE_DIR` | `phone-footage/` in the [test media cache](#test-media-cache) | local footage folder |
| `MASTERSELECTS_DEVICE_EXPORT_LOG` | unset | `1` raises the page's Logger to INFO during the D6 export and attaches the export and decoder log lines (the level is restored afterwards) |
| `MASTERSELECTS_DEVICE_CDP_PORT` / `_MEDIA_PORT` | `9333` / `8099` | PC ports |
| `MASTERSELECTS_DEVICE_*_BUDGET_MS` | 3000 phase, 6000 total, 3000 first frame, 8000 boot, 10000 import | soft budgets (import: Done to clip tile, page clock) |

## Reference-project media pack

The larger reference-project sources live in
`fixtures/playwright-reference-project/media/` and are stored through Git LFS,
not under `public/`. Tests request the lazy `referenceMedia` fixture and address
assets by stable roles:

| Fixture property | Media contract |
| --- | --- |
| `dynamicLandscape` | 1080p H.264/AAC motion and transport source |
| `highFrequency60Fps` | 1080p60 H.264/AAC frame and scaling source |
| `portraitVp9` | 1080x1920 VP9/AAC portrait and nested-comp source |
| `longformLandscape` | 1080p H.264/AAC trim, mask, effect, and export source |
| `musicAudio` | long MP3 stereo source for audio journeys; contains embedded cover art |

`fixtures/playwright-reference-project/manifest.json` records original names,
technical metadata, sample timestamps, byte sizes, and SHA-256 checksums. The
fixture validates size and checksum before a test imports an asset, so an LFS
pointer or altered file fails immediately with a `git lfs pull` hint. Adding the
pack does not activate the later keyframe, mask, audio, or export matrices.

## Versioned reference projects

Stable project templates live under
`fixtures/playwright-reference-project/projects/`. They contain symbolic media
roles, composition settings, timeline ranges, and preconfigured feature state.
Tests materialize a fresh in-memory working copy from the template, so the
versioned source is never mutated by a journey.

`masks-rectangle-v1.json` is the first template. It opens a 1920x1080 composition
with the X-Rays source below the striped 60 fps source and a stored four-point
rectangle mask on the foreground clip. With `MASTERSELECTS_E2E_REVIEW=1`, the
focused mask test pauses only after this project, clip selection, mask panel,
playhead, and overlay are visible.

`nested-super-project-v1/` is a sanitized capture of the user-authored “Super
Project”. It retains three 1920x1080 compositions, the 30 fps outer composition,
both 60 fps nested compositions, both nested-clip split boundaries, linked
nested audio, the real-media montage, the rectangle and ellipse masks, animated
mask paths, animated feather, and solid-opacity keyframes. Playwright creates a
unique temporary project directory and hard-links the checked reference media
into its `Raw/` directory (falling back to copies where hard links are not
available). Because the optional Native Helper is not part of the managed E2E
server, the browser then imports those files through the authenticated local
file broker and hydrates the captured project into the isolated browser context.
The startup project's browser-storage root remains the autosave target. Neither
the checked template nor the temporary evidence copy is opened as a writable
project by the editor.
Run it explicitly while the module remains draft:

```text
npm run test:e2e:module -- --grep "saved Super Project fixture"
MASTERSELECTS_E2E_REVIEW=1 npm run test:e2e:module -- --grep "saved Super Project fixture"
```

## Visual reference policy

Visual Goldens are added only when pixels are part of the contract. Transport
shell and accessibility tests stay structural; render, scrub, nested-comp,
transform, mask, and representative export journeys compare selected frames.

- Synthetic color/shape fixtures use near pixel-exact assertions and explicit
  inside/edge/outside sampling for masks and feathering.
- Real-media frames use a narrowly bounded perceptual/image-diff tolerance to
  account for named GPU and codec variance.
- Playback compares a small timestamp set; scrub compares the exact landed
  frame; important exports decode and compare the corresponding output frames.
- A release run never updates references. Golden updates are deliberate,
  reviewed changes made with Playwright's snapshot-update workflow.
- On mismatch, expected, actual, and diff images are retained with trace,
  screenshot, video, console, runtime, timeline, and playback evidence.
