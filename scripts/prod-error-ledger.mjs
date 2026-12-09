#!/usr/bin/env node
// The state of every production error group, so no agent has to find out again what was already
// handled. It joins three sources and changes nothing:
//   - production telemetry (D1 app_diagnostic_events, read-only, needs CLOUDFLARE_API_TOKEN),
//   - the shared status on the operations host (ssh fassandra.de, written with status-cli.mjs),
//   - git: is the commit of a "fixed" status part of a release, and did the error come back after it?
//
//   node scripts/prod-error-ledger.mjs            what needs attention
//   node scripts/prod-error-ledger.mjs --all      every group
//   node scripts/prod-error-ledger.mjs --json     machine-readable
//   node scripts/prod-error-ledger.mjs --since 3.5.0 [--hide ignored,environment]
//                                                 only what was seen since a version or an ISO time
//
// Run `git fetch origin` first: releases are read from origin/master.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
// The dashboard's own condition; Node 24 (package.json engines) runs the TypeScript file directly.
import { automatedDiagnosticTrafficSql, reportOnlyCspDiagnosticSql } from '../functions/lib/diagnosticTraffic.ts';

const STATUS_PATH = '/var/lib/masterselects-aws-control/status.json';
const CATEGORY_MODULE = '/home/admin/masterselects-social/current/repair/issue-category.mjs';
const OVERVIEW_PATH = '/var/lib/masterselects-aws-public/overview.json';

/** Note of a group closed only because it stopped happening: unlike browser noise, its return means work. */
export const WATCHED_NOTE_PREFIX = 'Not seen since';

/** Order of the report: what needs someone first. */
export const STATES = Object.freeze({
  RETURNED: 'came back',
  UNMARKED: 'no status yet',
  OPEN: 'open',
  UNRELEASED: 'fixed, not released',
  FIXED: 'fixed and released',
  IGNORED: 'ignored',
});
const ATTENTION = [STATES.RETURNED, STATES.UNMARKED, STATES.OPEN, STATES.UNRELEASED];

export function versionNumber(version) {
  const [major = 0, minor = 0, patch = 0] = String(version ?? '').split('.').map(part => Number(part) || 0);
  return major * 1e6 + minor * 1e3 + patch;
}

/**
 * The state of one group. `versions` holds its sessions per app version, without automated ones; `fix` is
 * where the status commit landed: null without a status commit, { version: null } when it is in no release.
 */
export function classifyGroup(status, versions, fix) {
  const kind = status?.status;
  if (!kind) return STATES.UNMARKED;
  if (kind === 'ignored') {
    const watched = status.note?.startsWith(WATCHED_NOTE_PREFIX) && versions.some(entry => entry.people > 0 && Date.parse(entry.last) > status.at);
    return watched ? STATES.RETURNED : STATES.IGNORED;
  }
  if (kind !== 'fixed') return STATES.OPEN;
  if (!fix?.version) return STATES.UNRELEASED;
  const after = versions.filter(entry => entry.people > 0 && versionNumber(entry.version) >= versionNumber(fix.version));
  return after.length > 0 ? STATES.RETURNED : STATES.FIXED;
}

function git(...args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function readReleases() {
  const log = git('log', 'origin/master', '--format=%h', '-G', 'APP_VERSION = ', '--', 'src/version.ts') ?? '';
  return log.split('\n').filter(Boolean).map((commit) => {
    const version = /APP_VERSION = '([^']+)'/.exec(git('show', `${commit}:src/version.ts`) ?? '')?.[1] ?? null;
    return { commit, version };
  }).filter(release => release.version).reverse();
}

function locateFix(revision, releases, cache) {
  if (!revision) return null;
  if (cache.has(revision)) return cache.get(revision);
  const known = git('rev-parse', '--verify', `${revision}^{commit}`);
  const contains = commit => git('merge-base', '--is-ancestor', revision, commit) !== null;
  const release = known ? releases.find(entry => contains(entry.commit)) : undefined;
  const fix = { version: release?.version ?? null, known: Boolean(known) };
  cache.set(revision, fix);
  return fix;
}

function readRemoteJson(path) {
  return JSON.parse(execFileSync('ssh', ['fassandra.de', `cat ${path}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
}

function databaseId() {
  const id = /database_name = "masterselects"\s*\ndatabase_id = "([0-9a-f-]+)"/.exec(readFileSync('wrangler.toml', 'utf8'))?.[1];
  if (!id) throw new Error('wrangler.toml names no masterselects database');
  return id;
}

/** A version (what ran on it or a later one) or an ISO time (what the server received since then). */
export function parseSince(value) {
  if (/^\d+\.\d+(\.\d+)?$/.test(value ?? '')) return { version: value };
  const time = /^\d{4}-\d{2}-\d{2}/.test(value ?? '') ? Date.parse(value) : NaN;
  if (Number.isNaN(time)) throw new Error(`--since needs a version (3.5.0) or an ISO time (2026-12-08T22:15Z), not "${value ?? ''}"`);
  return { time: new Date(time).toISOString() };
}

const HIDEABLE = ['ignored', 'environment'];

export function parseOptions(argv) {
  const flags = new Set();
  const values = {};
  for (let index = 0; index < argv.length; index += 1) {
    const name = argv[index];
    if (name === '--since' || name === '--hide') values[name.slice(2)] = argv[index += 1] ?? '';
    else if (name === '--all' || name === '--json') flags.add(name);
    else throw new Error(`Unknown option ${name}`);
  }
  const hide = values.hide === undefined ? [] : values.hide.split(',');
  const unknown = hide.find(entry => !HIDEABLE.includes(entry));
  if (unknown !== undefined) throw new Error(`--hide takes ${HIDEABLE.join(' and ')}, not "${unknown}"`);
  if (hide.length > 0 && values.since === undefined) throw new Error('--hide belongs to --since');
  return { all: flags.has('--all'), json: flags.has('--json'), since: values.since === undefined ? null : parseSince(values.since), hide };
}

async function openTelemetry() {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!token) throw new Error('CLOUDFLARE_API_TOKEN is not set');
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const accounts = await (await fetch('https://api.cloudflare.com/client/v4/accounts', { headers })).json();
  const url = `https://api.cloudflare.com/client/v4/accounts/${accounts.result[0].id}/d1/database/${databaseId()}/query`;
  const query = async (sql) => {
    const body = await (await fetch(url, { method: 'POST', headers, body: JSON.stringify({ sql }) })).json();
    if (!body.success) throw new Error(`D1 query failed: ${JSON.stringify(body.errors)}`);
    return body.result[0].results;
  };
  return query;
}

/** Rows the server wrote (functions/lib/serverFunctionDiagnostics.ts): no session or device, so they count as occurrences. */
const SERVER_ROW_SQL = "COALESCE(component, '') = 'pages-function'";

export async function queryTelemetry(query) {
  const [versions, messages] = await Promise.all([
    query(`SELECT fingerprint fp, app_version version, count(distinct session_id) sessions,
      count(distinct CASE WHEN ${automatedDiagnosticTrafficSql} THEN session_id END) automated, max(occurred_at) last,
      max(${SERVER_ROW_SQL}) server, count(*) occurrences
      FROM app_diagnostic_events WHERE kind='client_runtime' AND fingerprint IS NOT NULL GROUP BY 1,2`),
    query(`SELECT fingerprint fp, substr(max(message),1,160) message FROM app_diagnostic_events
      WHERE kind='client_runtime' AND fingerprint IS NOT NULL GROUP BY 1`),
  ]);
  return { versions, messages: new Map(messages.map(row => [row.fp, row.message])) };
}

/**
 * Counts per group inside the window. People are distinct tab sessions: reports carry no device id since 3.7.2
 * (migration 0031 clears it); rows from before that still count by device.
 * Server rows have neither: they count as occurrences and never as people.
 */
export async function querySince(query, since, categorize = readCategories) {
  // Report-only CSP observations are no runtime failures; the Stats view leaves them out the same way.
  const from = `FROM app_diagnostic_events WHERE kind='client_runtime' AND fingerprint IS NOT NULL AND NOT ${reportOnlyCspDiagnosticSql}`;
  const versions = await query(`SELECT app_version version, min(received_at) first ${from} GROUP BY 1`);
  const oldest = versions.map(row => row.first).sort()[0] ?? null;
  const matching = since.version ? versions.filter(row => versionNumber(row.version) >= versionNumber(since.version)) : [];
  const startedAt = since.time ?? matching.map(row => row.first).sort()[0] ?? null;
  if (!startedAt) return { startedAt, oldest, rows: [] };
  const literal = value => `'${String(value).replaceAll("'", "''")}'`;
  const inside = since.time ? `received_at >= ${literal(since.time)}` : `COALESCE(app_version IN (${matching.map(row => literal(row.version)).join(',')}), 0)`;
  const person = `CASE WHEN ${SERVER_ROW_SQL} THEN NULL ELSE COALESCE(device_id, session_id, id) END`;
  const rows = await query(`SELECT fp, count(distinct CASE WHEN inside AND NOT automated THEN person END) people,
    count(distinct CASE WHEN inside AND NOT automated THEN session_id END) sessions,
    count(distinct CASE WHEN inside AND automated THEN person END) automated,
    sum(inside AND server) occurrences, max(server) server,
    sum(NOT inside) before, max(CASE WHEN inside THEN received_at END) last
    FROM (SELECT fingerprint fp, ${person} person, session_id, received_at, ${inside} inside, ${automatedDiagnosticTrafficSql} automated,
      ${SERVER_ROW_SQL} server ${from})
    GROUP BY fp HAVING sum(inside) > 0`);
  // SQLite takes the bare columns from the row that holds the maximum: the latest report of the group.
  const details = await query(`SELECT fingerprint fp, message, stage, failure_code failureCode, max(received_at) latest ${from} GROUP BY 1`);
  const categories = categorize(details.filter(detail => rows.some(row => row.fp === detail.fp)));
  return { startedAt, oldest, rows: rows.map(row => ({ ...row, category: categories[row.fp] })) };
}

/** The operations host owns the category rules; asking it keeps one definition. */
function readCategories(groups) {
  const code = `import { issueCategory } from '${CATEGORY_MODULE}'; let input = ''; for await (const part of process.stdin) input += part;`
    + ' console.log(JSON.stringify(Object.fromEntries(JSON.parse(input).map(group => [group.fp, issueCategory(group)]))));';
  return JSON.parse(execFileSync('ssh', ['fassandra.de', `node --input-type=module -e ${JSON.stringify(code)}`], {
    encoding: 'utf8', input: JSON.stringify(groups), maxBuffer: 64 * 1024 * 1024,
  }));
}

/**
 * The ledger narrowed to a window. A group is known when it was reported outside the window or had a status
 * before it began: old reports are deleted after a while, their status stays.
 */
export function buildSinceView(ledger, { startedAt, rows }, hide = []) {
  const groups = new Map(ledger.map(group => [group.fingerprint, group]));
  const all = rows.map((row) => {
    const group = groups.get(row.fp);
    const known = row.before > 0 || (group?.statusAt != null && group.statusAt < Date.parse(startedAt));
    return { ...group, fingerprint: row.fp, category: row.category, known, server: Boolean(row.server),
      since: { people: row.people, sessions: row.sessions, automated: row.automated, occurrences: row.occurrences ?? 0, last: row.last } };
  }).sort((a, b) => b.since.people - a.since.people || b.since.occurrences - a.since.occurrences || b.since.last.localeCompare(a.since.last));
  const hiddenBy = group => (hide.includes('ignored') && group.state === STATES.IGNORED)
    || (hide.includes('environment') && group.category !== 'product');
  const shown = all.filter(group => !hiddenBy(group));
  return { fresh: shown.filter(group => !group.known), known: shown.filter(group => group.known), hidden: all.length - shown.length };
}

function printSince(since, window, view) {
  const label = since.version ? `${since.version} or later` : `since ${since.time}`;
  if (!window.startedAt) {
    console.log(`No reports from ${label}.`);
    return;
  }
  console.log(`Reports ${since.version ? `from ${label} (first one ${window.startedAt})` : label}. new: ${view.fresh.length} | known before: ${view.known.length} | hidden: ${view.hidden}`);
  if (since.time && window.oldest > since.time) console.log(`The telemetry only goes back to ${window.oldest}.`);
  for (const [title, all] of [['new', view.fresh], ['known before', view.known]]) {
    for (const [suffix, rows] of [['', all.filter(row => !row.server)], [', server functions', all.filter(row => row.server)]]) {
      if (rows.length === 0) continue;
      console.log(`\n== ${title}${suffix} (${rows.length})`);
      for (const row of rows) {
        const { people, sessions, automated, occurrences, last } = row.since;
        const reach = row.server ? `${occurrences} occurrences` : `${people} people in ${sessions} sessions${automated ? ` + ${automated} automated` : ''}`;
        console.log(`${row.fingerprint.slice(0, 12)} | ${reach} | ${last.slice(0, 16)} | ${row.state}, ${row.category} | ${(row.message ?? '').slice(0, 110)}`);
      }
    }
  }
}

export function buildLedger({ versions, messages, statuses, loopStatuses, releases }) {
  const fixes = new Map();
  const groups = new Map();
  for (const row of versions) {
    const group = groups.get(row.fp) ?? { fingerprint: row.fp, versions: [], server: false };
    // A server group has no people: its occurrences decide whether it was seen (classifyGroup reads `people`).
    const server = Boolean(row.server);
    group.server ||= server;
    group.versions.push({ version: row.version, people: server ? row.occurrences : row.sessions - row.automated,
      automated: server ? 0 : row.automated, last: row.last });
    groups.set(row.fp, group);
  }
  return [...groups.values()].map((group) => {
    const status = statuses[`issue:${group.fingerprint}`] ?? loopStatuses[group.fingerprint] ?? null;
    const fix = locateFix(status?.revision, releases, fixes);
    const newest = group.versions.reduce((best, entry) => versionNumber(entry.version) > versionNumber(best.version) ? entry : best);
    return {
      fingerprint: group.fingerprint,
      server: group.server,
      state: classifyGroup(status, group.versions, fix),
      people: group.versions.reduce((sum, entry) => sum + entry.people, 0),
      automated: group.versions.reduce((sum, entry) => sum + entry.automated, 0),
      // The total adds up every version; whether a fix held shows only here.
      peopleSinceFix: fix?.version ? group.versions.filter(entry => versionNumber(entry.version) >= versionNumber(fix.version))
        .reduce((sum, entry) => sum + entry.people, 0) : null,
      lastSeen: group.versions.map(entry => entry.last).sort().at(-1),
      lastVersion: newest.version,
      revision: status?.revision ?? null,
      fixedIn: fix?.version ?? null,
      note: status?.note ?? null,
      statusAt: status?.at ?? null,
      message: (messages.get(group.fingerprint) ?? '').replace(/\s+/g, ' '),
    };
  });
}

async function main() {
  const options = parseOptions(process.argv.slice(2));
  const query = await openTelemetry();
  const { versions, messages } = await queryTelemetry(query);
  const statuses = readRemoteJson(STATUS_PATH).items ?? {};
  const loopStatuses = readRemoteJson(OVERVIEW_PATH).issueStatus ?? {};
  const ledger = buildLedger({ versions, messages, statuses, loopStatuses, releases: readReleases() });
  if (options.since) {
    const window = await querySince(query, options.since);
    const view = buildSinceView(ledger, window, options.hide);
    if (options.json) console.log(JSON.stringify({ startedAt: window.startedAt, telemetryFrom: window.oldest, ...view }, null, 2));
    else printSince(options.since, window, view);
    return;
  }
  if (options.json) {
    console.log(JSON.stringify(ledger, null, 2));
    return;
  }
  const count = state => ledger.filter(group => group.state === state).length;
  console.log(`${ledger.length} error groups. ${Object.values(STATES).map(state => `${state}: ${count(state)}`).join(' | ')}`);
  for (const state of options.all ? Object.values(STATES) : ATTENTION) {
    const inState = ledger.filter(group => group.state === state).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen) || b.people - a.people);
    // Server groups count occurrences, not people: listed apart so their numbers are not read as affected users.
    for (const [suffix, rows] of [['', inState.filter(row => !row.server)], [', server functions', inState.filter(row => row.server)]]) {
      if (rows.length === 0) continue;
      console.log(`\n== ${state}${suffix} (${rows.length})`);
      for (const row of rows) {
        const fix = row.revision ? ` ${row.revision.slice(0, 9)}${row.fixedIn ? ` in ${row.fixedIn}` : ''}` : '';
        const unit = row.server ? 'occurrences' : 'people';
        console.log(`${row.fingerprint.slice(0, 12)} | ${row.people} ${unit}${row.peopleSinceFix === null ? '' : ` (${row.peopleSinceFix} since the fix)`}${row.automated ? ` + ${row.automated} automated` : ''} | ${row.lastSeen.slice(0, 10)} on ${row.lastVersion}${fix} | ${row.message.slice(0, 110)}`);
      }
    }
  }
  console.log('\nMark a group: ssh fassandra.de node /home/admin/masterselects-social/current/repair/status-cli.mjs set <fingerprint> fixed|ignored --by <agent> [--revision <commit>] --note "<tests and platforms>"');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
