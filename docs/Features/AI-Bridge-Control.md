# AI Bridge Control

For developers and agents. User docs: [AI chat](./AI-Integration.md).

## Architecture

The development bridge lets local agents use the editor's live AI tool surface. An external client can read the same tool schemas the in-app chat offers, run tools in the browser and inspect the resulting history. It exists only in the local Vite development server; www.masterselects.com has no bridge, its counterpart there is [Agent access](./Agent-Access.md).

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 120" role="img" aria-label="An MCP client talks over stdio to the adapter script, which calls the authenticated HTTP routes of the Vite dev server; Vite forwards each call through a targeted HMR request to the selected browser tab, where the chat tool executor or the AI tool dispatcher runs it and writes the audit">
<rect class="docs-diagram-clip" x="10" y="40" width="130" height="40" rx="6"/><text x="75" y="65" text-anchor="middle" fill="currentColor" font-size="13">MCP client</text>
<rect class="docs-diagram-clip--alt" x="180" y="40" width="170" height="40" rx="6"/><text x="265" y="65" text-anchor="middle" fill="currentColor" font-size="12">masterselects-mcp.mjs</text>
<rect class="docs-diagram-highlight" x="390" y="40" width="160" height="40" rx="6"/><text x="470" y="65" text-anchor="middle" fill="currentColor" font-size="12">Vite /api/agent-control</text>
<rect class="docs-diagram-lane" x="590" y="40" width="160" height="40" rx="6"/><text x="670" y="65" text-anchor="middle" fill="currentColor" font-size="13">Selected tab</text>
<g stroke="currentColor" stroke-width="1.5" fill="none"><path d="M140 60 L180 60"/><path d="M350 60 L390 60"/><path d="M550 60 L590 60"/></g>
<text x="160" y="30" text-anchor="middle" fill="currentColor" font-size="11">stdio</text><text x="370" y="30" text-anchor="middle" fill="currentColor" font-size="11">HTTP + token</text><text x="570" y="30" text-anchor="middle" fill="currentColor" font-size="11">HMR</text>
</svg>
<figcaption>The browser tab executes every call; the server only relays and records.</figcaption>
</figure>

The browser is the execution authority: in the tab, the chat tool executor or the AI tool dispatcher and its policy registry run the call and write the audit. The HTTP server does not reproduce editor state or tool behaviour, so bridge calls see the project and state that tab has loaded.

### Requirements

- Run the MasterSelects Vite development server at `http://localhost:5173`.
- Keep at least one editor tab open. The browser client announces bridge presence at registration and then every three seconds.
- The tab does not have to be visible. A tab that loads or reloads in the background starts its editor services at once and registers with the bridge; a visible tab waits for its first painted frame. Timers of a hidden tab are throttled by the browser, so give calls to it a generous `timeoutMs`. The browser also pauses animation frames there: `captureFrame` and `getFramesAtTimes` then render each frame directly and report `hiddenTab: true`, or fail with a clear error when the render host cannot draw outside its loop.
- Keep `.ai-bridge-token` private. The MCP adapter reads it directly and does not expose it as a tool result.
- Restart the MCP client after adding or changing its registration so it reloads the server configuration.

The checked-in `.mcp.json` registers the adapter for clients that support project-local MCP configuration. A matching personal Codex registration can run:

```text
node scripts/masterselects-mcp.mjs
```

Environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `MASTERSELECTS_BRIDGE_URL` | origin in `.ai-bridge-url`, else `http://localhost:5173` | Vite bridge base URL |
| `MASTERSELECTS_BRIDGE_SURFACE` | `chat` | Default execution surface: `chat` or `devBridge` |
| `MASTERSELECTS_BRIDGE_SESSION_ID` | none | Initial target session |
| `MASTERSELECTS_BRIDGE_URL_FILE` | project `.ai-bridge-url` | Alternate origin file |
| `MASTERSELECTS_BRIDGE_TOKEN_FILE` | project `.ai-bridge-token` | Alternate token file |
| `MASTERSELECTS_BRIDGE_TIMEOUT_MS` | `60000` | Default request timeout |

### MCP tools

The MCP server publishes the tools of its default surface (the chat tools, or the `devBridge` tools with `MASTERSELECTS_BRIDGE_SURFACE=devBridge`) with their exact live JSON schemas. It also provides these control tools:

| Tool | Purpose |
|---|---|
| `bridge_list_sessions` | List connected browser tabs and their project/chat metadata |
| `bridge_select_session` | Select the tab used by subsequent direct calls |
| `bridge_list_tools` | Read the live tool registry for either surface |
| `bridge_get_tool_schema` | Inspect one live schema and policy |
| `bridge_call_tool` | Execute a named tool, optionally as a dry run |
| `bridge_send_chat_message` | Submit a prompt through the visible chat and wait for its terminal result |
| `bridge_new_chat` | Clear the visible chat and start a new one, like the New button |
| `bridge_set_chat_model_class` | Set the chat's hosted model class (`very-fast`, `fast`, `slow`) without sending a prompt |
| `bridge_get_history` | Merge project chat calls, browser audit calls and bridge traces |
| `bridge_get_tool_result` | Read the stored details of one call |
| `bridge_replay_tool_call` | Replay a stored call with optional replacement arguments |

Direct MCP calls to a published editor tool use the `chat` surface by default. That route invokes the chat tool executor. The `devBridge` surface instead invokes the policy-filtered AI tool dispatcher.

`dryRun: true` resolves the target session, reads the selected tool schema and policy, and does not execute the tool. It does not invoke a model or validate the tool arguments, although the adapter's own schema text says "Validate and preview the call". Direct `devBridge` calls require `confirm: true` when the policy marks the tool as not read-only, as requiring confirmation, as sensitive data access or as local-file access.

### Full-app debugging

The development surface includes five UI and API inspection helpers:

| Tool | Purpose |
|---|---|
| `captureAppScreenshot` | Capture the connected app viewport or full scrolling document as a bounded PNG; browser chrome and operating-system UI are excluded |
| `clickAppControl` | Click one visible control by accessible text or a specific CSS selector, then wait for UI work to settle |
| `fillAppControl` | Fill one visible input, textarea or select and dispatch normal input and change events |
| `profileAppInteraction` | Measure frame gaps and long tasks while the tab is idle or a canvas is panned |
| `probeSameOriginRequest` | Make a credentialed same-origin `/api/` request in the selected tab and return bounded, redacted status/error data |

Always select and pass an explicit `sessionId` when several tabs are connected. These helpers are restricted to `devBridge`, console, and internal callers. They count as sensitive bridge access, so direct calls must include the confirmation the resolved policy requires; `captureAppScreenshot` is read-only and needs none. Durable traces omit embedded image data and redact secret-like response fields.

### HTTP API

All routes are under `/api/agent-control` and require the same bridge token accepted by `/api/ai-tools`.

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/sessions` | Connected browser sessions |
| `GET` | `/tools?surface=chat` | Live tool list |
| `GET` | `/tools/:name?surface=chat` | One tool schema |
| `GET` | `/history?sessionId=...&limit=500` | Merged history; also `surface`, `tool`, `includeMessages`; `limit` at most 2000 |
| `GET` | `/calls/:callId?sessionId=...` | One stored result |
| `POST` | `/call` | Execute or dry-run a tool |
| `POST` | `/chat` | Submit a prompt through the visible chat controller |
| `POST` | `/chat/new` | Clear the visible chat and start a new one |
| `POST` | `/chat/model-class` | Set the hosted model class |
| `POST` | `/replay` | Replay a stored call |

Example request body:

```json
{
  "sessionId": "opaque-tab-id",
  "surface": "chat",
  "tool": "getTimelineState",
  "args": {},
  "dryRun": false,
  "idempotencyKey": "debug-read-001"
}
```

Explicit unknown or stale session IDs fail instead of silently targeting another tab.

`POST /chat` and `bridge_send_chat_message` use the selected tab's current chat settings. They also accept `requestedAgentMode: 'logic'`, `preproductionRunId` and `idempotencyKey`, and tests may pass `requestedModelClass` (`very-fast`, `fast` or `slow`). `POST /chat/model-class` and `bridge_set_chat_model_class` open the chat panel and set the same hosted model class without sending a prompt. This class belongs to the kernel's hosted Normal Path; it is not the visible **Fast**, **Medium**, **Slow** model menu of **Auto**, which picks the Direct model ([Kernel Client and Auto](./Kernel-Client.md)). The prompt lands in the normal visible chat history and follows the same agent, cancellation and timeline-edit path as typing it into the chat, so by default it runs Direct with the tab's model choice, where `requestedModelClass` has no effect. When the visible chat controls do not mount within 10 seconds, a fallback runner sends a hosted Normal Path turn instead, with model class `fast` unless one was passed.

### Editor streams

`POST /api/ai-tools` with `runEditorStream { text }` runs `ms-scene-v1` and `ms-nodegraph-v1` blocks in one call: validated first, then executed in order as one undo step; a failed record is reported and later records continue (see [Scene Streams](./Scene-Streams.md)). `{ scene }` re-runs a stored scene and `dryRun` only validates. Bridge calls arrive complete, so this is block execution, not token streaming; live record-by-record execution happens in Codex Direct.

### Bounded tool results

Long inspection results are bounded by the tools themselves, and a few tools exist mainly for bridge automation:

- `getClipAnalysis` returns a summary by default; use `includeFrames`, a source-time range, `offset`, and `limit` for details.
- `getClipTranscript` returns a bounded word page with `hasMore` and `nextOffset` continuation metadata.
- `setClipTranscript` sets known word times (seconds of the source media) on a clip's media, without speech-to-text; captions follow them.
- `importLocalFiles` reports the `clipId` of every clip it places.
- `saveLocalProjectAs` is Save As without a picker: the open project's content becomes a new project at a folder below a granted workspace root and stays open (templates: open the template, save it under the new name).
- `addEffect` also creates an audio clip's Volume (`audio-volume`) or EQ (`audio-eq`) effect, once per clip, as the Volume tab does; their parameters are keyframeable as `effect.<id>.volume`. Its parameters, and `updateEffect` on these effects, are checked against the audio effect registry first: an unknown name or a wrong type fails with the valid names and changes nothing; numeric text is stored as a number.
- `debugExport` names its download with `filename`.

## Key files

| Area | Files |
|---|---|
| MCP adapter | `scripts/masterselects-mcp.mjs`, `.mcp.json` |
| Vite routes and auth | `tools/devBridge/` (`vitePlugin.ts`, `agentControlEndpoints.ts`, `auth.ts`, `targetRouting.ts`) |
| Trace store | `tools/devBridge/traceStore.ts` |
| Browser side | `src/services/aiTools/devBridge/browser/` (`client.ts`, `presence.ts`, `agentControl.ts`) |
| Chat control | `src/services/flashboard/FlashBoardChatBridgeControl.ts`, `FlashBoardChatBridgeRunner.ts`, `FlashBoardChatRunAudit.ts` |

## Contracts and invariants

The history response keeps its sources apart: `bridgeCalls` holds the durable JSONL traces of HTTP and MCP bridge requests; `browser` holds the tab's tool `calls`, its central `auditCalls` for in-app and bridge-triggered execution, the chat `messages` and their totals; plus the `sessionId`.

The bridge traces live in `.ai-bridge-tool-history.jsonl` in the repository root. Only its newest 32 MB are read back, so once the file grows past 64 MB it is compacted to its newest 32 MB of whole lines (checked at start and every 200 appends; `tools/devBridge/traceStore.ts`). Other dev servers keep appending to the compacted file.

In-app chat runs (prompt version `v2`) are stored separately in browser IndexedDB (`masterselects-ai-chat-runs`): at most 100 records for 24 hours, with operational metadata only (app version, project, session, provider and model, prompt version, effort, execution mode, status, timing, tool-call count and error) plus the completed response. Prompts and tool payloads are never persisted there.

Audit and bridge records include source, caller context, session, timing, policy snapshot, arguments, status, result, replay origin, and idempotency key where applicable. Secret-like fields are redacted, and embedded base64 images are omitted from durable traces. MCP returns a discovered image as image content instead of duplicating its data in structured output.

An `idempotencyKey` is scoped to the resolved browser session and returns an existing trace for retries. Replays keep a link to the original call. On the `devBridge` surface, mutating or sensitive calls require explicit `confirm: true` as determined by tool policy.

Scope:

- Hosted Cloudflare/D1 chat logs are a separate data source and are not silently merged into local project history.
- A timeout stops waiting on the HTTP side but cannot forcibly cancel browser work that has already started. Use idempotency keys for safe retries.
- The Vite bridge supports multiple connected browser sessions: it prefers a focused visible tab when no session is requested, and direct callers can select an explicit session. Native Helper exposes a separate local bridge and is not routed through these endpoints.

## Tests

`tests/unit/`: `devBridgePresence`, `devBridgeTargetRouting`, `aiToolBridgeAudit`, `appScreenshot`, `flashBoardChatBridgeRunner`, `flashboardBridgeLogicRouting`.

## Debugging

- **HTTP 401 "Invalid bridge token":** the token rotated (a `dev:full` restart, a second Vite instance or a vitest run); read `.ai-bridge-token` again.
- **No session listed:** the tab has not registered yet; after a reload wait a few seconds. Hidden tabs register too but run slower.
- **Wrong tab answered:** pass an explicit `sessionId`; re-list sessions after every reload or restart.
- **What a call did:** `bridge_get_history` or `GET /history`, then `bridge_get_tool_result` for one call; replay it with changed arguments through `bridge_replay_tool_call`.
