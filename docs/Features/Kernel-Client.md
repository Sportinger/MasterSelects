# Kernel Client and Auto

## Purpose

FlashBoard exposes the general-purpose prompt path as **Auto**. Its Model menu
contains `Fast`, `Medium` and `Slow`, with `Slow` selected by default. All three
run the Direct workflow (`Codex Direct`) described below and use the same
browser-owned atomic editor-tool catalog and execution boundary; only the
app-server model differs (`FlashBoardDirectModelProfile.ts`): `Fast` is DeepSeek
V4.1 Flash (`modelProvider: "deepseek"`, `model: "deepseek-flash"`, effort `low`),
`Medium` is GPT-5.6 Terra (effort `medium`, priority processing) and `Slow` is
GPT-5.6 Sol (effort `high`).

The kernel-owned Normal Path (Hosted Agent V2) remains available to other
callers such as the bridge. It can inspect an editor snapshot, plan work, call
public atomic tools, inspect results or review frames, and refine work in later
bounded rounds. The private kernel owns its provider prompts, orchestration,
sequencing, and Standard backend selection.

`Codex Direct` opens an authenticated same-origin WebSocket relay to
the isolated Codex app-server. It does not create a Normal Path turn, page
lease, verifier round, or Logic-mode request. Raw provider names, internal
Logic capability, and the compatibility Very Fast/Fast/Slow model classes are
not exposed as editor controls. The only separate product workflow is Story.

The internal protocol constant `fast-agent-v2` and some `fastV2*` source and
storage names remain compatibility identifiers for existing journals and D1
rows. They do not describe a second product path.

## Ownership boundary

The public editor owns:

- the bounded timeline and project snapshot;
- the flat, digest-pinned atomic tool catalog;
- tool schemas, local policy, authorization, confirmation, transactions,
  undo, deterministic execution, and bounded result projection;
- browser/session binding and the public Cloudflare/D1 relay.

The private kernel owns:

- prompts and provider input;
- tool categories and progressive discovery;
- fast-path selection and intent-to-operation compilation;
- sequencing, retries, result inspection, visual review, and refinement;
- API-versus-Codex backend selection and provider billing callbacks.

See [ADR-001](../architecture/ADR-001-Fast-V2-Kernel-Owned-Orchestration.md)
for the binding architectural rule.

## Public HTTP catalog

The Cloudflare boundary exposes **22 method/path shapes**. Five are the
browser Normal Path, seven are private service callbacks, one is the health
relay, and nine are the Seedance preproduction relay.

### Browser and generic routes

| Route | Authentication | Behavior |
|---|---|---|
| `GET /api/kernel/health` | Public | Relays private service readiness. |
| `POST /api/kernel/preproduction/seedance` | Signed-in user | Relays the special Seedance preproduction stage with the authenticated principal. |
| `GET`, `POST /api/kernel/preproduction/seedance/source-frames` | Signed-in user | Relays source-frame requests of the preproduction. |
| `POST /api/kernel/preproduction/seedance/runs` | Signed-in user | Relays the start of a preproduction run. |
| `GET /api/kernel/preproduction/seedance/runs/:runId` | Signed-in user | Relays the state of a run. |
| `GET /api/kernel/preproduction/seedance/runs/:runId/events` | Signed-in user | Relays the events of a run. |
| `POST /api/kernel/preproduction/seedance/runs/:runId/selection`, `/cancel`, `/resume` | Signed-in user | Relays a selection, or cancels or resumes a run. |
| `GET /api/kernel/normal/capabilities` | Signed-in user or [guest](./Guest-Hosted-AI-Access.md) | Advertises Standard/Logic availability and the single Normal Path execution profile. |
| `POST /api/kernel/normal/turns` | Signed-in user or guest | Validates the bounded request, binds it to the user and page in D1, signs the private envelope, and starts or replays the turn. |
| `GET /api/kernel/normal/turns/:turnId/events` | Owning user and page binding | Relays ordered SSE events and renews the open-page lease. |
| `POST /api/kernel/normal/turns/:turnId/operation-results` | Owning user and page binding | Validates and relays one deterministic atomic-operation result. |
| `POST /api/kernel/normal/turns/:turnId/cancel` | Owning user and page binding | Marks the D1 turn terminal first, then best-effort cancels the private run. |

### Private service callbacks

These same-origin Cloudflare routes require the kernel service bearer plus a
turn-bound assertion. They are not browser APIs.

| Route | Purpose |
|---|---|
| `POST /api/kernel/normal/service/turns/:turnId/rounds/:round/authorize` | Atomically authorize one provider round. |
| `POST /api/kernel/normal/service/turns/:turnId/rounds/:round/settle` | Settle provider usage for one authorized round. |
| `POST /api/kernel/normal/service/turns/:turnId/rounds/:round/authorize-replay` | Reconcile a previously recorded authorization. |
| `POST /api/kernel/normal/service/turns/:turnId/rounds/:round/settle-replay` | Reconcile a previously recorded settlement. |
| `POST /api/kernel/normal/service/turns/:turnId/complete` | Complete a turn after settled work. |
| `POST /api/kernel/normal/service/turns/:turnId/complete-replay` | Reconcile an already recorded completion. |
| `POST /api/kernel/normal/service/turns/:turnId/fail` | Release reservations and fail the turn safely. |

There is no public V1 compatibility route. `/api/kernel/compile`,
`/api/kernel/runs/:runId/complete`, `/api/kernel/hosted-agent/*`, generic tool
result posting, and deferred operation settlements are removed and return
`404`.

### Codex Direct relay

`GET /api/direct-codex/ws` is a separate WebSocket boundary rather than one of
the 22 method/path shapes. Cloudflare requires an allowed Origin
and a signed-in session or verified guest identity, binds that principal, injects the
server-side kernel credential, and relays to `/kernel/direct-codex/ws`. The
private relay validates that credential, bounds message and connection counts,
and is the only component allowed to connect to the loopback Codex app-server.
Before each Codex Direct turn, the kernel checks the user's prompt with content
moderation. Requests flagged for sexual, hateful, harassing, illicit, violent,
or self-harm instruction content are rejected with a message in the chat. The
kernel logs the rejection category, authenticated principal, time, and the
Cloudflare client IP for abuse investigation, without logging the prompt text.
If moderation is unavailable, the turn is rejected until it can be checked.
Inline images in client messages are classified as well: a turn whose attached
image is flagged `sexual`, `sexual/minors`, or `violence/graphic` (or cannot be
checked) is rejected, and such a frame in a tool result is replaced by a text
notice before the result reaches Codex.
The relay also pins the model route: `thread/start` and `thread/resume` may
name only the default provider or `deepseek` with `deepseek-flash`, and their
`config` overrides are limited to the feature switches the editor sends, so a
client cannot redefine a provider's base URL or credential variable. The
DeepSeek key lives only in the app-server environment.
The `dev:full` and `dev:lan` WebSocket proxy also goes through this kernel
relay, using a local development principal and the connecting socket address.

## Auto lifecycle (internal Normal Path)

1. The signed-in or guest browser reads `GET /api/kernel/normal/capabilities`.
2. It captures one revision-bound semantic snapshot and a digest-pinned flat
   catalog of allowed atomic tools.
3. `POST /api/kernel/normal/turns` creates the D1 billing/session binding and
   forwards a signed envelope to the private kernel.
4. The Intelligence Module selects the configured Standard backend according
   to server policy. Internal Logic compatibility remains kernel-owned but is
   not requested by the editor UI.
5. The kernel plans the next bounded action. A private fast path may compile
   directly to explicit public operation-plan steps; otherwise the model can
   browse categories and select atomic tools.
6. The editor revalidates every operation, executes it transactionally, and
   posts the projected result.
7. The kernel adds results, retryable errors, and captured review grids back to
   the next provider round. It may inspect, correct, or refine the edit until
   completion or the iteration/spend bound.
8. SSE emits narration, operation requests, billing settlement, and the final
   terminal event. Reload resume is accepted only when the persisted request,
   cursor, page binding, and canonical timeline checkpoint still match.

### Editable motion-graphic fast path

For a focused animated lower-third request, Fast can expose the private
`createEditableMotionGraphic` capability. It accepts semantic content, style,
placement, entrance, exit, and temporal-review intent, then compiles one bound
editor plan: hook preflight, native hook commit, and six-frame review capture.
The public editor receives only the allowed operations and creates text,
Motion backplates, and keyframes through its normal transaction and undo
boundary. See [Editable Motion Graphics](./Editable-Motion-Graphics.md).

The current hook preview operation is a revision-bound preflight. A truthful
shadow-rendered, digest-bound pre-commit preview remains future work; the
current temporal grid reviews the atomic committed result.

Planning is a request mode (`normal`, `plan`, or `read-only`) inside Normal
Path, not a separate route. `plan` may produce an explicit plan without
committing a mutation; `read-only` forbids mutation locally.

## Failure and security rules

- The browser can select only the relay-pinned Direct model routes. The
  editor UI exposes only `Fast`, `Medium` and `Slow`; compatibility model-class
  and Logic fields are not presented as user-facing routes.
- Production Direct requires an allowed Origin and a signed-in or guest identity at the
  public relay, then a server-injected kernel credential and bounded principal
  at the private relay. The browser never receives either server credential.
- Every mutation is checked again by the editor; a kernel assertion never
  bypasses local tool policy or transaction ownership.
- D1 cancellation is authoritative before origin notification.
- A stale revision, state fingerprint, cursor, catalog digest, page lease, or
  client/session binding fails closed.
- Provider billing authorization and settlement are idempotent per turn and
  round.
- Capability-specific provider tools are included only when the request carries
  the matching server-validated execution context. General and read-only turns
  cannot receive a direct-edit capability by catalog accident.
- Retryable orchestration failures keep the run open while retry budget remains;
  the root becomes terminal only after the bounded attempts are exhausted.
- Media bytes stay in the editor unless an explicitly bounded reference is
  included in the request.

## Development topology

| Component | Default address |
|---|---|
| Editor and bridge | `http://localhost:5173` |
| Private kernel | `http://127.0.0.1:8787` |
| Local Cloudflare/D1 relay | `http://127.0.0.1:8788` |
| Codex app-server used by Direct and internal Logic | `ws://127.0.0.1:4500` |

Production Fast uses the same-origin `/api/kernel/*` Cloudflare boundary.
Production Direct uses `/api/direct-codex/ws`, which relays through the private
kernel origin configured by `KERNEL_ORIGIN` to the loopback-only app-server.

In development Vite proxies `/api/direct-codex/ws` to the kernel only when
`MASTERSELECTS_DIRECT_CODEX_KERNEL_TOKEN` is set (`npm run dev:full` sets it from
`.dev.vars`). A plain Vite without it logs `Codex Direct is off` at startup and refuses
the socket at once, so the chat answers "Codex Direct is unavailable. Start MasterSelects
with npm run dev:full." right away instead of thinking. As a second guard the browser
gives up on a socket that has not opened after 30 seconds
(`DIRECT_CODEX_OPEN_TIMEOUT_MS`) with the same message; a socket that opens later than
usual (tested with 10 seconds) is used normally.

A WebSocket upgrade never starts a guest session: the Pages middleware only accepts an
existing guest cookie there (`ensureGuestAccess(..., { mint: false })`), so an upgrade
without a session gets `401 authentication_required` with a reason, creates no guest and
spends none of the address's guest budget. The editor loads `/api/me` before every Direct
socket, which issues or renews the cookie, so no retry is needed. A 101 response is always
passed through unchanged; rebuilding it to attach a cookie threw for status 101 and showed
up as Cloudflare error 1101.

Which OpenAI models the app-server may use depends on the Codex account it is signed in
with; the relay allows any OpenAI model. Production 3.7.1 answered Slow with "The
'gpt-5.6-sol' model is not supported when using Codex with a ChatGPT account"
(`model_not_found`, `model_not_in_accessible_catalog`). Such an answer, and a model
provider the app-server lacks (Fast without `deepseek`), becomes one readable sentence
(`FlashBoardDirectModelAvailability.ts`): the raw provider JSON stays in the log, a
production build counts one diagnostic (`DirectModelUnavailable`, profile, model and
provider codes, never the prompt), and the turn's reload snapshot is cleared. If no tool
has run yet and the account is signed in, the chat sends the same request once to the next
available choice (Slow, then Medium, then Fast; `flashBoardDirectModelFallback.ts`), greys
the failed one for the session in every chat surface, and starts the answer with one
sentence such as "Slow is not available on this server, so Medium answered." A guest
session or a visitor without an account is never moved to another (possibly paid) model by
itself: it gets "Slow is not available on this server right now. Sign in to use another
model." as a `HostedChatAccessError`, so the chat and the start page show their Sign in
action. For a signed-in account with nothing left to move on to, the sentence names what to
use instead (`tests/unit/flashboardDirectModelFallback.test.ts`). The start page's Direct
prompt always asks Slow and follows the same rule; its failure shows once, as the error
message in the conversation, and counts only the transport's one diagnostic
(`tests/unit/flashBoardChatBridgeRunner.test.tsx`, `tests/unit/landingChatFailure.test.tsx`).

## Public source boundary

The editor carries bounded user requests, context, and deterministic tool contracts.
Provider system prompts and task playbooks are maintained in the private kernel;
unused browser prompt builders are not shipped. Boundary tests also reject tracked
private planning paths and retired browser prompt modules.
