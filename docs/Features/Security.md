# Security

For developers and agents. User docs: [Agent access](./Agent-Access.md), [Native Helper](./Native-Helper.md) and [Guest hosted AI access](./Guest-Hosted-AI-Access.md). This page describes the security model, credential handling and trust boundaries of MasterSelects. Found a vulnerability? Do not open a public GitHub issue: contact the maintainers privately, include the steps to reproduce it, and allow reasonable time for a fix before disclosure.

## Architecture

MasterSelects is local-first for editing and browser-side processing. Hosted features go through same-origin Cloudflare Functions, and two local bridges reach the machine the browser runs on.

<figure class="docs-shot docs-diagram docs-diagram--wide">
<svg viewBox="0 0 720 240" role="img" aria-label="The editor page in the browser talks to Cloudflare Functions on the same origin with a session cookie; the Functions hold provider credentials and write to D1. On the local machine, the Vite development bridge needs a bearer token and exists only in development builds, and the Native Helper serves WebSocket and HTTP on loopback and needs its startup token. Both local bridges read files only inside allowed roots.">
<rect class="docs-diagram-clip docs-diagram-clip--alt" x="270" y="20" width="180" height="60" rx="6" />
<text x="360" y="46" text-anchor="middle">Editor page</text>
<text x="360" y="66" text-anchor="middle">browser origin</text>
<line x1="450" y1="50" x2="500" y2="50" stroke="currentColor" stroke-width="2" />
<text x="475" y="40" text-anchor="middle" class="docs-diagram-muted">cookie</text>
<rect class="docs-diagram-clip" x="500" y="20" width="200" height="60" rx="6" />
<text x="600" y="46" text-anchor="middle">Cloudflare Functions</text>
<text x="600" y="66" text-anchor="middle">D1, provider keys</text>
<line x1="320" y1="80" x2="160" y2="140" stroke="currentColor" stroke-width="2" />
<line x1="400" y1="80" x2="560" y2="140" stroke="currentColor" stroke-width="2" />
<rect class="docs-diagram-clip" x="40" y="140" width="240" height="60" rx="6" />
<text x="160" y="166" text-anchor="middle">Vite dev bridge</text>
<text x="160" y="186" text-anchor="middle">development only, bearer token</text>
<rect class="docs-diagram-clip" x="440" y="140" width="240" height="60" rx="6" />
<text x="560" y="166" text-anchor="middle">Native Helper</text>
<text x="560" y="186" text-anchor="middle">startup token</text>
<rect class="docs-diagram-highlight" x="30" y="130" width="660" height="80" rx="8" />
<text x="360" y="225" text-anchor="middle" class="docs-diagram-muted">local machine: files only inside allowed roots</text>
</svg>
<figcaption>The trust boundaries: the browser origin, the hosted Functions and the two local bridges.</figcaption>
</figure>

### Trust boundaries

- The browser origin and the authenticated session cookie.
- The Vite dev-bridge token, injected only into development builds.
- The Native Helper token, generated at startup.
- Explicit allowed file roots for both bridges.
- IndexedDB for the optional encrypted YouTube Data API credential.
- OPFS for downloaded SAM 2 and stem-separation model caches.
- Cloudflare D1 for hosted accounts, billing, usage, AI audit data, chat logs and credit claims.

External services are contacted only when their feature is used: hosted AI, cloud transcription or generation, Google Fonts, the optional YouTube Data API integration and model downloads. The demo video is served by MasterSelects and does not connect to YouTube.

The legal pages `/impressum`, `/datenschutz`, `/imprint` and `/privacy` render in all eight UI languages and share centrally maintained contact details.

### Hosted requests

Hosted AI requests go through Cloudflare Functions, need an account session or a [guest identity](./Guest-Hosted-AI-Access.md) with credits, and use server-managed provider credentials. The chat UI exposes the Kie-hosted model catalog.

Hardening covers same-origin checks for state-changing browser requests, browser-bound OAuth state, constant-time credential comparisons, scoped KV rate budgets, and validation of kernel proxy paths and request sizes. Credit reservations use an atomic D1 balance check and debit before provider calls; a failed provider submission refunds the reservation, and webhook processing is idempotent. KV rate counters are best-effort, because KV is eventually consistent.

Responses carry baseline security headers and a report-only content policy with a bounded CSP report endpoint. CSP diagnostics label report-only observations separately from enforced blocking, reports with unknown disposition count as reported violations, and report-only observations are no product runtime failures; raw records stay available for inspection.

**Credit claims.** Claim links contain high-entropy codes; D1 stores only their SHA-256 hashes. Public claim routes expose claim metadata; redemption is a same-origin POST that needs a signed-in session, checks the supplied email and honours any recipient lock. The website free-credit offer is requested only after the user activates it. It adds a six-digit redeem code whose domain-separated hash is stored in D1, and a signed, HttpOnly, SameSite cookie binds the offer to the browser that acquired it; the cookie expires with the offer, after at most one hour.

**Chat logging.** Hosted `/api/ai/chat` calls may write best-effort rows to the D1 `chat_logs` table without blocking the response. Billing settlement and replay data are stored separately in hosted-chat turn records. A row holds the user id, request id, idempotency key and model id; the redacted request and audit payload; the redacted provider response and extracted tool calls; token counts, credit cost, duration, status and error code. Signed-in users read their own history through `GET /api/ai/chat-history` and `GET /api/ai/chat-history?id=<log-id>`. Local editor tool execution writes nothing to `chat_logs`.

**Sign-in email.** `buildMagicLinkEmail()` in `functions/lib/authProviders.ts` writes the sign-in mail, sent through Resend from `send.masterselects.com`. It names the account and the site, shows the address it links to, says the same in HTML and text, and answers go to the public contact address. Keep it that way: a mail with one button, a hidden address and no sender details reads like phishing to spam filters, even when SPF, DKIM and DMARC pass. Judge delivery only with mails from the live site: links to `*.pages.dev` previews or `localhost` can be filtered for their address alone (`pages.dev` was on the URIBL blocklist on 2026-12-08) and count against the sending domain.

### Credentials in the browser

The only optional browser-stored credential is the YouTube Data API key:

| Key | Service | Storage |
|---|---|---|
| `youtube-api-key` | optional YouTube Data API v3 | AES-256-GCM in IndexedDB |
| hosted AI and generation keys | MasterSelects providers | server-side configuration only |

The YouTube key lives in the IndexedDB database `multicam-settings`, store `api-keys`. It is encrypted with a per-browser key stored in the same database, so this prevents casual inspection, not hostile same-origin code or extensions. **Edit → Settings... → Integrations** stores, loads, clears and masks it.

### Log redaction

Browser log entries are scanned for common secret patterns before they enter the in-memory log buffer: messages, attached data, error messages and stack traces. AI tool statistics apply the redaction again when they return buffered logs. Hosted AI audit and chat-log storage use a separate recursive redaction before D1 persistence.

| Pattern | Example |
|---|---|
| OpenAI and Anthropic style API keys | `sk-proj-...`, `sk-ant-...`, `sk-...` |
| Bearer tokens | `Bearer eyJ...` |
| `x-api-key` header values | `x-api-key: abc123...` |
| URL key parameters | `?key=AIzaSy...` |
| long hex or alphanumeric tokens | 40 or more characters |

Further provider formats are listed in `src/services/security/redact.ts`. UUIDs (clip and track ids), hex colours such as `#ff4444`, short strings and normal log text stay readable.

### Development bridge

The Vite development bridge exposes local HTTP endpoints for AI tooling and file access. Development builds receive `__DEV_BRIDGE_TOKEN__`; production builds receive an empty value. Tool calls flow `POST /api/ai-tools` → Vite server → HMR → browser tab → `executeAITool()`.

- `GET /api/ai-tools` is status-only and needs no auth.
- `GET /api/ai-tools/auth-check` needs the bearer token and returns `{ "status": "ok" }`.
- `POST /api/ai-tools` needs the bearer token and forwards the call to a selected browser tab.
- `/api/local-file` and `/api/local-files` are authenticated local-file endpoints.

Browser requests with an `Origin` header must come from `localhost` or `127.0.0.1`; CORS headers are issued only for those origins. File routes need an existing absolute, non-UNC path that resolves inside an allowed root. Default roots are the repository, the optional project root, the system temp directory, the generated test media cache (`MASTERSELECTS_TEST_MEDIA_DIR`, default `~/.cache/masterselects-test-media`) and the user's Desktop, Documents, Downloads and Videos folders; `MASTERSELECTS_ALLOWED_FILE_ROOTS` adds roots. Control surface: [AI Bridge Control](./AI-Bridge-Control.md).

### Agent access in the page

Production and development builds can expose `window.masterselects.agent` ([Agent access](./Agent-Access.md)). It is off by default; only a trusted user gesture in **Edit → Settings... → General** switches it on, per browser profile, and a persistent marker with a **Close** button shows while it is open. It is a transport into the same policy gate as the development bridge, under the caller context `agentAccess`, and carries no tokens, cookies or keys. The agent relay (built, not yet switched on) reaches a tab from the internet with a key that is shown once, kept only in the tab's memory and stored as a hash on the server; it runs under the caller context `agentRelay`, which also keeps local files, project folders and logs closed unless the person ticks them for that connection.

While it is on, any script in the page can use it, including browser extensions with page access. Such a script could already reach the editor stores, so the door adds a stable contract rather than new reach. The closed list limits the trade-off: tools that spend credits, contact other services or drive the app's own controls (account, purchase, sharing, this switch) are refused for `agentAccess`; files by path are read only through the Native Helper's allowed roots, never the dev bridge; projects open only inside folders the user granted in the folder picker. The stored choice lives in `localStorage`, so a script in the page can switch the door on by itself; this is accepted, and the always-visible marker is the safeguard.

### Native Helper

The helper binds its WebSocket server to `127.0.0.1:9876` and its HTTP server to the next port, `127.0.0.1:9877`, by default. It generates a new token at startup unless launched with `--no-auth`:

- `GET /startup-token` is served only on the loopback HTTP listener and returns the current token for browser discovery.
- WebSocket clients send the token in the protocol `Auth` command before they can run other commands.
- The token is also written to the system temp directory as `masterselects-helper.token`; on Unix the helper attempts mode `0600`.

HTTP CORS allows only the configured origin list (MasterSelects and local origins). WebSocket handshakes check the same exact list and also accept validated HTTPS Cloudflare Pages previews, not host prefixes. File and upload routes need authentication and absolute paths inside helper-owned allowed roots. The helper has no route that forwards external agents to editor tools; external agent control is development-only, through the separately authenticated Vite and MCP path.

## Key files

| File | Role |
|---|---|
| `src/services/security/redact.ts`, `src/services/logger.ts` | log redaction |
| `src/services/youtubeCredentialManager.ts`, `src/components/common/settings/IntegrationCredentialsSettings.tsx` | encrypted YouTube key and its settings |
| `tools/devBridge/auth.ts`, `vitePlugin.ts`, `localFileEndpoints.ts` | dev bridge auth, routes, allowed roots |
| `tools/native-helper/src/main.rs`, `server.rs` | helper token, ports, binding |
| `tools/native-helper/src/http_server.rs`, `websocket_server.rs` | helper auth, origins, roots |
| `functions/_middleware.ts`, `public/_headers` | headers and content policy |
| `functions/api/ai/chat.ts`, `chat-history.ts`, `functions/lib/chatLog.ts` | hosted chat and its log |
| `functions/lib/creditClaims.ts`, `websiteFreeCreditOffer.ts` | credit claims and the website offer |
| `functions/lib/authProviders.ts` | sign-in mail |

## Contracts and invariants

- Provider and generation credentials never reach the browser; hosted calls go through same-origin Functions with a session or guest identity.
- The development bridge stays development-only: production builds carry an empty bridge token.
- The Native Helper has no route that forwards agents to editor tools.
- Every local file route checks an absolute path inside an allowed root.
- State-changing hosted requests are same-origin; credit debits are atomic and refunded on failed submissions.
- Known secret patterns, and values under secret-looking keys, are redacted before logs are buffered or persisted.
- Credit-claim and offer codes are stored only as hashes.

### Known limitations

1. The IndexedDB encryption protects the optional YouTube credential from casual inspection only. Same-origin code or extensions with storage access can still read it.
2. The development server sets cross-origin isolation headers but no general CSP. The deployed site enforces only `frame-ancestors 'self'` on HTML pages; the full policy in `public/_headers` is report-only.
3. Log redaction is pattern-based; unrecognised secret formats can still leak through logged data.
4. The dev bridge token is written to `.ai-bridge-token` in the repository by default, so local processes that can read that file can use the bridge.
5. Launching the Native Helper with `--no-auth` disables its HTTP and WebSocket authentication.
6. The helper's discovery endpoint returns its token to any client that can reach its loopback HTTP listener.
7. Hosted AI prompts, responses, tool calls and billing metadata are stored in D1 when the hosted chat route is used; persisted payloads are redacted but still contain user-supplied content.
8. The token-file permission hardening is Unix-specific; no equivalent Windows ACL is set.
9. When an editor tab opens a room for sharing in the local network, the [Native Helper](./Native-Helper-Internals.md#contracts-and-invariants) opens one UDP port (WebSocket port + 2) on all IPv4 interfaces until about 30 seconds after the room's tab disconnects. Devices still have to be admitted by the editor. Sharing in the local network is not switched on on masterselects.com (`network` is missing from `COLLAB_FEATURES` in `[env.production.vars]` of `wrangler.toml`).

## Tests

- `npm run test:security` runs `tests/security/` (dev bridge routes, local file access), the AI tool policy and both redaction suites.
- Targeted unit files: `tests/unit/redact.test.ts`, `logRedaction.test.ts`, `hostedChatRedaction.test.ts`, `cspReport.test.ts`, `agentAccess.test.ts`, `creditClaims.test.ts`, `websiteFreeCreditOffer.test.ts`, `youtubeCredentialTransactions.test.ts`, `pagesMiddlewareRouting.test.ts`.
- The GitHub **Security Checks** workflow (`.github/workflows/security.yml`) runs lint, the production build and its boot check, the repository and kernel boundary tests, the whole unit suite in six shards (fetching the reference video from Git LFS first), `npm audit` on both lockfiles (high or critical fails), the Native Helper's Rust tests on Linux and Windows, `cargo audit` of the helper's dependencies, and secret scanning. A finding fails the job; one advisory is ignored behind a version guard, with its reason in the workflow file. Advisory warnings stay visible in the log. The helper's `Cargo.lock` pins rustls 0.23.46, for the October 2026 rustls advisories. Targeted regression tests cover these boundaries without invoking production providers or transactions.

## Debugging

- A bridge call answers 401 "Invalid bridge token" after the token rotated (a `dev:full` restart, a second Vite or a vitest run): read `.ai-bridge-token` again.
- CSP reports arrive at `/api/analytics/csp-report` (`functions/api/analytics/csp-report.ts`); report-only observations are labelled as such.
- Redaction can be checked in the browser console with `Logger.search(...)`: a redacted value never appears in the buffer.

## Reporting issues

If you discover a security vulnerability:

1. Do not open a public GitHub issue.
2. Contact the maintainers privately.
3. Include steps to reproduce the issue.
4. Allow reasonable time for a fix before disclosure.
