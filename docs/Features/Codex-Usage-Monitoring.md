# Codex Usage Monitoring

For developers and agents. User docs: none; these are local developer tools.

Two local scripts read Codex session logs and report token usage per turn:

- **The session monitor** (`npm run codex:usage`) covers Codex sessions that worked in this repository. It answers what the user asked, how many model calls the turn triggered, how many input, cached input, output, reasoning, total and cache-adjusted tokens were reported, which Git commit and dirty state were seen while the AI worked, and which turns were long-running, open, stale or unusually expensive.
- **The Codex Direct report** (`node scripts/direct-codex-usage.mjs`) covers the isolated local app-server that AI Studio and FlashBoard Codex Direct use under `dev:full`.

Both write only to the Git-ignored `.codex-usage/` folder, because it holds local conversation metadata.

## Architecture

<svg class="docs-diagram" viewBox="0 0 680 150" role="img" aria-label="The session monitor reads ~/.codex/sessions and writes turns, sessions and a report; the Direct report reads the dev:full Codex home or its archive and writes a JSON report">
<rect x="10" y="20" width="170" height="44" rx="6" class="docs-diagram-box"/>
<text x="95" y="46" text-anchor="middle">~/.codex/sessions</text>
<rect x="250" y="20" width="180" height="44" rx="6" class="docs-diagram-box"/>
<text x="340" y="40" text-anchor="middle">codex-session-monitor</text>
<text x="340" y="56" text-anchor="middle" class="docs-diagram-muted">once or watch</text>
<rect x="500" y="20" width="170" height="44" rx="6" class="docs-diagram-box"/>
<text x="585" y="40" text-anchor="middle">turns, sessions</text>
<text x="585" y="56" text-anchor="middle" class="docs-diagram-muted">report.md, state.json</text>
<rect x="10" y="90" width="170" height="44" rx="6" class="docs-diagram-box"/>
<text x="95" y="110" text-anchor="middle">dev:full Codex home</text>
<text x="95" y="126" text-anchor="middle" class="docs-diagram-muted">or its archive</text>
<rect x="250" y="90" width="180" height="44" rx="6" class="docs-diagram-box"/>
<text x="340" y="116" text-anchor="middle">direct-codex-usage</text>
<rect x="500" y="90" width="170" height="44" rx="6" class="docs-diagram-box"/>
<text x="585" y="116" text-anchor="middle">direct-codex-report.json</text>
<line x1="180" y1="42" x2="246" y2="42" class="docs-diagram-line"/>
<line x1="430" y1="42" x2="496" y2="42" class="docs-diagram-line"/>
<line x1="180" y1="112" x2="246" y2="112" class="docs-diagram-line"/>
<line x1="430" y1="112" x2="496" y2="112" class="docs-diagram-line"/>
</svg>

**Session monitor.** `scripts/codex-session-monitor.mjs` reads the Codex JSONL logs under `~/.codex/sessions` and keeps sessions whose `session_meta.cwd` lies inside this repository. Codex logs usage per model call in `event_msg` entries with `payload.type = "token_count"`. The monitor groups every `last_token_usage` after a user message until the next user message or the end of the file. A turn counts as completed on `task_complete` or a `final_answer`, but later token events still count towards it until the next user message.

Turns with the same question, answer preview, model-call count and token totals are duplicates (replays). The raw turns stay in `turns.jsonl` with duplicates marked under `dedupe`; one representative per group goes to `turns.deduped.jsonl`. `report.md` uses the deduplicated data and shows the raw inflation separately.

It also stores Git snapshots per turn in `state.json`: branch, HEAD commit with subject and time, dirty status with the short status output, and the first observation and last recorded change per turn. Commit attribution is exact only for turns observed while `codex:usage:watch` was running; older turns get the Git state first seen when the report is generated.

**Codex Direct report.** `scripts/direct-codex-usage.mjs` reads the app-server's own session records, keeps those with originator `masterselects_direct`, and writes `.codex-usage/direct-codex-report.json`: per turn the reported input, cached input, output, reasoning and total tokens, the model-call count and the completion status. It copies no chat text. While `dev:full` runs it reads the stack's temporary Codex home. When the stack shuts down, `scripts/dev-full.mjs` copies only the session logs to `.codex-usage/direct-codex-sessions/`, so finished sessions stay in the report after a restart.

## Key files

| File | Role |
|---|---|
| `scripts/codex-session-monitor.mjs` | Session monitor, `once` and `watch` |
| `scripts/direct-codex-usage.mjs` | Codex Direct report |
| `scripts/dev-full.mjs` | Archives the Direct session logs on shutdown |
| `scripts/start-codex-usage-watch.ps1` | Starts a hidden watcher on Windows |
| `scripts/stop-codex-usage-watch.ps1` | Stops it (`npm run codex:usage:stop`) |

Monitor output in `.codex-usage/`: `turns.jsonl`, `turns.deduped.jsonl`, `sessions.json`, `report.md` and `state.json`. The PowerShell launcher adds `watcher.pid`, `watcher-launch.json`, `watcher.out.log` and `watcher.err.log`.

## Contracts and invariants

Token fields of a turn:

| Field | Meaning |
|---|---|
| `inputTokens` | Full prompt and context tokens sent to the model |
| `cachedInputTokens` | Input tokens served from the prompt cache |
| `uncachedInputTokens` | `inputTokens - cachedInputTokens` |
| `outputTokens` | Generated output tokens reported by Codex |
| `reasoningOutputTokens` | Reasoning part, when Codex reports it |
| `visibleOutputTokensEstimate` | `outputTokens - reasoningOutputTokens` |
| `totalTokens` | Reported `inputTokens + outputTokens` |
| `cacheAdjustedTotalTokens` | `totalTokens - cachedInputTokens` |

- `reasoningOutputTokens` appears to be part of `outputTokens`, so the monitor does not add it twice.
- The monitor stores no full assistant text unless it runs with `--include-answer-text`; use that only where keeping the text locally is appropriate.
- A Direct turn without an app-server completion event stays `unconfirmed`: a closed connection alone does not prove that it stopped using tokens.
- The Direct report does not cover production, nor sessions that were removed before `dev:full` archived them.
- The PowerShell launcher does not start a second watcher while the PID in `watcher.pid` belongs to `codex-session-monitor.mjs`, and records its status in `watcher-launch.json`.

## Tests

```bash
npx vitest run tests/unit/directCodexUsageReport.test.ts
```

It checks that the Direct report counts only Direct sessions and leaves unfinished turns `unconfirmed`. The session monitor has no automated test.

## Debugging

```bash
npm run codex:usage          # one report
npm run codex:usage:watch    # keep watching
npm run codex:usage:stop     # stop a watcher started by the PowerShell launcher (Windows only)
```

Other monitor options: `--repo`, `--sessions-root`, `--out`, `--poll-ms` and `--stale-minutes`.

Reading `.codex-usage/report.md`:

- **Totals** counts sessions, raw and deduplicated turns, duplicate replays and their token inflation, and **Open or stale turns**.
- **Most Expensive Turns** sorts by total tokens.
- **Recent Turns** lists the latest questions in order.

For deeper analysis, load `turns.jsonl` into a script or spreadsheet and group by `git.lastGit.shortHead`, `status`, `toolUsage.tools` or question text.
