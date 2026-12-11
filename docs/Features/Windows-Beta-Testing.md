# Windows beta testing

For developers and agents. User docs: none; this page describes a test campaign, not a product feature.

The Windows beta campaign runs the first user journey unattended on a real Windows desktop: it creates a project through the native folder picker, accepts Chrome's scoped folder permission, imports two clips, drags and trims them on the timeline, edits a rectangle mask, checks undo and redo, and exports with WebCodecs Fast. Then it verifies the exported file frame by frame and plays it back in Chrome. It is a first journey, not a qualified suite for the whole editor.

## Architecture

<svg class="docs-diagram" viewBox="0 0 680 120" role="img" aria-label="Playwright drives a dedicated Chrome profile; native input picks the folder; readiness checks gate each step; export is checked by FFmpeg and by playback; teardown cleans up">
<rect x="10" y="38" width="120" height="44" rx="6" class="docs-diagram-box"/>
<text x="70" y="58" text-anchor="middle">Playwright</text>
<text x="70" y="74" text-anchor="middle" class="docs-diagram-muted">own Chrome profile</text>
<rect x="150" y="38" width="120" height="44" rx="6" class="docs-diagram-box"/>
<text x="210" y="58" text-anchor="middle">Native input</text>
<text x="210" y="74" text-anchor="middle" class="docs-diagram-muted">folder picker</text>
<rect x="290" y="38" width="120" height="44" rx="6" class="docs-diagram-box"/>
<text x="350" y="58" text-anchor="middle">Edit + export</text>
<text x="350" y="74" text-anchor="middle" class="docs-diagram-muted">readiness gates</text>
<rect x="430" y="38" width="120" height="44" rx="6" class="docs-diagram-box"/>
<text x="490" y="58" text-anchor="middle">Media oracle</text>
<text x="490" y="74" text-anchor="middle" class="docs-diagram-muted">FFmpeg, playback</text>
<rect x="570" y="38" width="100" height="44" rx="6" class="docs-diagram-box"/>
<text x="620" y="66" text-anchor="middle">Teardown</text>
<line x1="130" y1="60" x2="146" y2="60" class="docs-diagram-line"/>
<line x1="270" y1="60" x2="286" y2="60" class="docs-diagram-line"/>
<line x1="410" y1="60" x2="426" y2="60" class="docs-diagram-line"/>
<line x1="550" y1="60" x2="566" y2="60" class="docs-diagram-line"/>
</svg>

`npm run test:e2e:beta` runs `playwright.beta.config.ts`; the normal Playwright configuration excludes these desktop tests. The editing cases prepare an empty composition through the bridge, then import, drag, trim, mask, undo, redo, scrub and export through the browser controls. Creating and selecting the project folder uses Windows mouse and keyboard input. Media import uses a browser file input; only the project folder goes through the native picker.

Each step waits for an observable condition with a bounded deadline and records the last state it saw: engine and project ready, imports complete with valid metadata, clip sources loaded, linked audio waveforms ready and stable preview pixels. Before masking, the preview must match an independently decoded source image.

The fixtures are three-second, 640 × 360, 30 fps clips: real footage normalized into short clips, and generated red and blue clips that carry an exact frame counter in every frame and separate 440 and 880 Hz tones.

## Key files

| File | Role |
|---|---|
| `playwright.beta.config.ts` | Campaign configuration |
| `tests/playwright/beta/edit-mask-export.spec.ts` | The editing and export journey |
| `tests/playwright/beta/readiness.ts` | Readiness waits |
| `tests/playwright/beta/mediaOracle.ts`, `temporalOracle.ts` | Export and frame checks |
| `tests/playwright/beta/exportPlayback.ts` | Playback of the exported file |
| `tests/playwright/beta/selectWindowsFolder.ps1`, `WindowsDesktop.cs` | Native folder picker input |
| `tests/playwright/beta/cleanup.ts` | Teardown and path checks |
| `tests/playwright/beta/windowsFixture.ts` | Profile, project and media fixture |

## Contracts and invariants

- **Export checks.** The browser's suggested file name must be exactly `windows-beta.mp4`. The MP4 must be H.264/AAC with the right dimensions, duration, audio payload and 90 encoded packets. FFmpeg decodes all 90 frames independently, with presentation timestamps 1/30 s apart. For the generated patterns, every active frame must show the exact source counter on both layers, the mask and background colours and the trimmed end; missing, repeated, reordered, black or stale frames fail, with no ±1 frame tolerance.
- **Preview and audio checks.** Preview and export pixels must agree, the audio must not be silent, and both pattern tones must be present. Unrelated AI analysis is not awaited.
- **Playback check.** The exported file plays in a separate foreground Chrome tab: the test waits for `canplaythrough`, clicks Play and requires completion, zero dropped frames and zero rebuffer events.
- **FAST export waits for the exact frame.** It never returns a neighbouring buffered frame before the requested sample is ready, and it fails if the sample stays unavailable.
- **Live texture import waits for the first playing frame**, not only for Chrome's "enough data" signal, before it creates a GPU resource.
- **Cleanup touches only its own resources.** Tests use a dedicated Chrome profile and a short project workspace. Teardown closes only Chrome processes started with that profile and removes its profile, project and generated media folders, also after failures. Cleanup is idempotent; a failed cleanup fails the run. Path checks reject unrelated folders, traversal and reparse points. Original reference media and the ordinary Chrome stay untouched.
- **Evidence stays.** Each campaign writes a dated folder under the ignored `output/windows-beta`; HTML and JSON reports, screenshots, traces, export artifacts and cleanup evidence remain there.
- **One campaign per Windows session** at a time.
- **Closing its own windows is allowed.** The user explicitly authorized this harness to close the Chrome windows it started and delete its test folders after every run. This is an exception to the general rule to leave browser windows open, and it covers only these owned test resources.

## Tests

Run on an unlocked Windows desktop with Chrome, FFmpeg on `PATH` and the reference media pack. The configuration starts its own Vite on `127.0.0.1:4187` with a separate bridge token file (`test-results/playwright/.ai-bridge-token-4187`) and a frozen source (`MASTERSELECTS_E2E_FREEZE_SOURCE=1`); the harness README also asks for `npm run dev:full` to be running.

```powershell
npm run test:e2e:beta
npm run test:e2e:beta -- --grep '@cleanup'
```

- `temporalOracle.spec.ts` injects duplicates, missing or reordered frames, invalid timestamps and black output to prove that the oracle rejects them.
- `readiness.spec.ts` checks the readiness waits. The tags `@beta`, `@oracle`, `@readiness` and `@cleanup` select parts of the run with `--grep`.
- `cleanup.spec.ts` checks that Chrome really ends after an injected failure, that temporary folders go and evidence stays, and that an unrelated folder is refused.

Recorded evidence: campaign `run-28` (2026-09-07) passed eight tests in 1.8 minutes on Windows/RTX hardware. Both the real-footage and the generated export presented 90 frames with zero dropped frames and zero rebuffer events. This covers the declared fixtures, machine and profile, not all codecs, export modes, resolutions, durations or devices.

A second configuration, `playwright.beta.existing.config.ts`, runs the `existing*.spec.ts` files; see the harness README for its prerequisites.

## Debugging

- Every failed wait reports the last state it observed; start there.
- Reports and traces are in the campaign's folder under `output/windows-beta`. An explicit `MS_BETA_OUTPUT` must name a fresh child folder of that root.
- A hard kill of the whole runner, or a machine shutdown, can skip both teardown hooks. There is no external cleanup supervisor, so remove the dedicated profile and project folders by hand in that case.
- Full harness details: [harness README](../../tests/playwright/beta/README.md).
