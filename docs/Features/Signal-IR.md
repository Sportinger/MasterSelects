[Back to Documentation](./README.md)

# Signal IR And Capability Runtime

For developers and agents. User docs: [Bring files in](./Media-Import.md#what-you-can-open).

Signal IR is the contract layer that turns any imported or generated file into typed signals before the timeline, node graph, render or export adapters decide how to use it. Known media keeps the established media pipeline; every other file becomes a `SignalAsset`, so no file is refused. Providers that read or produce signals run behind fail-closed capabilities.

## Architecture

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 720 250" role="img" aria-labelledby="sir-diagram-title">
<title id="sir-diagram-title">A file of a known media type goes straight to the legacy media pipeline; any other file reaches the universal import orchestrator, which sends it to a signal provider or, after content sniffing, to the legacy pipeline; signal providers write artifacts and a SignalAsset, which the Media panel keeps as a signal item and renderer adapters place on the timeline as a model, splat or text clip</title>
<defs><marker id="sir-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="currentColor"/></marker></defs>
<rect class="docs-diagram-clip" x="10" y="90" width="120" height="48" rx="4"/>
<text x="22" y="119">File</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="160" y="82" width="150" height="64" rx="4"/>
<text x="172" y="106">Universal import</text>
<text x="172" y="126">orchestrator</text>
<rect class="docs-diagram-clip" x="350" y="10" width="170" height="48" rx="4"/>
<text x="362" y="39">Legacy media</text>
<rect class="docs-diagram-clip" x="350" y="90" width="170" height="48" rx="4"/>
<text x="362" y="111">Signal provider</text>
<text x="362" y="129">(CSV, JSON, binary)</text>
<rect class="docs-diagram-clip" x="350" y="180" width="170" height="56" rx="4"/>
<text x="362" y="204">Artifact store</text>
<text x="362" y="224">(SHA-256)</text>
<rect class="docs-diagram-clip" x="550" y="90" width="160" height="48" rx="4"/>
<text x="562" y="111">SignalAsset,</text>
<text x="562" y="129">signal item</text>
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="550" y="180" width="160" height="56" rx="4"/>
<text x="562" y="204">Renderer adapter</text>
<text x="562" y="224">→ timeline clip</text>
<path d="M70 90 L70 34 L348 34" stroke="currentColor" fill="none" marker-end="url(#sir-arrow)"/>
<text x="160" y="27">known type</text>
<path d="M130 114 L158 114" stroke="currentColor" fill="none" marker-end="url(#sir-arrow)"/>
<path d="M310 100 L348 40" stroke="currentColor" fill="none" marker-end="url(#sir-arrow)"/>
<path d="M310 114 L348 114" stroke="currentColor" fill="none" marker-end="url(#sir-arrow)"/>
<path d="M435 138 L435 178" stroke="currentColor" fill="none" marker-end="url(#sir-arrow)"/>
<path d="M520 114 L548 114" stroke="currentColor" fill="none" marker-end="url(#sir-arrow)"/>
<path d="M630 138 L630 178" stroke="currentColor" fill="none" marker-end="url(#sir-arrow)"/>
</svg>
<figcaption>Known media takes the media pipeline; everything else becomes a signal and reaches the timeline through a renderer adapter.</figcaption>
</figure>

- **Import.** The Media panel's import first checks extension and MIME type (`detectMediaType`): a known type (video, audio, image, model, Gaussian splat, Lottie, Rive) takes the legacy media route without reading any bytes, so lazy Photos files on iPadOS do not stall. Only unknown files reach the universal import orchestrator: a concrete signal provider for the file's signature wins; otherwise the content sniffer (`classifyMediaType`, for MXF and Lottie JSON) can still pick the legacy route; anything left goes to the binary fallback provider.
- **Signal items.** A signal import becomes a `signal` project item: it can be organized, renamed, labelled, deleted, saved and loaded with the project.
- **Timeline.** Dragging a signal item onto a video track asks the builtin timeline renderer dispatcher for a clip. The model adapter is tried first, then the splat adapter ([Renderer adapters](#renderer-adapters)): an artifact with an OBJ, FBX, glTF or GLB payload becomes a model clip, one with a PLY, SPLAT, KSPLAT, SPZ, SOG, LCC or ZIP payload a Gaussian splat clip; everything else becomes a text clip that summarizes the signal. The clip keeps `signalAssetId`, `signalRefId` and `signalRenderAdapterId` and renders through the normal clip paths, so preview, nested compositions, save, load and export need nothing new.
- **Providers.** The import runs the builtin CSV, JSON/JSONL and binary importers on the main thread. The worker job host and the Wasm importer host are provider boundaries with their own contracts and tests; the import does not call them.

## Key files

| Folder or file | Role |
|---|---|
| `src/signals/` | Types, guards, normalization, legacy mappings, format matrix |
| `src/importers/UniversalImportOrchestrator.ts` | Import planning and routing |
| `src/importers/providers/` | CSV, JSON/JSONL and binary fallback importers |
| `src/stores/mediaStore/slices/fileImport/importPlanning.ts` | Media panel hook-up |
| `src/artifacts/` | Content-addressed artifact store and adapters |
| `src/runtime/capabilities/` | Capabilities and policy |
| `src/extensions/` | Provider manifests and registry |
| `src/runtime/worker/` | Worker job host and client |
| `src/runtime/wasm/` | Wasm importer host |
| `src/runtime/renderers/signalTimelineRendererAdapter.ts` | Timeline renderer dispatcher |
| `src/runtime/renderers/signalTextRendererAdapter.ts` | Text-summary fallback |
| `scripts/wasm/wit/masterselects/runtime.wit` | Wasm Component ABI (`masterselects:runtime@0.1.0`) |

## Contracts and invariants

### Core model

- **`SignalAsset`** is an imported file, generated asset, operator result, timeline output or node graph output.
- **`SignalRef`** is one typed output of an asset or operator. Its `kind` describes media (`texture`, `audio`, `mesh`, `point-cloud`, `table`, `document`, `vector`) or control and data signals (`metadata`, `event`, `time`, `number`, `boolean`, `string`).
- **`SignalArtifact`** is persisted, content-addressed output: hash, size, MIME type, encoding, storage location, producer, source references and creation time.
- **`SignalGraph`** is a graph of operator nodes joined by edges of one signal kind each, owned by an asset, clip, composition, project or node graph, with its output refs.
- **`SignalOperatorDescriptor`** describes importer, analyzer, operator, renderer-adapter and exporter providers without binding them to the main thread.

### Artifacts

- The artifact store hashes content with SHA-256. With a `.msproj` package session open, it writes into the package's `Cache/artifacts` entries (`ProjectPackageArtifactStorageAdapter`); otherwise into the project folder's `Cache/artifacts/…`. It indexes manifests in IndexedDB and keeps bytes in IndexedDB for imports made while no project is open. If saving fails, the import keeps `memory` refs.
- The store returns an `ArtifactManifest`: a `SignalArtifact` plus store bookkeeping (`blobId`, `manifestHash`, `retention`, `hashAlgorithm`). Project state keeps only the `SignalArtifact` fields, so imports pass manifests through `toSignalArtifact()` (`src/artifacts/signalArtifact.ts`). The project repository's field-ownership check rejects the bookkeeping fields with `Unclassified nested DTO field: ProjectSignalState/assets/0/artifacts/0/blobId`.
- The file-based renderer adapters need the artifact bytes in the project cache or IndexedDB. A `memory` or `external` artifact that cannot be resolved still produces a text-summary clip instead of failing the drop or import.

### Legacy mappings

The compatibility mappings in `mappings.ts` keep existing media types bridgeable (CSV and JSON rows come from the importers' `outputKinds`):

| Existing type | Signal kinds |
|---|---|
| Video | `texture`, `audio`, `metadata` |
| Audio | `audio`, `metadata` |
| Image, Solid | `texture`, `metadata` |
| Text | `text`, `texture`, `metadata` |
| Model | `mesh`, `geometry`, `metadata` |
| Gaussian Splat, Avatar | `point-cloud`, `geometry`, `metadata` |
| Lottie, Rive | `vector`, `texture`, `metadata` |
| Composition | `timeline`, `scene`, `metadata` |
| Camera | `scene`, `metadata` |
| Math scene | `scene`, `curve`, `texture`, `metadata` |
| Motion shape | `vector`, `texture`, `metadata` |
| Splat effector | `geometry`, `metadata` |
| Flock | `point-cloud`, `curve`, `scene`, `metadata` |
| Motion null, adjustment | `metadata` |
| CSV | `table`, `metadata`, `binary` |
| JSON, JSONL | `metadata`, `binary` |
| Unknown file | `binary`, `metadata` |

Malformed JSON falls back to binary preservation. An unknown file is always a valid binary `SignalAsset`. Node graph signal types map one to one onto signal kinds (`SIGNAL_KIND_BY_NODE_GRAPH_SIGNAL_TYPE`).

### Format matrix

`src/signals/formatMatrix.ts` records, per format family, the route, the implementation status and where the signal can surface. The routes are `signal-provider`, `binary-fallback` and `legacy-media-bridge`; the statuses are `covered-by-builtin`, `contract-only` and `needs-provider`. Families: 3D models (OBJ, FBX, glTF, GLB), documents (PDF, SVG), CAD (DXF, STEP), data (JSON, CSV), unknown binaries and point clouds. Data and binary are `covered-by-builtin` and have fixtures; all other families are `needs-provider`. No family uses `contract-only` or `legacy-media-bridge` yet.

### Renderer adapters

| Adapter | Signal refs | Clip |
|---|---|---|
| `masterselects.renderer.signal-model` | `mesh`, `geometry`, `scene`, `binary` with OBJ, FBX, glTF or GLB | `model` |
| `masterselects.renderer.signal-gaussian-splat` | `point-cloud`, `geometry`, `scene`, `binary` with PLY, SPLAT, KSPLAT, SPZ, SOG, LCC or ZIP | `gaussian-splat` |
| `masterselects.renderer.signal-text-summary` | Any signal, as fallback | `text` |

### Capabilities

- Capabilities default to denial. A provider runs a job only if its manifest grants every capability the job requests; unknown providers and unknown capabilities fail closed.
- The capabilities are `file.read`, `file.write`, `artifact.read`, `artifact.write`, `project.read`, `project.write`, `network.fetch`, `time.now`, `random`, `gpu.compute`, `timeline.mutate` and `ai.invoke`. The builtin importers ask for `file.read` and `artifact.write`.
- The provider registry finds importer, analyzer, operator, renderer and exporter providers by file signature, signal kind, runtime or capability.
- The Wasm importer host adapts direct and jco-style component exports; the WIT package is the versioned ABI for importer providers.

## Tests

| Test | Covers |
|---|---|
| `signals/signalContracts.test.ts` | Types, guards, mappings |
| `signals/signalFormatMatrix.test.ts` | Format families and routes |
| `signals/signalTimelineRendererAdapter.test.ts`, `signals/signalTextRendererAdapter.test.ts` | Renderer adapters |
| `importers/universalImportOrchestrator.test.ts` | Routing |
| `importers/jsonSignalImport.test.ts`, `importers/binaryFallbackDiagnostics.test.ts` | JSON and binary importers |
| `artifacts/artifactStore.test.ts`, `artifacts/projectDBStorageAdapter.test.ts` | Artifact store |
| `signalArtifactProjection.test.ts` | `toSignalArtifact` |
| `extensions/extensionRegistry.test.ts`, `extensions/runtimeCapabilities.test.ts` | Registry, capabilities |
| `runtime/worker/runtimeWorkerHost.test.ts`, `runtime/worker/runtimeJobClient.test.ts`, `runtime/wasm/wasmImporterHost.test.ts` | Worker and Wasm hosts |

All paths are under `tests/unit/`. Run them by name: `npx vitest run tests/unit/importers/universalImportOrchestrator.test.ts`.

## Debugging

- A file that lands as a text-summary clip instead of a model or splat clip either has no resolvable artifact bytes (`memory` or `external` storage) or a payload extension the adapter does not accept; the clip's `signalRenderAdapterId` names the adapter that was used.
- "No universal importer available for …" means no concrete provider, legacy route or fallback provider was registered for the file.
- A provider job that refuses to start reports `Provider "<id>" lacks capability "<capability>"`, `Unknown provider: <id>` or `Unknown capability: <x>` (`capabilities/policy.ts`); capabilities never default to allowed.
- A text-summary clip with the reason `Artifact <id> is not available as a Blob.` could not read its artifact bytes.
- "Signal artifact persistence to … failed; keeping transient memory artifact refs." means the artifact store could not save; the import continues with `memory` refs.
- An import that fails on save with `Unclassified nested DTO field` stores an `ArtifactManifest` instead of passing it through `toSignalArtifact()`.
