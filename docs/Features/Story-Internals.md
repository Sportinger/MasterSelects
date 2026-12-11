# Story workflow: inside

For developers and agents. User docs: [Story workflow](./Seedance-Preproduction.md). The kernel side of the boundary: [Kernel Client](./Kernel-Client.md).

## Architecture

Story is a preproduction run split across two owners. The private kernel plans: directions, treatment, scene map, review decisions and prompts. The editor executes: it gathers sources, runs Commons research, calls image generation, keeps review state and saves the run with the project.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 170" role="img" aria-label="The Story panel and the Media chat share one editor controller. The controller sends the source bundle to the kernel run routes and gets back a plan; it runs Commons research through the editor's API and image generation through the FlashBoard runtime, and saves the run in the project">
<rect class="docs-diagram-clip" x="10" y="20" width="160" height="40" rx="6"/><text x="90" y="45" text-anchor="middle" fill="currentColor" font-size="13">Media / Studio chat</text>
<rect class="docs-diagram-clip" x="10" y="100" width="160" height="40" rx="6"/><text x="90" y="125" text-anchor="middle" fill="currentColor" font-size="13">Story panel</text>
<rect class="docs-diagram-highlight" x="220" y="60" width="170" height="40" rx="6"/><text x="305" y="85" text-anchor="middle" fill="currentColor" font-size="13">Editor controller</text>
<rect class="docs-diagram-lane" x="440" y="10" width="310" height="34" rx="6"/><text x="595" y="32" text-anchor="middle" fill="currentColor" font-size="13">Kernel run routes (plan, selection)</text>
<rect class="docs-diagram-clip--alt" x="440" y="54" width="310" height="34" rx="6"/><text x="595" y="76" text-anchor="middle" fill="currentColor" font-size="13">Commons search and import API</text>
<rect class="docs-diagram-clip--alt" x="440" y="98" width="310" height="34" rx="6"/><text x="595" y="120" text-anchor="middle" fill="currentColor" font-size="13">Image generation (FlashBoard)</text>
<rect class="docs-diagram-muted" x="440" y="136" width="310" height="30" rx="6"/><text x="595" y="156" text-anchor="middle" fill="currentColor" font-size="13">Project: seedance runs</text>
<g stroke="currentColor" stroke-width="1.5" fill="none">
<path d="M170 40 L220 75"/><path d="M170 120 L220 85"/>
<path d="M390 75 L440 27"/><path d="M390 80 L440 71"/><path d="M390 85 L440 115"/><path d="M390 90 L440 150"/>
</g>
</svg>
<figcaption>One editor controller owns the run; the kernel plans, the editor executes and saves.</figcaption>
</figure>

- **Start.** The chat's prompt path `milestones` (shown as **Story**) calls the controller with the chat prompt, the referenced video sources (or all project videos when none are referenced) and the four Story preferences (`directionCount`, `aiGeneration`, `commons`, `scenePlanning`, each `auto` by default). The editor builds a source bundle with transcript and visual-frame preflights and project documents.
- **One controller.** `SeedanceEditorWorkflowContext` holds one editor-level controller shared by the Media chat, AI Studio and the dockable Story panel, so docking, moving or reopening the panel keeps the run. It does not resume in the Chat screen, which runs the workflow inside its own page.
- **Kernel boundary.** The editor talks to `/api/kernel/preproduction/seedance/runs` (create, read, `selection`, `cancel`, `resume`). Whether a run needs human source review, and whether a short request takes the direct-edit route, is decided in the kernel; the editor exposes only the bounded source selection and executes the returned atomic edit operations. In a direct edit, unselected project media is muted and excluded from timeline and source lookup.
- **Scene production map.** The editor displays and executes structured requirements that come with the story; it never builds provider-facing research plans from prose. Expanding or reading the map makes no provider call.
- **Commons research** runs requirement by requirement. Each records the original query, every simplified variant tried, success, empty or failed status, the retained count and bounded error text. The client strips generic media wording, tries focused fallbacks, filters unrelated results, de-duplicates by Commons page ID and paces requests; HTTP 429, 502, 503 and 504 count as transient, and a 429 is retried once after the server's delay.
- **Import.** Search results are selected by default and reversible. Import never accepts a URL from the browser: the API signs a short-lived import token holding the trusted Commons original URL, title and MIME type; an expired token is refreshed by page ID. The API returns only licensed `image/*` media, up to 40 MB, with attribution metadata. Import tokens and image payloads are redacted or omitted from durable bridge traces.
- **Persistence.** Runs and documents live in `seedancePreproductionStore` and are saved in the project repository (`seedance-run`, `seedance-state`). The internal `seedance*` names are compatibility identifiers; Seedance 2.5 is named only where it is the actual video generator.
- **Dev proxy.** The Vite dev server proxies `/api/media/*` to the local Pages API. The search, refresh and download routes handle redirects manually, because Cloudflare Workers do not implement `redirect: "error"`.

## Key files

| Area | Files |
|---|---|
| Panel and steps | `src/components/story/StoryPanel.tsx`, `src/marketing/SeedancePreproductionWizard.tsx`, `SeedanceAssetChecklist.tsx`, `SeedanceConceptWorkshop.tsx`, `SeedanceOrchestrationActivity.tsx` |
| Controller | `src/components/story/SeedanceEditorWorkflowContext.tsx`, `src/marketing/useSeedancePreproductionController.ts` |
| Services | `src/services/seedancePreproduction/` (`orchestrationClient.ts`, `commonsClient.ts`, `commonsSearchPlanning.ts`, `sourceBundle.ts`, `imageGeneration.ts`, `referenceSelection.ts`) |
| State | `src/stores/seedancePreproductionStore.ts` |
| Server | `functions/api/media/commons/` (`search.ts`, `refresh.ts`, `download.ts`) |

## Contracts and invariants

- A direction carries a duration only when the user asked for one; otherwise the plan derives it from the sources and pacing.
- Retrying Commons research repeats the saved requirements of the run. It cannot add a requirement the story plan does not contain.
- Older runs without an explicit review decision use a conservative check based on external references and Commons routes.
- Empty and failed searches stay visible as such; a visual beat without a research requirement is labelled `No Commons search planned`. The map header counts scenes, visual beats, retained images, beats without a direct search and search gaps.
- Master looks are four alternative visual worlds, not four shots. Generation-pack segments are at most 30 seconds and carry ordered image references.
- Stopping a run never removes project media.

## Tests

`tests/unit/`: `storyPanelSeedance`, `seedancePreproductionWizard`, `seedanceConceptWorkshop`, `seedancePreproductionContracts`, `seedanceOrchestrationContracts`, `seedancePreproductionCancellation`, `seedancePreproductionStop`, `seedanceCommonsResearch`, `commonsSearchRoute`, `commonsMediaSecurity`, `seedanceSourceBundle`, `seedanceSelectedSourceBundle`, `seedanceSourceTranscriptPreflight`, `seedanceSourceVisualFramePreflight`, `seedanceDocumentImport`, `seedanceReferenceSelection`, `kernelSeedanceProxy`.

## Debugging

- The **Commons research report** in the panel lists each requirement with its queries and status; a saved run without diagnostics says so.
- A stopped run shows its error under **Technical details** in the panel.
- Kernel-side runs and traces: [Kernel Client](./Kernel-Client.md) and the kernel debugging section of `AGENTS.md`.
