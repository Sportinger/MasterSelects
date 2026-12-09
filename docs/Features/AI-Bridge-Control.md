[Back to Documentation Index](./README.md)

# AI Bridge Control

MasterSelects exposes its live in-app AI tool surface to local external agents through an authenticated development bridge. The bridge is intended for debugging, parity checks, and controlled automation: an external client can inspect the same tool schemas offered to FlashBoard Chat, execute tools through the browser, and inspect resulting history.

## Architecture

```text
Codex or another MCP client
        |
        | stdio MCP
        v
scripts/masterselects-mcp.mjs
        |
        | authenticated HTTP
        v
Vite /api/agent-control
        |
        | targeted Vite HMR request
        v
Selected MasterSelects browser tab
        |
        +-- FlashBoard Chat tool executor
        +-- AI tool dispatcher and policy registry
        +-- browser AI-tool audit and project chat history
```

The browser is the execution authority. The HTTP server does not reproduce editor state or tool behavior, so bridge calls observe the same currently loaded project and state as the selected browser tab.

## Requirements

- Run the MasterSelects Vite development server at `http://localhost:5173`.
- Keep at least one editor tab open. The browser client announces bridge presence at registration and then every three seconds.
- The tab does not have to be visible. A tab that loads or reloads in the background starts its editor services at once and registers with the bridge; a visible tab waits for its first painted frame. Timers of a hidden tab are throttled by the browser, so give calls to it a generous `timeoutMs`. The browser also pauses animation frames there: `captureFrame` and `getFramesAtTimes` then render each frame directly and report `hiddenTab: true`, or fail with a clear error when the render host cannot draw outside its loop.
- Keep `.ai-bridge-token` private. The MCP adapter reads it directly and does not expose it as a tool result.
- Restart Codex after adding or changing the MCP registration so it reloads the server configuration.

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
| `MASTERSELECTS_BRIDGE_TOKEN_FILE` | project `.ai-bridge-token` | Alternate token file |
| `MASTERSELECTS_BRIDGE_TIMEOUT_MS` | `60000` | Default request timeout |

## MCP Tools

The MCP server publishes the current FlashBoard Chat tools with their exact live JSON schemas. It also provides these control tools:

| Tool | Purpose |
|---|---|
| `bridge_list_sessions` | List connected browser tabs and their project/chat metadata |
| `bridge_select_session` | Select the tab used by subsequent direct calls |
| `bridge_list_tools` | Read the live tool registry for either surface |
| `bridge_get_tool_schema` | Inspect one live schema and policy |
| `bridge_call_tool` | Execute a named tool, optionally as a dry run |
| `bridge_send_chat_message` | Submit a prompt through the real visible FlashBoard chat and wait for its terminal result |
| `bridge_new_chat` | Clear the visible chat and start a new one, like the New button |
| `bridge_set_chat_model_class` | Switch the visible chat speed selector between Very Fast, Fast, and Slow without sending a prompt |
| `bridge_get_history` | Merge current project chat calls, browser audit calls, and bridge traces |
| `bridge_get_tool_result` | Read the stored details of one call |
| `bridge_replay_tool_call` | Replay a stored call with optional replacement arguments |

Direct MCP calls to a published editor tool use the `chat` surface by default. That route invokes the FlashBoard Chat tool executor. The `devBridge` surface instead invokes the policy-filtered AI tool dispatcher.

`dryRun: true` resolves the target session, reads the selected tool schema and policy, and does not execute the tool. It does not invoke a model or validate the tool arguments. Direct `devBridge` calls require `confirm: true` when policy marks the tool as mutating, sensitive, or local-file access.

### Full-App Debugging

The development surface includes three UI/API inspection helpers:

| Tool | Purpose |
|---|---|
| `captureAppScreenshot` | Capture the connected app viewport or full scrolling document as a bounded PNG; browser chrome and operating-system UI are excluded |
| `clickAppControl` | Click one visible control by accessible text or a specific CSS selector, then wait for UI work to settle |
| `probeSameOriginRequest` | Make a credentialed same-origin `/api/` request in the selected tab and return bounded, redacted status/error data |

Always select and pass an explicit `sessionId` when several tabs are connected. These helpers are restricted to `devBridge`, console, and internal callers. Screenshot and same-origin data are treated as sensitive bridge access, so direct calls must include the confirmation required by the resolved policy. Durable traces omit embedded image data and redact secret-like response fields.

## HTTP API

All routes are under `/api/agent-control` and require the same bridge token accepted by `/api/ai-tools`.

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/sessions` | Connected browser sessions |
| `GET` | `/tools?surface=chat` | Live tool list |
| `GET` | `/tools/:name?surface=chat` | One tool schema |
| `GET` | `/history?sessionId=...&limit=500` | Merged history |
| `GET` | `/calls/:callId?sessionId=...` | One stored result |
| `POST` | `/call` | Execute or dry-run a tool |
| `POST` | `/chat` | Submit a prompt through the visible chat controller |
| `POST` | `/chat/new` | Clear the visible chat and start a new one |
| `POST` | `/chat/model-class` | Switch the visible chat speed selector |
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

`POST /chat` and `bridge_send_chat_message` use the selected tab's current model class and Auto/Co-direct setting. Tests may provide `requestedModelClass` (`very-fast`, `fast`, or `slow`) explicitly; that also updates the visible selector before the prompt runs. `POST /chat/model-class` and `bridge_set_chat_model_class` switch the same UI selector without sending a prompt. The prompt is inserted into the normal visible chat history and follows the same hosted-agent, cancellation, and timeline-edit path as clicking the Chat button.

### Editor streams

`POST /api/ai-tools` with `runEditorStream { text }` runs `ms-scene-v1` and `ms-nodegraph-v1` blocks in one call: validated first, then executed in order as one undo step (see [Scene Streams](./Scene-Streams.md)). `{ scene }` re-runs a stored scene and `dryRun` only validates. Bridge calls arrive complete, so this is block execution, not token streaming; live record-by-record execution happens in FlashBoard Codex Direct.

## FlashBoard Chat Runs

The in-app FlashBoard chat uses prompt version `v2` and records its own runs in browser IndexedDB. Bridge history exposes current FlashBoard chat messages and executed tool calls, browser AI-tool audit records, and bridge traces.

Long inspection tool responses are bounded by their tool implementations:

- `getClipAnalysis` returns a summary by default; use `includeFrames`, a source-time range, `offset`, and `limit` for details.
- `getClipTranscript` returns a bounded word page with `hasMore` and `nextOffset` continuation metadata.
- `setClipTranscript` sets known word times (seconds of the source media) on a clip's media, without speech-to-text; captions follow them. `importLocalFiles` reports the `clipId` of every clip it places.
- `saveLocalProjectAs` is Save As without a picker: the open project's content becomes a new project at a folder below a granted workspace root and stays open (templates: open the template, save it under the new name). `addEffect` also creates an audio clip's Volume (`audio-volume`) or EQ (`audio-eq`) effect, once per clip, as the Volume tab does; their parameters are keyframeable as `effect.<id>.volume`. Its parameters, and `updateEffect` on these effects, are checked against the audio effect registry first: an unknown name or a wrong type (text for a number) fails with the valid names and changes nothing; numeric text is stored as a number. `debugExport` names its download with `filename`.

## History And Safety

The history response keeps three sources distinct:

- `project`: tool calls stored in the current FlashBoard chat messages;
- `audit`: central browser-side records for in-app and bridge-triggered AI tool execution;
- `bridgeCalls`: durable JSONL traces created by HTTP/MCP bridge requests.

The bridge traces live in `.ai-bridge-tool-history.jsonl` in the repository root. Only its newest 32 MB are read back, so once the file grows past 64 MB it is compacted to its newest 32 MB of whole lines (checked at start and every 200 appends; `tools/devBridge/traceStore.ts`). Other dev servers keep appending to the compacted file.

FlashBoard chat runs are stored separately in browser IndexedDB (`masterselects-ai-chat-runs`). They contain source, session/project, provider/model, prompt version, system prompt, request prompt, response, tool calls/results, execution mode, status, and timing.

Audit and bridge records include source, caller context, session, timing, policy snapshot, arguments, status, result, replay origin, and idempotency key where applicable. Secret-like fields are redacted, and embedded base64 images are omitted from durable traces. MCP returns a discovered image as image content instead of duplicating its data in structured output.

An `idempotencyKey` is scoped to the resolved browser session and returns an existing trace for retries. Replays keep a link to the original call. On the `devBridge` surface, mutating or sensitive calls require explicit `confirm: true` as determined by tool policy.

## Current Scope

- This control plane is attached to the local Vite development bridge; it is not a hosted production API.
- A browser tab must remain connected because the real editor state and dispatcher live in the browser.
- Hosted Cloudflare/D1 chat logs are a separate data source and are not silently merged into local project history.
- A timeout stops waiting on the HTTP side but cannot forcibly cancel browser work that has already started. Use idempotency keys for safe retries.
- The Vite bridge supports multiple connected browser sessions: it prefers a focused visible tab when no session is requested, and direct callers can select an explicit session. Native Helper exposes a separate local bridge and is not routed through these endpoints.
