# Visitor Notifier

For developers and agents. User docs: none; this is operations tooling around `masterselects.com`.

The visitor notifier watches site visits. Cloudflare Pages middleware records visit events in KV, and a Windows tray app polls `/api/visits` and shows a local notification for each new visitor.

## Architecture

<svg class="docs-diagram" viewBox="0 0 680 120" role="img" aria-label="Pages middleware writes visit2 entries to KV; /api/visits reads them; the Windows tray app polls the feed and notifies">
<rect x="10" y="38" width="160" height="44" rx="6" class="docs-diagram-box"/>
<text x="90" y="58" text-anchor="middle">Pages middleware</text>
<text x="90" y="74" text-anchor="middle" class="docs-diagram-muted">records visits</text>
<rect x="200" y="38" width="120" height="44" rx="6" class="docs-diagram-box"/>
<text x="260" y="58" text-anchor="middle">KV</text>
<text x="260" y="74" text-anchor="middle" class="docs-diagram-muted">visit2: entries</text>
<rect x="350" y="38" width="140" height="44" rx="6" class="docs-diagram-box"/>
<text x="420" y="66" text-anchor="middle">GET /api/visits</text>
<rect x="520" y="38" width="150" height="44" rx="6" class="docs-diagram-box"/>
<text x="595" y="58" text-anchor="middle">Windows tray app</text>
<text x="595" y="74" text-anchor="middle" class="docs-diagram-muted">polls, notifies</text>
<line x1="170" y1="60" x2="196" y2="60" class="docs-diagram-line"/>
<line x1="320" y1="60" x2="346" y2="60" class="docs-diagram-line"/>
<line x1="490" y1="60" x2="516" y2="60" class="docs-diagram-line"/>
</svg>

**Visit capture.** `functions/_middleware.ts` records eligible page visits in the background under the `visit2:` KV prefix. It tracks only successful HTML `GET` responses outside `/api/` and skips bot-like user agents. Unknown HTML paths return a real `404` at the Pages edge instead of loading and tracking the editor's SPA fallback; known entry paths and real static assets continue normally.

A stored entry can hold the time, the path, the country, coarse browser, operating-system and device classes, the referrer domain (never its path or query) and a daily rotating pseudonymous `visitorId`. The aggregate statistics service reads the `visit2:` metadata of the most recent hour for the live request, daily visitor, country and path summaries shown in Fassandra.

**Visit feed.** `GET /api/visits` returns recent visits from KV. It merges `visit2:` keys with legacy `visit:` keys, sorts them newest first and answers with a compact `{ count, visits }` JSON object. Optional `since` and `limit` parameters filter the answer.

**Tray app.** `tools/visitor-tray/` polls `/api/visits` and can play an alert sound, show a clickable toast and open the visited path from it. Its tray icon opens a grouped, scrollable live log, grouped first by the daily `visitorId`.

## Key files

| File | Role |
|---|---|
| `functions/_middleware.ts` | Visit capture and the 404 for unknown pages |
| `functions/api/visits.ts` | The visit feed |
| `tools/visitor-tray/VisitorTray.ps1` | The tray app |
| `tools/visitor-tray/start.cmd`, `start.vbs`, `start-debug.cmd` | Launchers |
| `tools/visitor-tray/Install-Startup.ps1`, `Install-DesktopShortcut.ps1` | Autostart and desktop shortcut |

## Contracts and invariants

- **Privacy.** The live log never stores the plain IP address, the city, the complete user agent or the complete referrer URL. Query strings are discarded, and dynamic credit-claim paths are reduced to their non-secret route.
- **Daily visitor ID.** When `VISITOR_NOTIFY_SECRET` is configured, the middleware derives `visitorId` with a secret-key HMAC (key `VISITOR_NOTIFY_SECRET`, else `SESSION_SECRET`) over the UTC day and the request IP. It groups visits within one day but cannot link visits across days.
- **Retention.** Entries expire after 180 days.
- **Feed access.** `/api/visits` needs `VISITOR_NOTIFY_SECRET` on the server. Callers send it as `Authorization: Bearer …` or in the `X-Visitor-Secret` header; a query parameter is not accepted. Without the configured secret, or with a wrong one, the feed answers `401`.
- **Feed size.** `limit` defaults to 50 and is clamped to 1–200.

**Tray configuration.** The tray app reads, in this order, the repository's `.dev.vars`, `.dev.vars.local`, `tools/visitor-tray/.env.local` and the process environment. Values:

- `VISITOR_NOTIFY_SECRET` and `SITE_URL`;
- optional `POLL_INTERVAL_MS`, `MAX_VISITS_PER_POLL` and `ALERT_SECONDS`;
- optional `ENABLE_SOUND`, `ENABLE_BALLOON` (the clickable toast) and `OPEN_SITE_ON_BALLOON_CLICK`;
- optional `HISTORY_LIMIT` and `ALERT_SOUND_PATH`.

## Tests

```bash
npx vitest run tests/unit/pagesMiddlewareRouting.test.ts tests/unit/cloudflareAdminRecentVisits.test.ts
```

- `pagesMiddlewareRouting.test.ts`: the real 404 for unknown HTML fallbacks without tracking, supported pages and assets, privacy-minimized metadata kept for 180 days, the visitor ID rotating at the UTC day boundary and credit-claim secrets removed from stored paths.
- `cloudflareAdminRecentVisits.test.ts`: the live summary stays limited to the last hour.

The tray app has no automated test.

## Debugging

- The tray app is Windows-only; `start-debug.cmd` starts it in a visible console window instead of hidden.
- *Startup poll failed. Check VISITOR_NOTIFY_SECRET or SITE_URL.*: the first poll was refused or did not reach the site.
- */api/visits is not deployed on the target site yet*: the site answered with the app's HTML instead of JSON.
- Related: [Security](./Security.md).
