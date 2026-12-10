# Kernel Client and Auto

For developers and agents. User docs: [AI chat](./AI-Integration.md) and [What the agent can do](./AI-Agent-Tools.md).

## Architecture

The chat's **Auto** prompt path offers three models: **Fast**, **Medium** and **Slow** (the default). All three run the Direct workflow (`Codex Direct`) with the same browser-owned atomic editor-tool catalog and execution boundary; only the app-server model differs (`FlashBoardDirectModelProfile.ts`): Fast is DeepSeek V4.1 Flash (`modelProvider: "deepseek"`, `model: "deepseek-flash"`, effort `low`), Medium is GPT-5.6 Terra (effort `medium`, priority processing), Slow is GPT-5.6 Sol (effort `high`). The only other product workflow is [Story](./Story-Internals.md).

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 760 170" role="img" aria-label="The browser editor talks to the same-origin Cloudflare boundary: the Direct WebSocket relay and the kernel HTTP routes. Both relay to the private kernel, which alone connects to the loopback Codex app-server. Tool calls come back to the editor, which validates and executes them itself">
<rect class="docs-diagram-clip" x="10" y="60" width="150" height="50" rx="6"/><text x="85" y="82" text-anchor="middle" fill="currentColor" font-size="13">Editor (browser)</text><text x="85" y="100" text-anchor="middle" fill="currentColor" font-size="11">tools, policy, undo</text>
<rect class="docs-diagram-highlight" x="210" y="20" width="210" height="36" rx="6"/><text x="315" y="43" text-anchor="middle" fill="currentColor" font-size="13">/api/direct-codex/ws</text>
<rect class="docs-diagram-highlight" x="210" y="114" width="210" height="36" rx="6"/><text x="315" y="137" text-anchor="middle" fill="currentColor" font-size="13">/api/kernel/* (Pages + D1)</text>
<rect class="docs-diagram-lane" x="470" y="60" width="130" height="50" rx="6"/><text x="535" y="82" text-anchor="middle" fill="currentColor" font-size="13">Private kernel</text><text x="535" y="100" text-anchor="middle" fill="currentColor" font-size="11">KERNEL_ORIGIN</text>
<rect class="docs-diagram-muted" x="640" y="60" width="110" height="50" rx="6"/><text x="695" y="82" text-anchor="middle" fill="currentColor" font-size="13">Codex</text><text x="695" y="100" text-anchor="middle" fill="currentColor" font-size="11">app-server</text>
<g stroke="currentColor" stroke-width="1.5" fill="none"><path d="M160 75 L210 38"/><path d="M160 95 L210 132"/><path d="M420 38 L470 75"/><path d="M420 132 L470 95"/><path d="M600 85 L640 85"/></g>
</svg>
<figcaption>Same-origin boundary in front of the private kernel; only the kernel reaches the app-server.</figcaption>
</figure>

### Ownership boundary

The public editor owns the bounded timeline and project snapshot; the flat, digest-pinned atomic tool catalog; tool schemas, local policy, authorization, confirmation, transactions, undo, deterministic execution and bounded result projection; browser and session binding; and the public Cloudflare/D1 relay.

The private kernel owns prompts and provider input; tool categories and progressive discovery; fast-path selection and intent-to-operation compilation; sequencing, retries, result inspection, visual review and refinement; API-versus-Codex backend selection and provider billing callbacks. The binding rule: [ADR-001](../architecture/ADR-001-Fast-V2-Kernel-Owned-Orchestration.md).

### Codex Direct relay

`GET /api/direct-codex/ws` is a WebSocket boundary of its own. Cloudflare requires an allowed Origin and a signed-in session or verified [guest](./Guest-Hosted-AI-Access.md) identity, binds that principal, injects the server-side kernel credential and relays to `/kernel/direct-codex/ws`. The private relay validates the credential, bounds message and connection counts, and is the only component allowed to connect to the loopback Codex app-server. It does not create a Normal Path turn, page lease, verifier round or Logic request.

- **Moderation.** Before each Direct turn the kernel checks the prompt. Requests flagged for sexual, hateful, harassing, illicit, violent or self-harm instruction content are rejected with a message in the chat; the kernel logs category, principal, time and the Cloudflare client IP, never the prompt text. Without moderation the turn is rejected until it can be checked. Inline images are classified too: a turn whose image is flagged `sexual`, `sexual/minors` or `violence/graphic` (or cannot be checked) is rejected, and such a frame in a tool result is replaced by a text notice before it reaches Codex.
- **Model pinning.** `thread/start` and `thread/resume` may name only the default provider or `deepseek` with `deepseek-flash`; `config` overrides are limited to the feature switches the editor sends, so a client cannot redefine a provider's base URL or credential variable. The DeepSeek key lives only in the app-server environment.
- **Guests.** A WebSocket upgrade never mints a guest: the middleware accepts only an existing guest cookie there, so an upgrade without a session gets `401 authentication_required` with a reason and spends none of the address's guest budget. The editor loads `/api/me` before every Direct socket, which issues or renews the cookie. A 101 response is passed through unchanged, because rebuilding it to attach a cookie throws (Cloudflare error 1101).

### Normal Path (Hosted Agent V2)

The kernel-owned Normal Path is reached when a turn requests Logic, and by the bridge's fallback runner when the visible chat is not mounted ([AI Bridge Control](./AI-Bridge-Control.md#http-api)). It can inspect an editor snapshot, plan, call public atomic tools, inspect results or review frames, and refine in later bounded rounds. The internal protocol constant `fast-agent-v2` and some `fastV2*` source and storage names are compatibility identifiers for existing journals and D1 rows, not a second product path.

1. The signed-in or guest browser reads `GET /api/kernel/normal/capabilities`.
2. It captures one revision-bound semantic snapshot and a digest-pinned flat catalog of allowed atomic tools.
3. `POST /api/kernel/normal/turns` creates the D1 billing and session binding and forwards a signed envelope to the private kernel.
4. The kernel selects the configured Standard backend by server policy. A turn may request `requestedAgentMode: 'logic'`; the boundary accepts it only when `HOSTED_AGENT_LOGIC_ENABLED` is `true`, and then advertises `['standard', 'logic']` in the capabilities.
5. The kernel plans the next bounded action: a private fast path may compile directly to public operation-plan steps; otherwise the model browses categories and selects atomic tools.
6. The editor revalidates every operation, executes it transactionally and posts the projected result.
7. The kernel feeds results, retryable errors and captured review grids into the next provider round, until completion or the iteration or spend bound.
8. SSE emits narration, operation requests, billing settlement and the terminal event. Reload resume is accepted only while the persisted request, cursor, page binding and canonical timeline checkpoint still match.

Planning is a request mode (`normal`, `plan` or `read-only`) inside the Normal Path, not a route: `plan` may produce a plan without committing, `read-only` forbids mutation locally.

**Editable motion graphics.** For a focused animated lower-third request, the Normal Path can expose the private `createEditableMotionGraphic` capability. It accepts content, style, placement, entrance, exit and temporal-review intent and compiles one bound editor plan: hook preflight, native hook commit and a six-frame review capture. The editor receives only the allowed operations and creates text, Motion backplates and keyframes through its normal transaction and undo boundary ([Editable Motion Graphics](./Editable-Motion-Graphics.md)). The hook preview is a revision-bound preflight; the temporal grid reviews the committed result.

### Unavailable models

Which OpenAI models the app-server may use depends on the Codex account it is signed in with; the relay allows any OpenAI model.

An answer such as `model_not_found` or `model_not_in_accessible_catalog` becomes one readable sentence (`FlashBoardDirectModelAvailability.ts`): the raw provider JSON stays in the log, a production build counts one `DirectModelUnavailable` diagnostic (profile, model and provider codes, never the prompt), and the turn's reload snapshot is cleared. A provider the app-server lacks (Fast without `deepseek`) is recognised in `FlashBoardChatAgentAvailability.ts` and leads to the same greying and fallback, without the diagnostic.

If no tool has run and the account is signed in, the chat sends the request once to another choice: the last one that worked, else the first available of Slow, Medium and Fast. It greys the failed one for the session in every chat surface and opens the answer with one sentence such as "Slow is not available on this server, so Medium answered."

A guest or a visitor without an account is never moved to another, possibly paid, model: it gets "Slow is not available on this server right now. Sign in to use another model." as a `HostedChatAccessError`, so the chat and the start page show their Sign in action. The start page's Direct prompt always asks Slow and follows the same rule.

### Public HTTP catalog

The Cloudflare boundary has 22 method and path shapes: five for the browser Normal Path, seven private service callbacks, one health relay and nine for the Story preproduction relay.

| Route | Who | What it does |
|---|---|---|
| `GET /api/kernel/health` | public | relays private service readiness |
| `POST /api/kernel/preproduction/seedance` | signed-in user | relays the special preproduction stage with the principal |
| `GET`, `POST …/seedance/source-frames` | signed-in user | relays source-frame requests |
| `POST …/seedance/runs` | signed-in user | starts a preproduction run |
| `GET …/seedance/runs/:runId` | signed-in user | state of a run |
| `GET …/seedance/runs/:runId/events` | signed-in user | events of a run |
| `POST …/runs/:runId/selection`, `/cancel`, `/resume` | signed-in user | selection, cancel or resume |
| `GET /api/kernel/normal/capabilities` | user or guest | advertises availability and the single execution profile |
| `POST /api/kernel/normal/turns` | user or guest | validates, binds user and page in D1, signs the envelope, starts or replays the turn |
| `GET …/normal/turns/:turnId/events` | owning user and page | relays ordered SSE events and renews the page lease |
| `POST …/turns/:turnId/operation-results` | owning user and page | validates, moderates and relays one operation result |
| `POST …/turns/:turnId/cancel` | owning user and page | marks the D1 turn terminal first, then best-effort cancels the private run |

The private service callbacks need the kernel service bearer plus a turn-bound assertion; they are not browser APIs. Under `/api/kernel/normal/service/turns/:turnId/`:

| Route | Purpose |
|---|---|
| `rounds/:round/authorize` | atomically authorize one provider round |
| `rounds/:round/settle` | settle provider usage for an authorized round |
| `rounds/:round/authorize-replay`, `settle-replay` | reconcile a recorded authorization or settlement |
| `complete`, `complete-replay` | complete a turn after settled work, or reconcile a recorded completion |
| `fail` | release reservations and fail the turn safely |

**Boundary checks.** The Cloudflare side moderates on its own: relayed kernel bodies (`moderateKernelRelayBody`), the start prompt of a Normal Path turn (`moderateHostedAgentStart`) and operation results (`moderateHostedAgentOperationResult`); a blocked request gets a blocked code instead of reaching the kernel. Bodies over 40 MiB get `413`; forwarding times out after two hours. An isolated review account is routed to `KERNEL_REVIEW_ORIGIN`, only for `normal/*` paths, and gets `503` everywhere else.

There is no public V1 route: `/api/kernel/compile`, `/api/kernel/runs/:runId/complete`, `/api/kernel/hosted-agent/*`, generic tool-result posting and deferred operation settlements return `404`.

### Development topology

| Component | Default address |
|---|---|
| Editor and bridge | `http://localhost:5173` |
| Private kernel | `http://127.0.0.1:8787` |
| Local Cloudflare/D1 relay | `http://127.0.0.1:8788` |
| Codex app-server (Direct, internal Logic) | `ws://127.0.0.1:4500` |

Production uses the same-origin `/api/kernel/*` boundary and `/api/direct-codex/ws`, which relays through the kernel origin in `KERNEL_ORIGIN` to the loopback-only app-server. In development Vite proxies `/api/direct-codex/ws` to the kernel only when `MASTERSELECTS_DIRECT_CODEX_KERNEL_TOKEN` is set. `npm run dev:full` sets it only when it starts the local Codex app-server (`scripts/dev-full.mjs`); with `MASTERSELECTS_LOGIC_DEV_ENABLED=false` Direct stays off even under `dev:full`. A plain Vite logs `Codex Direct is off` at startup and refuses the socket at once, so the chat answers "Codex Direct is unavailable. Start MasterSelects with npm run dev:full." instead of waiting. As a second guard the browser gives up on a socket that has not opened after 30 seconds (`DIRECT_CODEX_OPEN_TIMEOUT_MS`). The `dev:full` and `dev:lan` WebSocket proxy goes through the same kernel relay, with a local development principal and the socket's address.

## Key files

| Area | Files |
|---|---|
| Client boundary | `src/services/kernelClient/hostedAgent/` (`k2Client.ts`, `fastV2EditorToolCatalog.ts`, `fastV2SemanticTimelineState.ts`, `fastV2ReloadResume.ts`) |
| Direct workflow | `src/services/flashboard/FlashBoardDirectCodexTransport.ts`, `FlashBoardDirectModelProfile.ts`, `FlashBoardDirectModelAvailability.ts`, `FlashBoardDirectCodexAvailability.ts` |
| Model fallback | `src/components/panels/flashboard/flashBoardDirectModelFallback.ts`, `FlashBoardChatAgentAvailability.ts` |
| Cloudflare routes | `functions/api/kernel/[[path]].ts`, `functions/api/direct-codex/ws.ts`, `functions/lib/hostedAgent/` (`route.ts`, `proxy.ts`, `assertion.ts`, `billing.ts`) |
| Usage report | `scripts/direct-codex-usage.mjs` |

## Contracts and invariants

- The browser can select only the relay-pinned Direct model routes; compatibility model-class and Logic fields are not user-facing routes.
- Production Direct needs an allowed Origin and a signed-in or guest identity at the public relay, then a server-injected kernel credential and bounded principal at the private relay. The browser never receives either credential.
- Every mutation is checked again by the editor; a kernel assertion never bypasses local tool policy or transaction ownership.
- D1 cancellation is authoritative before the origin is notified.
- A stale revision, state fingerprint, cursor, catalog digest, page lease or client/session binding fails closed.
- Provider billing authorization and settlement are idempotent per turn and round.
- Capability-specific provider tools are included only when the request carries the matching server-validated execution context; general and read-only turns cannot receive a direct-edit capability by catalog accident.
- Retryable orchestration failures keep the run open while retry budget remains; the root turns terminal only after the bounded attempts.
- Media bytes stay in the editor unless an explicitly bounded reference is part of the request.
- **Public source boundary.** The editor carries bounded user requests, context and deterministic tool contracts. Provider system prompts and task playbooks live in the private kernel; unused browser prompt builders are not shipped. `kernelClientIsolation` rejects retired browser prompt modules, sibling-kernel imports and V1 routes; `publicRepositoryBoundary` rejects tracked private planning paths.
- An unavailable model never silently moves a guest or a visitor without an account to another model.

## Tests

`tests/unit/`: `kernelClientIsolation` and `publicRepositoryBoundary` (the boundary rules), `normalPath*`, `hostedAgentFastV2*`, `hostedAgentK0Assertion`, `pagesMiddlewareRouting`, `guestAiAccess` (no guest minted on a WebSocket upgrade), `directCodexRoute`, `directCodexRequestUndo`, `directCodexUsageReport`, `flashboardDirectCodexTransport`, `flashboardDirectCodexAvailability`, `flashboardDirectModelFallback`, `flashBoardChatBridgeRunner`, `landingChatFailure`, `flashBoardKernelOperationConfirmation`, `kernelProgressiveEditorToolDispatcher`, `kernelOperationBoundaryWp1Parity`, `kernelOperationCancellationWp1`, `kernelContentModeration`, `kernelDeclineReasonCoverage`, `kernelSeedanceProxy`, `reviewerKernelRoute`.

## Debugging

- **Direct does not answer in development:** check that `dev:full` runs and started the Codex app-server; otherwise the startup log says `Codex Direct is off`.
- **Console:** `Logger.enable('DirectCodex,FlashBoardDirectModelAvailability')` logs the Direct socket and model-availability decisions.
- **Kernel runs (development, read-only):** with `Authorization: Bearer <KERNEL_AUTH_TOKEN>` (from `.dev.vars`; never print or commit it) against `http://127.0.0.1:8787`: `GET /kernel/runs`, `GET /kernel/runs/<runId>`, `GET /kernel/runs/<runId>/trace`, `GET /kernel/activity`, `GET /kernel/metrics`, `GET /kernel/health`.
- **Audit files:** `../masterselects-kernel/.dev-data/audits/` keeps one record per run, also after the visible chat was cleared.
- **Editor side:** the chat's audit records are journaled with the project ([AI tray and AI Studio: inside](./FlashBoard-Internals.md#contracts-and-invariants)); the [AI bridge](./AI-Bridge-Control.md) history shows ordered tool calls with arguments, results and timing.
