# AI tray and AI Studio: inside

For developers and agents. User docs: [The AI tray](./FlashBoard.md), [AI Studio](./AI-Studio.md) and [Generation models](./AI-Studio-Models.md). The chat that shares these surfaces is described in [AI chat internals](./AI-Integration-Internals.md#flashboard-chat).

## Architecture

FlashBoard is not a model backend of its own. It is the composer and job runtime that the Media panel's AI tray, the dockable AI Studio, the Story panel and the agent's generation tools share. Every request becomes a generation record in the FlashBoard store; the job service runs it against the hosted routes of MasterSelects Cloud, and the media bridge imports the result into the Media panel.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 200" role="img" aria-label="A request flows from the AI tray, AI Studio or an agent tool into a generation record, then through the job service and the hosted Cloud routes to the provider; the result returns through the media bridge into the AI Gen folders of the Media panel">
<rect class="docs-diagram-clip" x="10" y="20" width="150" height="40" rx="6"/><text x="85" y="45" text-anchor="middle" fill="currentColor" font-size="13">AI tray</text>
<rect class="docs-diagram-clip" x="10" y="80" width="150" height="40" rx="6"/><text x="85" y="105" text-anchor="middle" fill="currentColor" font-size="13">AI Studio</text>
<rect class="docs-diagram-clip" x="10" y="140" width="150" height="40" rx="6"/><text x="85" y="165" text-anchor="middle" fill="currentColor" font-size="13">Agent tools, Story</text>
<rect class="docs-diagram-highlight" x="200" y="80" width="140" height="40" rx="6"/><text x="270" y="105" text-anchor="middle" fill="currentColor" font-size="13">Generation record</text>
<rect class="docs-diagram-clip--alt" x="380" y="80" width="120" height="40" rx="6"/><text x="440" y="105" text-anchor="middle" fill="currentColor" font-size="13">Job service</text>
<rect class="docs-diagram-lane" x="540" y="20" width="210" height="40" rx="6"/><text x="645" y="45" text-anchor="middle" fill="currentColor" font-size="13">Cloud routes → provider</text>
<rect class="docs-diagram-clip--alt" x="540" y="140" width="210" height="40" rx="6"/><text x="645" y="165" text-anchor="middle" fill="currentColor" font-size="13">Media bridge → AI Gen folder</text>
<g stroke="currentColor" stroke-width="1.5" fill="none">
<path d="M160 40 L200 95"/><path d="M160 100 L200 100"/><path d="M160 160 L200 105"/>
<path d="M340 100 L380 100"/><path d="M500 95 L540 45"/><path d="M645 60 L645 140"/><path d="M500 105 L540 160"/>
</g>
</svg>
<figcaption>One record per request; the job service polls the provider through the Cloud routes and hands the finished file to the media bridge.</figcaption>
</figure>

- **Composer state** (model, mode, durations, aspect ratio, image size, references, multi-shot list, ElevenLabs and Suno settings) lives in `flashboardStore` and is saved with the project, including the last model and per-model settings.
- **`FlashBoardRuntimeHost`** is mounted at editor level (`App.tsx`), so polling, recovery, result import and queue callbacks continue while neither the tray nor AI Studio is visible.
- **Job states:** `draft`, `queued`, `processing`, `completed`, `failed`, `canceled`. `FlashBoardJobService` runs an in-memory queue with an overall limit of 100 concurrent jobs.
- **Hosted only.** Every model is a `cloud` catalog entry. Kie.ai, ElevenLabs and Suno keys are Cloudflare secrets; there is no browser-stored provider key and no direct client route. A session counts when it is an account or a guest (`hasHostedAiSession`).
- **Kie.ai Market jobs** are asynchronous: the create call returns a `taskId`, and the server polls `GET /api/v1/jobs/recordInfo` and maps Kie's `waiting`, `queuing`, `generating`, `success` and `fail` to job states. Flux Kontext, Veo and Runway use their own create and status endpoints. The browser poll (`cloudAiService`) treats `Failed to fetch` and single request timeouts as transient and retries them up to four times with backoff before failing the job.
- **Recovery.** Running remote task IDs are saved with the project; running video jobs also get a backup in `localStorage` (`masterselects.flashboard.video-job-recovery.v1`, per project, up to seven days). On load the runtime resumes polling image, video and Suno jobs and imports results that finished while the app was closed.
- **Cancel** is local: Kie.ai has no documented Market cancel endpoint, so a `canceled` record only means MasterSelects stopped tracking it.
- **ElevenLabs** speech is created through `/api/ai/audio` and returns an MP3 file without polling. The route charges from the `x-character-count` response header when present; the client shows a preflight estimate from text length and model.
- **Suno** music and Suno Sounds go through `/api/ai/audio`, which calls Kie.ai and spends hosted credits. At Kie's `FIRST_SUCCESS` every available track appears in the queue card with cover art and a streaming player; polling continues until the whole job completes. `/api/ai/suno/callback` is a stateless acknowledgement Kie requires (it prevents `CALLBACK_EXCEPTION`); it changes no project or billing state.
- **Import.** `FlashBoardMediaBridge` downloads every returned asset, imports it into `AI Gen / Video`, `AI Gen / Images` or `AI Gen / Audio` as a project-local copy (provider URLs are temporary) and stores generation metadata keyed by media file ID, so provenance and **Copy Prompt** survive save and load. Suno tracks are recorded by stable provider output ID; a retry skips tracks already imported, and the record completes only when all returned tracks are mapped. Repeated completion updates are de-duplicated per output.
- **AI Studio** keeps open workspaces (`Chat`, `Gen`), the active workspace, per-workspace drafts and chat state, and the workspace ID of each result in the project. Tiles are rebuilt from persisted generation metadata, not from the transient queue, so a reload keeps results in the workspace that made them. A project without saved workspaces opens on Chat.
- **Prompt Book** pages group results by user prompt and show the Magic wand prompt when one produced the final request; chat pages update tool calls while a run progresses. Its opening, page-turn and glitter animations are transform and opacity only, removed from the DOM afterwards, and skipped under `prefers-reduced-motion` and in the one-column phone layout (`promptBookAnimations.ts`, `PromptBookSparkles.tsx`).
- **Live / Suggest.** The chat bar has a toggle between editing the open composition (**Live**) and suggesting in a variant (**Suggest**, `agentSuggestionStore`, `useAgentSuggestionToggle.ts`). It appears only when the collaboration features `assistants` and `variants` are both on. Production's `COLLAB_FEATURES` in `wrangler.toml` lacks `assistants`, so the toggle is built but not switched on at masterselects.com.
- **Pricing.** `FlashBoardPricing` computes the credits shown on the Generate button and used by approval gates: Kie vendor prices times the hosted multiplier (6), ElevenLabs by text length. UI labels are never parsed back into spend limits; gates use the machine-readable quote.

## Key files

| Area | Files |
|---|---|
| Tray | `src/components/panels/media/MediaAIGenerativeTray.tsx`, `MediaAIGenerativeTrayExpanded.tsx`, `MediaAIGenerationQueue.tsx` |
| Composer | `src/components/panels/flashboard/FlashBoardComposer.tsx` and its planners and controllers |
| AI Studio | `src/components/panels/ai-studio/` (`AIStudioPanel.tsx`, `AIStudioGenerationBar.tsx`, `AIStudioGenerationCanvas.tsx`, `AIStudioMetaballStage.tsx`, `AIStudioReferenceSurface.tsx`) |
| Runtime | `src/components/panels/flashboard/FlashBoardRuntimeHost.tsx`, `useFlashBoardRuntime.ts` |
| Jobs and import | `src/services/flashboard/FlashBoardJobService.ts`, `FlashBoardMediaBridge.ts`, `FlashBoardVideoJobRecovery.ts`, `src/services/cloudAiService.ts` |
| Catalog and price | `src/services/flashboard/FlashBoardModelCatalog.ts`, `FlashBoardPricing.ts`, `src/services/kieAi/` |
| State | `src/stores/flashboardStore/` |
| Server | `functions/api/ai/video.ts`, `functions/api/ai/audio.ts`, `functions/api/ai/suno/callback.ts`, `functions/lib/kieai.ts` |

## Contracts and invariants

- The catalog decides what the composer shows. A control appears only when the selected entry declares it (aspect ratios, durations, image sizes, modes, `supportsGenerateAudio`, `supportsMultiShot`, reference input kinds and limits).
- Validation runs before submission and blocks Generate with a visible reason: required reference type, prompt, multi-shot rules (at most five shots and one per second of duration, shot lengths that add up, a prompt per shot), Suno and ElevenLabs limits, and a hosted session.
- Seedance 2.0 and 2.0 Fast accept only exact IN/OUT frames. Seedance 2.5 accepts either IN/OUT frames or multimodal image, video and audio references, not both. GPT Image 2.5 Edit models need 1–16 reference images; generation-only models reject references; their prompts hold 1–20,000 characters.
- Suno requests follow the provider matrix: simple mode sends only the description; custom instrumental derives the required title from the style and disables vocal controls; custom vocal enables lyrics, style, negative tags, vocal gender and weights. The duration is offered only for custom V5.5 and clamped to whole seconds in 10–360.
- Prompt refinement treats IN and OUT references as supplied anchors and describes the motion between them instead of redescribing the images; Seedance gets its own guidance for motion, camera, continuity and final state.
- Generated media and its prompt metadata belong to the project; runtime handles and provider URLs never enter durable state.
- Chat run audit records are appended to the project journal one after another. A failed append is logged once per distinct error as `FlashBoardChatRunAudit`; later runs still try to save.

## Tests

`tests/unit/` holds the targeted suites, among them `flashboardActiveGenerationRecords`, `flashBoardJobTiming`, `flashBoardVideoJobRecovery`, `flashboardAudioJobService`, `flashboardMediaBridgeAudio`, `flashboardAudioCatalog`, `flashboardSunoOptions`, `flashBoardParameterOptionsPlanner`, `flashBoardReferenceAssignmentPlanner`, `flashBoardReferenceMediaPlanner`, `useFlashBoardMultishotController`, `flashboardPromptRefiner`, `gptImage25`, `hostedKiePricing`, `managedKieBoundary`, `kieAiGenerationRateLimiter`, `FlashBoardPromptBook`, `flashboardAIWorkspaces`, `aiStudioGenerationCanvas`, `aiStudioGenerationRequest`, `aiStudioModelDefaults`, `AIStudioReferenceSurface` and `repositoryEditorFlashBoardRestore`.

## Debugging

- The queue card shows the provider error and any refund (`Refunded N credits`, with the job ID in its tooltip).
- Kie's own log page and record responses are the server-side truth for a job MasterSelects marked canceled or failed.
- A job that never imports after reload: check the recovery entry in `localStorage` and whether the project's `createdAt` matches its bucket.
- `getLogs` through the [AI bridge](./AI-Bridge-Control.md), or `Logger.enable('FlashBoardJob,FlashBoardMedia')` in the console, shows the job and import logs.
