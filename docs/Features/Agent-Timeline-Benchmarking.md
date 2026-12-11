# Agent Timeline local-media benchmark runner

For developers and agents. User docs: none; the runner exists only on the development bridge.

`runAgentTimelineLocalBenchmark` lets `scripts/agent-timeline/collect-real-media-benchmark.mjs` measure the local Agent Timeline analyzers on real media in a running editor tab. Its results feed the benchmark gate that decides whether an analysis profile, such as OCR's Balanced and Deep, may run. The runner cannot produce a qualifying measurement, because no instrumentation capability is registered (see [Contracts and invariants](#contracts-and-invariants)).

## Architecture

<svg class="docs-diagram" viewBox="0 0 680 120" role="img" aria-label="The collector script calls the bridge tool; the browser runner checks the selected media, runs a local analyzer and returns a pass result; the collector pairs baseline and analysis passes">
<rect x="10" y="38" width="150" height="44" rx="6" class="docs-diagram-box"/>
<text x="85" y="58" text-anchor="middle">Collector script</text>
<text x="85" y="74" text-anchor="middle" class="docs-diagram-muted">Node, local file</text>
<rect x="190" y="38" width="130" height="44" rx="6" class="docs-diagram-box"/>
<text x="255" y="58" text-anchor="middle">/api/ai-tools</text>
<text x="255" y="74" text-anchor="middle" class="docs-diagram-muted">dev bridge</text>
<rect x="350" y="38" width="150" height="44" rx="6" class="docs-diagram-box"/>
<text x="425" y="58" text-anchor="middle">Browser runner</text>
<text x="425" y="74" text-anchor="middle" class="docs-diagram-muted">selected media</text>
<rect x="530" y="38" width="140" height="44" rx="6" class="docs-diagram-box"/>
<text x="600" y="58" text-anchor="middle">Local analyzer</text>
<text x="600" y="74" text-anchor="middle" class="docs-diagram-muted">cuts, faces, audio</text>
<line x1="160" y1="60" x2="186" y2="60" class="docs-diagram-line"/>
<line x1="320" y1="60" x2="346" y2="60" class="docs-diagram-line"/>
<line x1="500" y1="60" x2="526" y2="60" class="docs-diagram-line"/>
</svg>

The collector calls the tool through the usual authenticated `/api/ai-tools` bridge. It can let the bridge pick a fresh tab or target one with `--target-tab-id`; normal bridge tab isolation applies. In the tab, the dev-bridge client recognizes the tool name before the normal tool dispatch and calls the runner directly, so the tool is absent from the AI and chat tool registry.

The runner takes the collector's request (baseline or analysis pass, profile, analyzer, cache state, media fingerprint) and, separately, `{ "cancel": true }`. It never reads the supplied path from browser JavaScript. It needs exactly one selected Media panel item whose browser `File` name and size match the fingerprint; visual and audio passes also need one matching timeline clip. The SHA-256 in the request stays collector evidence and is not recomputed in the browser.

Supported local adapters: scene cuts, ClipAnalyzer focus and motion, ClipAnalyzer faces, and the local audio-level analyzer. None of them calls transcription, scene descriptions, cloud APIs or network model providers.

`npm run agent-timeline:benchmark` runs a separate, deterministic synthetic benchmark (`scripts/agent-timeline/run-benchmark.mjs`). Its reports validate the benchmark contracts only and never qualify for the production gate.

## Key files

| File | Role |
|---|---|
| `scripts/agent-timeline/collect-real-media-benchmark.mjs` | Collector command |
| `scripts/agent-timeline/realMediaBenchmark.mjs` | Pairing, evidence and report |
| `src/services/agentTimeline/benchmark/localBenchmarkRunner/contracts.ts` | Tool name, request and result types |
| `src/services/agentTimeline/benchmark/localBenchmarkRunner/localBenchmarkRunner.ts` | Request validation and pass logic |
| `src/services/agentTimeline/benchmark/localBenchmarkRunner/browserLocalBenchmarkRunner.ts` | Browser binding, adapters, capability hooks |
| `src/services/aiTools/devBridge/browser/client.ts` | Routes the tool past the normal registry |
| `src/services/agentTimeline/benchmark/analysisBenchmarkGate.ts` | The gate the evidence is for |
| `scripts/agent-timeline/run-benchmark.mjs` | Synthetic benchmark |

## Contracts and invariants

- **Two paired passes.** A `baseline` and an `analysis` pass both echo the requested `baselineKind` (`standalone-cut` or `proxy-piggyback`). The collector rejects a result whose pass, baseline kind, platform, device class or renderer and backend evidence differs from its pair.
- **Fail closed without instrumentation.** Peak memory, durable artifact bytes, redundant decoded seconds and renderer, backend and software-fallback evidence come only from a local instrumentation capability that observed that exact pass (`configureAgentTimelineLocalBenchmarkCapabilities`). The runner never substitutes zero; without the capability the pass is reported as unavailable. The repository defines these hooks but registers none, so the browser runner cannot emit a qualifying real-media measurement.
- **Baselines.** The browser adapter can execute a `standalone-cut` baseline, but it counts as a completed measurement only when its cache state is verified and a capability is registered. `proxy-piggyback` has no instrumented adapter.
- **Cold and warm.** A cold pass needs a registered verifier that directly confirms the analyzer, model and artifact reset; an empty UI is not proof. A pass is labelled `warm` only when matching local output is visible and it reports a measured `redundantDecodedSeconds` of 0; missing or non-zero decoder evidence is blocked.
- **Linux/Mesa.** Policies can require observable platform class, Mesa state, renderer backend and software-canvas fallback.
- **Cancellation.** `{ "cancel": true }` asks the active local analyzer to cancel. Audio decoding has no cancellable adapter; the result says so instead of claiming a cancellation.

## Tests

```bash
npx vitest run tests/unit/agentTimelineLocalBenchmarkRunner.test.ts tests/unit/agentTimelineRealMediaBenchmark.test.ts tests/unit/agentTimelineBenchmarkGate.test.ts tests/unit/agentTimelineBenchmarkCore.test.ts
```

- `agentTimelineLocalBenchmarkRunner.test.ts`: the request contract, fail-closed warm and cold passes, a missing media binding and honest cancellation.
- `agentTimelineRealMediaBenchmark.test.ts`: the collector's evidence normalization and report (`scripts/agent-timeline/realMediaBenchmark.mjs`).
- `agentTimelineBenchmarkGate.test.ts`: the gate. `agentTimelineBenchmarkCore.test.ts`: the synthetic benchmark and the reference corpus manifest.

## Debugging

- Collector options: `node scripts/agent-timeline/collect-real-media-benchmark.mjs --help`. `--cancel-after baseline|analysis` stops cleanly after the named pass.
- An `unavailable` pass names its reason, for example *No local pass-observability capability is registered.* or *No registered verifier observed a complete local analyzer/model/artifact reset.*
- *Invalid bridge token*: the dev server rotated `.ai-bridge-token`; the collector reads it from `--token-file`.
- How the OCR profiles use the gate: [Optional local OCR analysis](./OCR-Analysis.md#contracts-and-invariants).
