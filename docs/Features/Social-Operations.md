# Social Operations

For developers and agents. User docs: none; this is a private operations console.

MasterSelects has a private Social Operations console hosted on Fassandra. It brings three internal workflows together in one navigation:

- **Stats** shows aggregate product and infrastructure health from the MasterSelects admin backend.
- **Accounts** manages the connected publishing channels and their OAuth state.
- **Planning** shows the content queue, open inputs and scheduled publishing work.

The console lives in the separate private `masterselects-social` repository and is the only operations UI; `masterselects.com` has no admin page. The editor provides separate read endpoints for the dashboard and the repair service.

## Architecture

<svg class="docs-diagram" viewBox="0 0 680 120" role="img" aria-label="The Fassandra browser calls /social/api/stats; the Fassandra server adds the shared token and calls /api/admin/stats-brief on MasterSelects, which projects the admin aggregates">
<rect x="10" y="38" width="140" height="44" rx="6" class="docs-diagram-box"/>
<text x="80" y="58" text-anchor="middle">Fassandra browser</text>
<text x="80" y="74" text-anchor="middle" class="docs-diagram-muted">/social/api/stats</text>
<rect x="180" y="38" width="150" height="44" rx="6" class="docs-diagram-box"/>
<text x="255" y="58" text-anchor="middle">Fassandra server</text>
<text x="255" y="74" text-anchor="middle" class="docs-diagram-muted">+ shared token</text>
<rect x="360" y="38" width="150" height="44" rx="6" class="docs-diagram-box"/>
<text x="435" y="58" text-anchor="middle">stats-brief</text>
<text x="435" y="74" text-anchor="middle" class="docs-diagram-muted">MasterSelects Pages</text>
<rect x="540" y="38" width="130" height="44" rx="6" class="docs-diagram-box"/>
<text x="605" y="58" text-anchor="middle">Aggregates</text>
<text x="605" y="74" text-anchor="middle" class="docs-diagram-muted">D1, Cloudflare</text>
<line x1="150" y1="60" x2="176" y2="60" class="docs-diagram-line"/>
<line x1="330" y1="60" x2="356" y2="60" class="docs-diagram-line"/>
<line x1="510" y1="60" x2="536" y2="60" class="docs-diagram-line"/>
</svg>

The browser never receives the shared token. It calls Fassandra's same-origin `/social/api/stats` route, and the Fassandra server makes the authenticated server-to-server request to MasterSelects:

```text
Fassandra browser
  -> /social/api/stats
  -> Fassandra server + MS_SOCIAL_AGENT_TOKEN
  -> masterselects.com/api/admin/stats-brief
```

**Cloudflare live analytics.** The aggregate brief combines three Cloudflare read surfaces without exposing the API token to Fassandra:

- the Pages project API supplies project metadata, deployments, the Web Analytics site tag and the production Functions script name;
- account-level GraphQL Web Analytics supplies seven-day page views, visits, daily activity, paths, countries, device classes, browsers and referrers;
- account-level Pages Functions analytics supplies requests, errors, response volume, daily activity and invocation status groups.

The Web Analytics tag and the Functions script are discovered from the Pages project, so the MasterSelects deployment needs no zone ID. If `CLOUDFLARE_ZONE_ID` is deliberately configured, zone traffic is the preferred source and Web Analytics the fallback.

## Error monitoring

The editor records a report when an error happens. When reporting is enabled, it normally sends
a batch after 1.5 seconds. Closing the tab also triggers a delivery attempt. Fassandra never
needs to open the dashboard to receive errors.

1. After a successful production write, Pages sends a signed, empty notification to
   `/social/api/repair/wake` in the background. One notification covers the batch.
   A failed notification leaves the saved reports intact.
2. Fassandra fetches `GET /api/admin/repair-feed` with its existing server credential.
   Only this service can read the feed. A cursor identifies the last processed insert and
   the start of the rolling seven-day window. The optional `since` parameter narrows the window
   to the operations cut. The first call returns a snapshot. Later calls update only groups
   with new or expired reports, including removals and a limited set of diagnostic examples.
3. On startup and after 15 quiet minutes the collector checks for missed changes. A lost
   cursor, a replaced database row or a large burst causes a fresh error snapshot.
   The collector stores the new cursor after publishing the local repair list.

The dashboard loads its full report when opened or refreshed, when changing the cut or
scope, and when archiving a cut. The repair service never requests usage, account,
billing or export statistics. The existing diagnostic indexes cover both reads and catch-up.
No additional D1 migration or browser permission is needed.

## Key files

| Area | Location |
|---|---|
| Error notifications | `functions/lib/repairWake.ts` |
| Repair feed | `functions/api/admin/repair-feed.ts`, `functions/lib/repairFeed.ts` |
| Shared error calculations | `functions/lib/diagnosticErrorGroups.ts` |
| Authenticated Pages endpoint | `functions/api/admin/stats-brief.ts` |
| Aggregate response projection | `functions/lib/socialStatsBrief.ts` |
| Cloudflare project and analytics aggregation | `functions/lib/cloudflareAdmin.ts` |
| Fassandra UI and proxy | Private sibling repository `../masterselects-social` |

## Contracts and invariants

- **Endpoint.** `GET /api/admin/stats-brief` returns a deliberately reduced view of the internal operations aggregates. Fassandra authorizes with the shared `MS_SOCIAL_AGENT_TOKEN`; the endpoint also accepts an existing signed admin session for compatibility. The `/api/admin/` prefix stays because Fassandra depends on this server-to-server endpoint, not because an admin page exists.
- **What it contains.** Aggregate counts and operational summaries: registered users, paying customers, conversion, open credit links, recent activity, billing totals and Cloudflare status.
- **What it never contains.** Customer email addresses, credit-claim links, per-session analytics, deployment URLs, commit messages and hashes. Individual visitor identifiers, IP addresses, raw request records and customer records never cross the Social Operations boundary.
- **Operations cut.** An optional `?since=<ISO timestamp>` makes the client-runtime aggregates (totals, daily trend, breakdowns, error groups and recent errors) start there instead of at their usual 24-hour, 7-day and 14-day bounds; the response echoes it as `diagnostics.clientRuntime.since`. A cut in the future, older than 14 days or not in ISO UTC form is ignored. Fassandra sends its current cut, so its error views and repair loop see only what happened after it.
- **Shared token.** Both deployments hold the same `MS_SOCIAL_AGENT_TOKEN` value: MasterSelects Cloudflare Pages as an encrypted production secret, Fassandra in `/etc/masterselects-social.env`, loaded by the systemd service. `.dev.vars.example` names the local variable without a real credential. The comparison uses the existing constant-time social-agent authorization helper.
- **Cloudflare read token.** MasterSelects Pages also stores `CLOUDFLARE_API_TOKEN` as an encrypted production secret. This dedicated read token is limited to the MasterSelects account and needs only Account Analytics Read, Cloudflare Pages Read and D1 Read.

## Tests

Run `npx vitest run tests/unit/repairFeed.test.ts tests/unit/diagnosticWritersSchema.test.ts`
for delivery, access, recovery, rolling windows and the diagnostic writers.

```bash
npx vitest run tests/unit/cloudflareAdminAnalytics.test.ts tests/unit/cloudflareAdminRecentVisits.test.ts tests/unit/socialStatsBrief.test.ts
```

- `cloudflareAdminAnalytics.test.ts`: the Cloudflare aggregation finds Web Analytics and Functions analytics without a zone ID.
- `cloudflareAdminRecentVisits.test.ts`: the live visit summary.
- `socialStatsBrief.test.ts`: account, claim, deployment and session details stay outside the boundary.

Run `npm run build` before committing MasterSelects changes. In `masterselects-social`, run `npm run check`, its targeted OAuth and operations tests, and `npm run build:fassandra` before deployment.

## Debugging

- A `401` with *Admin session or Social Agent token required.* means the two deployments do not hold the same token, or the request came without one.
- A `503` with `stats_brief_unavailable` means the aggregates could not be loaded.
- On the live page, check all three tabs, confirm that Stats loads real aggregates, and that the browser console shows no errors and the page no horizontal overflow.
