# Flex EQ Visual QA

For developers and agents. User docs: [Volume, fades and effects](./Audio-Clips.md#effects).

A test page that shows the flexible equalizer with four fixed band setups side by side, so its graph, band fills, handles and spectrum can be checked by eye and in screenshots. Open it at `/?test=flex-eq` on any running editor, for example `http://127.0.0.1:5173/?test=flex-eq` on the dev server.

## Architecture

<svg class="docs-diagram" viewBox="0 0 640 120" role="img" aria-label="The test URL loads the QA page, which renders four fixtures through the real equalizer control">
<rect x="10" y="40" width="140" height="44" rx="6" class="docs-diagram-box"/>
<text x="80" y="66" text-anchor="middle">?test=flex-eq</text>
<rect x="200" y="40" width="180" height="44" rx="6" class="docs-diagram-box"/>
<text x="290" y="60" text-anchor="middle">FlexEqVisualQa</text>
<text x="290" y="76" text-anchor="middle" class="docs-diagram-muted">four fixtures</text>
<rect x="430" y="40" width="200" height="44" rx="6" class="docs-diagram-box"/>
<text x="530" y="60" text-anchor="middle">FlexEqualizerControl</text>
<text x="530" y="76" text-anchor="middle" class="docs-diagram-muted">the real inspector control</text>
<line x1="150" y1="62" x2="196" y2="62" class="docs-diagram-line"/>
<line x1="380" y1="62" x2="426" y2="62" class="docs-diagram-line"/>
</svg>

`App.tsx` reads the `test` URL parameter before the editor starts and, for `flex-eq`, renders the lazily loaded `FlexEqVisualQa` instead of the editor. The page builds its four cases with `createAudioEqVisualFixtureCases()` and passes each to the same `FlexEqualizerControl` the audio inspector uses:

- **10-Band Graphic**: a ten-band graphic EQ.
- **Parametric Sculpt**: free parametric curves.
- **Mastering / Dynamic**: a dense mastering curve with active dynamic and Spectral Dynamics band state.
- **Compact Insert**: the compact layout.

Each card keeps its parameters in local React state. The page does not read or write a project, so every visit starts from the same values.

![Flex EQ visual QA grid](./assets/flex-eq/flex-eq-visual-qa.png)

## Key files

| File | Role |
|---|---|
| `src/App.tsx` | `?test=flex-eq` switch |
| `src/test/FlexEqVisualQa.tsx` | The QA page and its card grid |
| `src/engine/audio/eq/AudioEqVisualFixtures.ts` | The four fixture cases |
| `src/components/panels/properties/FlexEqualizerControl.tsx` | The equalizer control under test |
| `src/components/panels/properties/flexEqualizer/` | Graph, preset browser, knobs and band panels |
| `scripts/capture-feature-doc-screenshots.mjs` | Screenshot runner (`npm run docs:screenshots`) |
| `docs/Features/assets/docs-screenshot-manifest.json` | Shot `flex-eq-visual-qa` |

## Contracts and invariants

- The fixtures are deterministic: the same build renders the same curves, fills and handles on every visit.
- The page owns its fixture parameters; edits on a card change only that card and are lost on reload.
- The cards use the shipped control, so they show the same overlays and tools as the inspector: Sketch, Grab, Match (with Src and Ref capture), Solo and Spectral Dynamics in the graph, band add, delete and enable, phase and character modes, A/B slots, the curve and band clipboard and the spectrum views. The preset browser opens from the **Presets** control, not by default, and can load the browser's own user presets and favorites.
- The route is not limited to the dev server: `?test=flex-eq` works on every build that serves `App.tsx`.

## Tests

There is no automated test for this page. The screenshot shot `flex-eq-visual-qa` is the check: it renders the page at 1280 × 1320, which holds all four cards with their compact controls, and gives the page an 8-second virtual-time budget (`waitMs` in the manifest) before it captures.

Regenerate the picture with the dev server running:

```powershell
npm run docs:screenshots -- --id=flex-eq-visual-qa
```

The runner uses an installed Edge, Chrome or Chromium in headless mode. To choose the browser or the server:

```powershell
$env:DOCS_SCREENSHOT_BROWSER = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
npm run docs:screenshots -- --base-url=http://127.0.0.1:5173 --id=flex-eq-visual-qa
```

## Debugging

- *No supported Chromium browser found*: set `DOCS_SCREENSHOT_BROWSER` to `msedge.exe`, `chrome.exe` or `chromium`.
- A card that differs from the picture after a change in `flexEqualizer/` is the change to look at: the fixtures themselves only change in `AudioEqVisualFixtures.ts`.
- How the analyzer, keyframe paths and rendering of the equalizer work: [Audio internals](./Audio-Internals.md#audio-effects).
