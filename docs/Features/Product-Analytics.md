# Product Analytics

For developers and agents. User docs: none; users switch collection off under **Edit → Settings... → General → Privacy**.

MasterSelects has a first-party product-analytics pipeline for understanding whether users reach meaningful editor outcomes. It records a fixed catalog of semantic product actions, sends them to a same-origin Cloudflare Pages Function, stores them in the existing D1 database, and exposes privacy-reduced aggregate funnels and feature engagement in Fassandra's private Stats view.

The system is deliberately separate from runtime debugging telemetry. Product analytics answers questions such as "did an import finish?" or "did an export succeed?"; playback traces, filenames, project data, media, prompts, and diagnostic logs are not product-analytics properties.

## Architecture

<svg class="docs-diagram" viewBox="0 0 680 170" role="img" aria-label="Two channels: product events go from ProductAnalyticsService to /api/analytics/events and product_analytics_events; diagnostics go from diagnosticReporter to /api/analytics/diagnostics and app_diagnostic_events; both feed the reduced Fassandra Stats projection">
<rect x="10" y="20" width="190" height="44" rx="6" class="docs-diagram-box"/>
<text x="105" y="40" text-anchor="middle">ProductAnalyticsService</text>
<text x="105" y="56" text-anchor="middle" class="docs-diagram-muted">semantic events</text>
<rect x="10" y="104" width="190" height="44" rx="6" class="docs-diagram-box"/>
<text x="105" y="124" text-anchor="middle">diagnosticReporter</text>
<text x="105" y="140" text-anchor="middle" class="docs-diagram-muted">errors, masked</text>
<rect x="240" y="20" width="190" height="44" rx="6" class="docs-diagram-box"/>
<text x="335" y="40" text-anchor="middle">/api/analytics/events</text>
<text x="335" y="56" text-anchor="middle" class="docs-diagram-muted">product_analytics_events</text>
<rect x="240" y="104" width="190" height="44" rx="6" class="docs-diagram-box"/>
<text x="335" y="124" text-anchor="middle">/api/analytics/diagnostics</text>
<text x="335" y="140" text-anchor="middle" class="docs-diagram-muted">app_diagnostic_events</text>
<rect x="480" y="62" width="190" height="44" rx="6" class="docs-diagram-box"/>
<text x="575" y="82" text-anchor="middle">Fassandra Stats</text>
<text x="575" y="98" text-anchor="middle" class="docs-diagram-muted">reduced aggregates</text>
<line x1="200" y1="42" x2="236" y2="42" class="docs-diagram-line"/>
<line x1="200" y1="126" x2="236" y2="126" class="docs-diagram-line"/>
<line x1="430" y1="42" x2="476" y2="78" class="docs-diagram-line"/>
<line x1="430" y1="126" x2="476" y2="92" class="docs-diagram-line"/>
</svg>

Two channels share one opt-out but have different jobs. **Product analytics** records a fixed catalog of semantic product actions and is stored for aggregate funnels. **Operational diagnostics** carry the actual failure content of real sessions for debugging. Both are sent to same-origin Pages Functions, stored in the existing D1 database, and reach Fassandra only as reduced aggregates.

### Client delivery

`ProductAnalyticsService` owns one ephemeral session, sanitizes properties before queueing, and batches up to 20 events. It flushes after four seconds, at the batch limit, and on `pagehide` or hidden-page transitions using Fetch `keepalive`. Failed network and server requests are retried twice from a bounded 100-event in-memory queue.

The service is retained across Vite HMR updates. Turning analytics off clears queued events immediately and removes the pending flush timer.

### Cloudflare and D1

Migration `0020_product_analytics.sql` creates `product_analytics_events` in the existing `masterselects` D1 database. Important fields are:

- event ID for idempotent `INSERT OR IGNORE` delivery;
- authenticated user ID when available;
- ephemeral session ID;
- allowlisted event name and schema version;
- app version;
- sanitized JSON properties;
- client occurrence and server receipt timestamps.

`POST /api/analytics/events` accepts at most 25 events and 48 KB per request. It enforces same-origin requests, validates identifiers and timestamp skew, re-sanitizes every property, attaches the authenticated account server-side, and returns `202` with accepted/discarded counts.

Apply the migration before deploying Pages Functions that write or query the table:

```bash
npm run cf:migrate:remote
npm run deploy:pages
```

`deploy:pages` builds, retains old deployments' assets, verifies them and only then runs `wrangler pages deploy`; see [Debugging](./Debugging-Recovery.md#keeping-old-chunks-available-across-deploys).

## Key files

| File | Role |
|---|---|
| `src/services/productAnalytics/catalog.ts` | Event and property allowlist |
| `src/services/productAnalytics/ProductAnalyticsService.ts` | Session, queue and delivery |
| `src/services/diagnostics/diagnosticReporter.ts` | Error reports, rate limits |
| `src/services/diagnostics/diagnosticNameMask.ts` | Name masking |
| `src/bootDiagnostics.ts` | Early capture |
| `functions/api/analytics/events.ts` | Product event endpoint |
| `functions/api/analytics/diagnostics.ts` | Diagnostics endpoint |
| `functions/lib/appDiagnosticEvents.ts` | Validated diagnostic writes |
| `functions/lib/serverFunctionDiagnostics.ts` | Pages Function exceptions |
| `functions/lib/diagnosticTraffic.ts` | Automated and CSP traffic filters |
| `functions/lib/gpuStartupAnalytics.ts` | GPU startup aggregates |
| `src/services/collab/collabAnalytics.ts` | Collaboration counts |

## Contracts and invariants

### Privacy contract

- Collection can be disabled under **Edit → Settings... → General → Privacy → Share product usage and error reports**.
- Browser `Do Not Track` and Global Privacy Control signals disable collection.
- The analytics session identifier exists only in memory. The system creates no analytics cookie and does not persist a cross-browser device identifier.
- Signed-in events may be linked to the internal account ID. Anonymous events contain only the ephemeral session identifier.
- Every event and property is defined in a compile-time allowlist. Unknown events and properties are dropped again on the server.
- Filenames, paths, project names, timeline content, media bytes, prompts, chat text, transcript text, provider errors, and raw exception messages are never accepted.
- Durations, resolutions, frame rates, sizes, and error causes are reduced to bounded categories.
- Product events are retained for 180 days. An hourly guarded cleanup deletes older rows.

The user-facing disclosure lives in the privacy pages. The preference itself is stored locally as `ms.productAnalytics.enabled`.

#### Unavailable preference storage

If browser storage cannot be read, analytics stays disabled rather than throwing
from tracking or pagehide flushing. A choice that cannot be written remains in
memory for the current page, including development HMR, and still notifies
subscribers so opting out clears the queued events. GPC/Do Not Track continue
to override an enabled preference. A successful later write returns reads to
persistent storage. A failed write cannot guarantee persistence across a reload.

### Operational diagnostics

Operational diagnostics are the error-tracking channel. They carry the actual
failure content, because their purpose is debugging real sessions, but they
follow the same choice as product analytics: **Edit → Settings... → General → Privacy →
Share product usage and error reports**, Do Not Track and Global Privacy Control.
While that is off, `diagnosticReporter` queues and sends nothing and drops what
is already queued. Reports carry no device ID, only the tab's session ID; a
device ID that older builds stored (`ms.diagnostics.device`) is deleted at
install (`tests/unit/diagnosticReporterPrivacy.test.ts`). The server stores no device
ID either, even when a tab still running an older build sends one
(`tests/unit/appDiagnostics.test.ts`); the `device_id` column stays empty. AI-generation lifecycle
events additionally reference a provider task ID, but the Pages Function accepts
them only when that task belongs to the signed-in account.

Capture starts in `src/bootDiagnostics.ts`, the first import of `main.tsx`, so
the console patch, the window listeners, and the server reporter are active
before any other module evaluates. Sources:

- uncaught exceptions (`window_error`), unhandled promise rejections
  (`unhandledrejection`), `console.error` calls (`console_error`), and
  error-level Logger entries (`logger_error`, module as component; errors
  logged before the reporter existed are replayed once at install);
- React 19 root hooks (`react_render`, `react_caught`, `react_recoverable`)
  including the component stack, and the root error screen (`react_root_screen`),
  which reports its crash once instead of a second `react_caught`;
- failed loads of our own scripts and stylesheets (`resource_error`) and chunk-load
  reloads (`chunk_load`); media, `modulepreload` hints and third-party scripts such as
  the ad-blocked analytics beacon stay warning breadcrumbs;
- WebGPU uncaptured errors and device loss (`webgpu_uncapturederror`,
  `webgpu_device_lost`);
- AI-generation lifecycle: provider processing/result, download, import;
- a production Codex Direct socket that fails before it opens (`direct_socket`,
  component `direct-codex`, `reportDirectCodexUnavailable`): a fixed message
  and the socket event only, never the prompt, so an outage of
  `/api/direct-codex/ws` is one counted group instead of silent chat errors.

Every runtime event carries message, error name, stack, `filename:line:column`,
a cross-build fingerprint (normalized message plus top frame, with chunk hashes,
line numbers, URLs, and IDs removed), a repeat count, page path (path only;
query strings and fragments are dropped by the client and again by the server,
the referrer is reduced to its origin), session ID
(`sessionStorage`; no device ID), app version,
browser/platform/device class, a context object (user agent, viewport, screen,
CPU and RAM hints, JS heap, connection, online/visibility, uptime, WebGPU
adapter, storage estimate) and the last 30 console/log breadcrumbs.
On Chromium the context also carries the user-agent client hints that the
frozen user agent hides (`userAgentData.platformVersion`, `model`,
`architecture`, `bitness`, `fullVersionList`), so Windows 10/11, the macOS
version and the Android model are known.

**No names.** Before a report is queued, the reporter masks message, stack, breadcrumbs and context
(`src/services/diagnostics/diagnosticNameMask.ts`) in two layers:

1. *Known names, exactly.* `installDiagnosticKnownNames` (`diagnosticKnownNames.ts`, started in
   `editorBoot.ts`) supplies the names of media files and their paths, folders, compositions, clips, tracks and
   the project. They are replaced as whole words, longest first, with and without extension (`<file>.mov`,
   `<name>`); names under 3 characters and defaults such as "Video 1" are skipped. The list is cached and rebuilt
   when the stores change; a failing supplier never stops a report.
2. *Patterns, for what the project does not know.* A file token takes every word before it back to the last
   word of the message ("decode", "write", "failed", "Datei", ...) or a separator, so `Failed to decode Mein
   Interview 3.mp4` becomes `Failed to decode <file>.mp4`; prepositions and nouns are masked with the name.
   Quoted names after clip, file, project, source and similar words become `"<name>"` even without extension;
   paths (also with spaces and drive letters) become `<path>/`; `name`, `title`, `label`, `fileName`, `path`
   and similar fields become `<name>` except error class names. Ids, numbers, stack frames, app assets under
   `/assets/`, codec strings, mime types and the GPU startup data in `context.webgpu` stay.

The interface and the local console keep the names. Log texts that reach reports quote a name after the word
for it (`file "…"`), which the pattern layer always removes; `diagnosticNameMask.test.ts` checks this for
the import, project storage and composition modules. `POST /api/analytics/diagnostics` applies the pattern
layer again for older cached builds (it does not know the project). The fingerprint masks before its other
normalization, so one failure is one group whatever file it hit, and a message without names keeps its old
fingerprint.

`context.webgpu.startup` (`src/services/diagnostics/gpuStartupProbe.ts`) records
what WebGPU startup tried: each adapter request with its result (`ok`, `null`,
`timeout`, `rejected:<name>`) and duration, the adapter's vendor, architecture,
fallback flag and feature level once one was obtained (so `requestDevice`
failures carry it), and on failure the failure code, `isSecureContext` and the
GPU name as WebGL reports it (`webgl`, via `src/services/render/webglAdapterHint.ts`).
Firefox returns a coarse
renderer name ("AMD Radeon R9 200 Series, or similar"). Failure
codes are derived from the error name and stage (`javascript_error`,
`unhandled_rejection`, `chunk_load_failed`, `react_render_error`,
`network_unavailable`, `out_of_memory`, `storage_quota`, ...) instead of
free-text heuristics. Secrets are redacted by the Logger and the runtime buffer
before anything is queued.

Rate limiting keeps floods out: three events per fingerprint per minute and
150 events per ten minutes per tab. Suppressed repeats are counted and attached
to the next event of that fingerprint as `repeatCount`. Batches are capped at
20 events and 400 KB, or 56 KB when sent with `keepalive` on page hide.

`POST /api/analytics/diagnostics` accepts at most 20 events and 256 KB per
request, enforces same-origin delivery, validates stage/code tokens and
identifiers, truncates oversized text instead of dropping the event, attaches
the request user agent and country server-side, and stores rows for 90 days.
Migrations `0025_app_diagnostics.sql`, `0026_app_diagnostic_components.sql`,
and `0027_app_diagnostic_details.sql` create the table, the component
dimension, and the detail columns (`message`, `error_name`, `stack`,
`fingerprint`, `repeat_count`, `page_path`, `session_id`, `device_id`,
`user_agent`, `country`, `context_json`). Apply `0027` before deploying the
Pages Functions that write these columns. Migration `0031_app_diagnostics_no_device_id.sql` adds two
triggers that clear `device_id` on every insert and update, because older Pages deployments stay reachable
at their own `<hash>.masterselects.pages.dev` address and write to the same database with their own code
(`tests/unit/diagnosticsDeviceIdTrigger.test.ts`).

Unhandled exceptions in any Pages Function (the middleware or the route behind it)
are caught in `functions/_middleware.ts`: the request gets `500` JSON
(`internal_error`, with the request ID) instead of Cloudflare error 1101, and
`functions/lib/serverFunctionDiagnostics.ts` records one row in the background
(`waitUntil`; writing it never throws or delays the answer), at most once per
route and error per minute (KV). The row has component `pages-function`, stage
`server_function`, failure code `function_exception`, the route path with id-like
segments masked as `:id` and no query, method, status, error name, the message
shortened to 300 characters, and the `sourceRevision` read from the deployed
`build-info.json`. It holds no user agent, IP, country, account, cookies, headers
or bodies. Successful upgrades (101) and streamed responses pass through untouched.

Fassandra's Stats view shows the aggregates (sources, codes, components,
platforms, browsers, builds, pages, 14-day trend), the top fingerprints of the
last seven days with occurrences, sessions, and users, and the 30 most recent
events with stack, context, and breadcrumbs. It classifies each group by origin
(editor error, assets removed by a newer deploy, unsupported device, third-party
noise) and tracks a handling status (open, in progress, fixed with commit,
ignored) that the owner, local agents and the auto-repair loop set.

The top list selects up to 50 fingerprints by affected sessions, then occurrences. The private dashboard can sort by sessions, occurrences, or a labeled heuristic priority (saving, startup/export, editor functions, telemetry); repeat storms are not equivalent to many affected users.

Recognizable automated user agents (bots, crawlers, headless Chrome and Meta
crawlers) are excluded from runtime error totals, trends, top errors, recent
errors and diagnostic build-error comparison. Their reports remain in D1;
`excludedAutomatedEvents7d` and `excludedAutomatedSessions7d` report the excluded
volume separately. Matching uses the server-observed user agent (including any that
names a contact URL or calls itself "compatible;", except old Internet Explorer), plus
what a driven browser says about itself behind a normal user agent: the diagnostic
context carries `automation` (`webdriver` or `headless`), and older reports are
recognized by their HeadlessChrome brand. Unrecognized
or missing agents are retained, so the remainder is not a verified human count.
Historical product-analytics events do not retain user agents and are not
retroactively filtered; recognised crawlers are not stored there at all
(`functions/lib/crawlerUserAgents.ts`). Uncaught errors whose stack shows only scripts
we do not ship (in-app browsers, wallets, iOS browser scripts) and "Script error." stay
warning breadcrumbs, as do MP4Box's notes about unknown metadata boxes. Product-analytics and diagnostic session IDs are
independent; their counts must not be divided to estimate a failure rate.

Report-only CSP observations remain stored for security review but are excluded from runtime failure totals, breakdowns, trends, recent errors, build comparisons and `scripts/prod-error-ledger.mjs` (`reportOnlyCspDiagnosticSql` in `functions/lib/diagnosticTraffic.ts`). They are stored with outcome `failed` and failure code `csp_report_only`; the filter also recognizes historical records through their stored disposition. Enforced CSP violations (`csp_violation`) remain included; an absent disposition is not assumed to prove blocking.

Production builds embed an ISO timestamp build ID, sent with `app_opened` and runtime diagnostic context (including reduced payloads). They also embed the built git commit (`sourceRevision`), whether the tree had uncommitted tracked changes (`sourceDirty`), and for clean builds `releaseId` (`masterselects-<version>-<commit>`), so Fassandra maps each error to its public source; the dev server sends none of these. Development builds use `development` and are excluded from release comparison. The comparison observes the latest two timestamp builds within 30 days, including builds with app opens but no errors; it shows distinct error sessions and occurrences per fingerprint. Different usage and observation periods mean a decrease or absence does not prove a fix. Legacy events without a timestamp build remain explicitly unassigned.

Export outcome aggregation joins starts and terminal events by analytics session and `run_id` over seven days, deduplicates repeated events, and uses the latest terminal outcome. Completed, cancelled, failed, and missing-outcome runs are separate; a missing outcome can mean an in-progress export or missing telemetry. Events without a run ID are counted separately and excluded from run-based success. The older completion/start event ratio remains an event ratio, not a measured failure rate.

The `/api/logs` sync of the Logger buffer exists only in the Vite dev server;
production builds do not send it.

### Event catalog

The allowlist in `src/services/productAnalytics/catalog.ts` covers:

| Area | Events |
|---|---|
| Entry | landing viewed, app opened |
| Startup | GPU startup outcome |
| Privacy | analytics preference enabled |
| Setup | setup started, background selected, completed, cancelled |
| Tutorial | started, step viewed, completed, skipped, cancelled |
| Projects | created, opened, closed, action failed, load phase timings |
| Media | import started, completed, failed, cancelled |
| Editing | semantic edit committed, control committed, properties surface viewed, undo, redo, history restore |
| Playback | started, paused/stopped/ended |
| Workspace | panel opened |
| Billing | pricing viewed, checkout started, redirected, failed, returned |
| Export | started, completed, failed, cancelled |
| Collaboration | project shared, joined, chat opened, messages sent, original fetched |

`gpu_init_outcome` is sent once per page and render host when WebGPU startup
ends (`src/services/productAnalytics/gpuInitOutcome.ts`, called from
`mainFallbackRenderHostPort` and `workerPresentingRenderHostPort`): `ready` or
`failed` with the failure code (`unsupported`, `adapter_unavailable`,
`adapter_timeout`, `device_timeout`, `device_failed`, `initialization_failed`,
`worker_failed`), whether `navigator.gpu` exists, a GPU vendor bucket
(nvidia, amd, intel, apple, qualcomm, arm, imagination, samsung, microsoft,
software, other, unknown; from adapter info, else the WebGL renderer name), the
feature level, browser family and major version, in-app browser flag, OS major
version (iOS from the user agent, Windows 10/11, Android and macOS from Chromium
client hints), platform, device class and startup time in ms. Unlike error reports
it also counts successes, so it gives the real startup failure rate per browser,
OS and GPU family. GPU model names and driver versions are not sent here; they
stay in the error-report context (`context.webgpu.startup`).

`project_load_phases` is sent when a project open, create, Save As
(`duplicate`), scratch recovery open or explicit save ends
(`src/services/project/load/projectLoadTelemetry.ts`). It carries the kind, the
outcome (`ready`, `failed`, `cancelled`, `superseded` for a scratch open that gave
way to a project open), the storage (`opfs`, `indexeddb`, `fsa`, `native`),
platform, device class, whether the project opened writable, the number of
recovered history records, and rounded milliseconds per phase (`queue_ms`,
`prepare_ms`, `handoff_ms`, `target_ms`, `storage_open_ms`, `session_read_ms`,
`initialize_ms`, `views_ms`, `workspace_ms`, `activation_ms`,
`close_previous_ms`, `sync_ms`, `publish_ms`, `total_ms`) plus main-thread long
tasks (`long_task_ms`, `long_task_max_ms`, `long_task_count`), the longest gap
between animation frames (`frame_gap_max_ms`) and whether the page was hidden.
After a ready open, create, duplicate or scratch open, `first_frame_ms` is the
time from the end of the storage work to the first painted frame after it (sent
only when a frame came within 60 s; saves have none), and long tasks and frame
gaps of that render count too.
Durations are rounded to 10 ms below 1 s, 100 ms below 10 s and whole seconds
above, capped at 10 minutes. No project name, path or ID is sent. The phases
are described in [Project Repository](./Project-Repository.md#load-phases).

### Collaboration

Five counts show how sharing is used (`src/services/collab/collabAnalytics.ts`). They carry only these choices:

| Event | Fields |
|---|---|
| `collab_project_shared` | `room`: `cloud` or `lan` |
| `collab_joined` | `as`: `guest` or `account`; `line`: `direct`, `relay`, `lan`, or `alone` (no line to another person when the project arrived) |
| `collab_chat_opened` | `tab`: `everyone`, `person`, or `dev` |
| `collab_messages_sent` | `tab` as above; `count`: 1 to 500 |
| `collab_original_fetched` | `size`: `under_10mb`, `10_100mb`, `100mb_1gb`, `over_1gb`; `outcome`: `done`, `failed`, `cancelled`; `line`: `direct` or `relay` (left out when another tab of the browser fetched it) |

No room ID, key, member or file name, and no message text leaves the device. Messages are only counted: at most one event per tab and minute, sent early when the page is hidden. Messages to the developer are counted the same way; their text goes only to the developer chat. The opt-out, Do Not Track and GPC apply as for every event. `tests/unit/collabAnalytics.test.ts` checks the sent fields against this list, so a later field needs a new approval.

Committed timeline edits carry fixed `action`, `operation`, `origin`, and `target` dimensions. This distinguishes, for example, a user moving a clip from an agent trimming a clip, without retaining the free-form history label.

Control events describe a completed interaction through allowlisted identifiers only: editor area, control ID, control kind, input method, interaction, and optional effect/property type. Effects and audio effects record their registry type and parameter ID; transform, color, volume, and speed controls record stable property IDs. Parameter values, clip/effect instance IDs, labels, and project content are not collected.

App-open events can also carry bounded acquisition identifiers from social
links: an allowlisted source and medium plus identifier-only campaign and post
slugs. Free-form referrers, search terms, and URL contents are not collected.
Social links use `utm_source`, `utm_medium`, `utm_campaign`, and `utm_content`;
unsupported or content-bearing values are dropped before queueing and
re-sanitized by the server.

Properties-tab views provide the exposure side of the feature funnel, allowing aggregate comparisons between users who opened a surface and users who completed an interaction there. Slider and drag gestures emit once when committed, not once per pointer movement. The history facade similarly reports one semantic edit for a committed batch.

### Operation traces and observed interruptions

`workflow_operation` records project creation/opening and export milestones with
an ephemeral operation ID, a bounded stage, elapsed and stage elapsed milliseconds,
and (when supplied by the export runner) progress in ten-percent buckets. The
trace also carries at most eight preceding allowlisted event names, without their
properties. No project name, file path, content, user-entered text, or raw exception
is added to product analytics. Existing preference, DNT/GPC and server sanitization
apply to these events too.

A trace has one terminal result. Export cancellation distinguishes the Cancel
button (`user_cancel`) from a runner returning no output (`runner_no_result`);
a cancelled project picker is `picker_cancel`. Exceptions carry the existing
classified failure code. Export phase/progress callbacks are observed synchronously
so cancellation retains the latest supplied progress even before React rerenders.
Project phases describe the enclosing lifecycle step; they do not claim an exact
internal filesystem instruction or media-decoder substep.

Visibility and pagehide signals are observations: `page_hidden`, `page_left`, or
`page_cached`. They do not prove cancellation, a crash, or the user's motivation.
A cached page can resume and complete its operation. Abrupt process termination
may deliver no final event. Events flush with keepalive when the page hides;
delivery is best effort. Progress emissions are capped at 101 milestones per
operation, in addition to the existing delivery queue limits.

`reliability7d.operations` groups one result per session/operation in the admin
snapshot and brief. A terminal result takes precedence over delayed lifecycle
events; a trace without one is `incomplete`, never automatically a failure or
user cancellation. Groups expose stage, observed signal, failure code, version,
counts and elapsed time, with explicit availability/truncation flags. Traces exist only
for events from builds that record them; historical events cannot supply missing stages.

### Fassandra Stats

The private Fassandra console receives a reduced aggregate projection containing:

- active identities, sessions, signed-in users, and events per session;
- returning identities over 30 days;
- a sequential 30-day activation funnel from app open through import, edit, export start, and export completion;
- a separate landing-view → mode-selection acquisition funnel, so direct editor entries are not excluded from activation;
- export success rate and tutorial completions;
- 14-day daily-active chart;
- semantic edit actions and categories;
- used effects/items and semantic edit actions;
- opened panels and export kinds;
- top event totals;
- attributed app opens grouped by social source.
- seven-day project-action reliability and playback-health aggregates (`reliability7d`), with availability and truncated-breakdown flags.
- `reliability7d.gpuStartup` (30-day window, `functions/lib/gpuStartupAnalytics.ts`): sessions, ready, failed, failure rate and median startup time, plus groups by platform/device class, browser/major version/in-app, OS major, GPU vendor and failure code. Each analytics session counts once by its latest outcome, so a failed worker host followed by a working main host counts as ready.

#### Activation and reliability interpretation

`funnel30d` starts at `app_opened`, including direct editor links. Its five steps
remain sequential and identity-based; the query uses `occurred_at` for ordering
because a delivered batch shares `received_at`. `landingFunnel30d` separately
counts landing views and subsequent mode selections. An absent landing event
does not remove a real editor session. The import-based activation funnel does
not describe workflows that only use generated content or existing projects.

`reliability7d.projectActions` separates cancellations from failures, including
historical `project_action_failed` records whose reason or code was `cancelled`.
Lifecycle cancellations emit `project_action_cancelled`. Totals include
distinct failed sessions and unclassified failures; the top 50 groups retain
action, stage, code, backend, app version, build and platform. Groups can overlap
in sessions: do not sum them into a unique-user total. These are event counts,
not an action failure rate, because complete attempt denominators are absent.
Repository machine codes distinguish ownership, conflicts, corruption and
recovery budgets instead of collapsing them into unknown failures. Raw messages
and file/project names are not product analytics properties.
Folder-picker and OPFS access exceptions propagate to lifecycle reporting;
missing write support and native directory-creation failures throw structured
errors instead of returning the same `false` as a dismissed picker. Historical
records labelled `cancelled` may therefore include swallowed access failures;
their exact causes cannot be reconstructed from that label alone.

`reliability7d.previewHealth` aggregates only `kind=window` events, excluding
black-alert/recovery events that would duplicate samples. FPS is sample-weighted;
zero-sample/missing-FPS windows are invalid, not healthy. Groups include sessions,
build, platform, decoder and renderer. Low-FPS windows are indicative windows with
layers, a positive target and mean FPS below 80% of that target. Long sessions
contribute more windows; use affected sessions alongside window totals. Legacy
layers/targets describe the final sample, so historical comparisons are approximate.

Preview telemetry version 2 carries per-sample target comparisons
(`compared_samples`, `slow_samples`), idle samples, renderer, build ID and counter
resets. A decoder/renderer change starts a new window. Drop-counter resets do not
erase earlier drops; unobserved/background gaps are not charged to the
next visible window. Zero cadence remains zero instead of falling back to a
larger positive rate. Pixel-health fields still require actual pixel samples;
no synchronous GPU readback is introduced. Missing renderer/build context stays
unknown for old events. Aggregates use one app-open context per analytics
session without exposing session IDs or linking them to diagnostic identities.

The Social brief includes these aggregates and failure-code/stage breakdowns;
consumers can read them without access to customer or per-session records.
Unavailable queries have `available: false`, while an available empty window
has zero counts.

Signed-in activity is attributed through the server-side account ID. Anonymous users remain pseudonymous and can only be followed inside their ephemeral in-memory session. No fingerprint or durable anonymous identifier is created. Customer records, recent session details, and per-event identities are excluded from the Fassandra boundary. If the migration is missing, the Stats view reports analytics as unavailable.

Playback health sampling uses cadence counters only. It does not synchronously
copy or read GPU preview pixels during playback: even tiny pixel samples can
stall the main thread while waiting for queued GPU work. Black-frame, frozen-frame
and first-visible-frame properties are omitted when no pixel sample is available.

### Writes that must not vanish

`INSERT OR IGNORE` skips a row that breaks a `CHECK` or `NOT NULL` constraint exactly like a duplicate, without an error. Every writer that relies on it for idempotency therefore tells the two apart: diagnostics validate rows first and insert row by row after a refused batch (`functions/lib/appDiagnosticEvents.ts`); the Fast V2 turn binding checks profile and revision first and answers a row that is still missing with `binding_rejected` (422) instead of a conflict (`functions/lib/hostedAgent/billing.ts`); the Stripe webhook counts zero changes as a duplicate only while the event's row is stored, and otherwise answers 500 so Stripe retries, and records a server error (`functions/api/stripe/webhook.ts`). The other uses (product analytics, guest welcome credit, website credit offer, developer chat) write only validated or constant values and read the outcome back.

CSP reports from 30 October to 9 December 2026 are missing from the table: their rows carried outcome `reported`, which the table's CHECK does not allow, and `INSERT OR IGNORE` skipped them without an error. `insertAppDiagnosticEvents` checks each row against `APP_DIAGNOSTIC_COLUMN_VALUES` (the CHECK lists of migration 0025) before writing, counts and logs rejected rows, writes the rest, and falls back to row-by-row writes when a batch throws. `tests/unit/diagnosticWritersSchema.test.ts` runs the writers of `app_diagnostic_events` and `product_analytics_events` against SQLite with all migrations applied (`tests/helpers/migratedD1.ts`), because the hand-written database fakes never check the schema.

## Tests

```bash
npx vitest run tests/unit/productAnalytics.test.ts tests/unit/productAnalyticsAdmin.test.ts tests/unit/appDiagnostics.test.ts tests/unit/historyAnalytics.test.ts tests/unit/EditableDraggableNumber.test.tsx tests/unit/collabAnalytics.test.ts tests/unit/diagnosticNameMask.test.ts tests/unit/diagnosticReporterPrivacy.test.ts tests/unit/diagnosticsDeviceIdTrigger.test.ts tests/unit/diagnosticWritersSchema.test.ts
```

Targeted coverage is in `tests/unit/productAnalytics.test.ts`, `tests/unit/productAnalyticsAdmin.test.ts`, `tests/unit/appDiagnostics.test.ts`, `tests/unit/historyAnalytics.test.ts`, and `tests/unit/EditableDraggableNumber.test.tsx`. It verifies property minimization, semantic edit classification, control metadata, authenticated attribution, server-side re-sanitization, foreign-origin rejection, diagnostic task ownership, runtime failure detail storage and truncation, fingerprint stability, failure classification, platform detection, one-event-per-gesture history boundaries, and numeric-control commit semantics. A local end-to-end check should additionally POST through the Vite proxy and read the resulting D1 row to prove that content-bearing fields were removed.

Recorded evidence for the name mask: measured on 2026-12-09 against the stored reports, after the pattern layer alone, no row had a
word that is not part of the message directly in front of a masked file.

## Debugging

- Production error groups and their status: start with `node scripts/prod-error-ledger.mjs` ([Debugging](./Debugging.md)).
- `excludedAutomatedEvents7d` and `excludedAutomatedSessions7d` show how much automated traffic the totals leave out.
- If the analytics migration is missing, the Stats view reports analytics as unavailable; an unavailable query has `available: false`.
