import { describe, expect, it } from 'vitest';
import { STATES, buildLedger, buildSinceView, classifyGroup, parseOptions, versionNumber } from '../../scripts/prod-error-ledger.mjs';

const seen = (version: string, people = 1) => [{ version, people, last: '2026-11-01T00:00:00Z' }];

// On 2026-11-02, 381 of 498 groups had no status and 17 "fixed" groups were in no release, so every
// agent had to find out again what was already handled.
describe('production error ledger', () => {
  it('compares versions as numbers', () => {
    expect(versionNumber('3.10.0')).toBeGreaterThan(versionNumber('3.9.9'));
    expect(versionNumber(null)).toBe(0);
  });

  it('shows a group without a status as work to do', () => {
    expect(classifyGroup(null, seen('3.4.3'), null)).toBe(STATES.UNMARKED);
  });

  it('keeps open states and ignored groups apart', () => {
    expect(classifyGroup({ status: 'investigating' }, seen('3.4.3'), null)).toBe(STATES.OPEN);
    expect(classifyGroup({ status: 'requested' }, seen('3.4.3'), null)).toBe(STATES.OPEN);
    expect(classifyGroup({ status: 'ignored' }, seen('3.4.3'), null)).toBe(STATES.IGNORED);
  });

  it('does not call a fix released while its commit is in no release', () => {
    expect(classifyGroup({ status: 'fixed', revision: 'abc1234' }, seen('3.4.3'), { version: null })).toBe(STATES.UNRELEASED);
  });

  it('confirms a fix only while the error stays away from versions containing it', () => {
    const fixed = { status: 'fixed', revision: 'abc1234' };
    expect(classifyGroup(fixed, seen('3.4.2'), { version: '3.4.3' })).toBe(STATES.FIXED);
    expect(classifyGroup(fixed, seen('3.4.3'), { version: '3.4.3' })).toBe(STATES.RETURNED);
    expect(classifyGroup(fixed, seen('3.4.3', 0), { version: '3.4.3' }), 'crawlers alone do not reopen it').toBe(STATES.FIXED);
  });

  it('watches a group closed because it stopped happening, but not browser noise', () => {
    const at = Date.parse('2026-11-02T00:00:00Z');
    const later = [{ version: '3.5.0', people: 1, last: '2026-11-05T00:00:00Z' }];
    expect(classifyGroup({ status: 'ignored', at, note: 'Not seen since 3.1.8' }, seen('3.1.8'), null)).toBe(STATES.IGNORED);
    expect(classifyGroup({ status: 'ignored', at, note: 'Not seen since 3.1.8' }, later, null)).toBe(STATES.RETURNED);
    expect(classifyGroup({ status: 'ignored', at, note: 'Injected by an in-app browser' }, later, null)).toBe(STATES.IGNORED);
  });

  it('joins telemetry with the status of the owner, then of the repair loop', () => {
    const ledger = buildLedger({
      versions: [
        { fp: 'aaaa', version: '3.4.3', sessions: 5, automated: 2, last: '2026-11-02T00:00:00Z' },
        { fp: 'aaaa', version: '3.4.2', sessions: 1, automated: 0, last: '2026-10-30T00:00:00Z' },
        { fp: 'bbbb', version: '3.4.3', sessions: 1, automated: 1, last: '2026-11-01T00:00:00Z' },
      ],
      messages: new Map([['aaaa', 'Some  failure']]),
      statuses: { 'issue:aaaa': { status: 'ignored', note: 'browser script' } },
      loopStatuses: { aaaa: { status: 'fixed' }, bbbb: { status: 'ignored' } },
      releases: [],
    });
    expect(ledger.find((group: { fingerprint: string }) => group.fingerprint === 'aaaa')).toMatchObject({
      state: STATES.IGNORED, people: 4, lastVersion: '3.4.3', lastSeen: '2026-11-02T00:00:00Z', note: 'browser script', message: 'Some failure',
    });
    expect(ledger.find((group: { fingerprint: string }) => group.fingerprint === 'bbbb')).toMatchObject({ state: STATES.IGNORED, people: 0 });
  });

  // On 2026-12-08 a group read "124 people came back" although 14 had hit it since its fix.
  it('counts the people since the fix apart from all versions', () => {
    const [group] = buildLedger({
      versions: [
        { fp: 'cccc', version: '0.0.1', sessions: 110, automated: 0, last: '2026-10-01T00:00:00Z' },
        { fp: 'cccc', version: '99.0.0', sessions: 20, automated: 6, last: '2026-12-01T00:00:00Z' },
      ],
      messages: new Map(), statuses: { 'issue:cccc': { status: 'fixed', revision: 'HEAD' } }, loopStatuses: {},
      releases: [{ commit: 'HEAD', version: '98.0.0' }],
    });
    expect(group).toMatchObject({ state: STATES.RETURNED, people: 124, peopleSinceFix: 14 });
  });

  it('reads a version or an ISO time and refuses anything else', () => {
    expect(parseOptions(['--since', '3.5.0', '--hide', 'ignored,environment'])).toMatchObject({ since: { version: '3.5.0' }, hide: ['ignored', 'environment'] });
    expect(parseOptions(['--since', '2026-12-08T22:15Z', '--json'])).toMatchObject({ since: { time: '2026-12-08T22:15:00.000Z' }, json: true });
    expect(() => parseOptions(['--since'])).toThrow('--since needs');
    expect(() => parseOptions(['--since', 'yesterday'])).toThrow('--since needs');
    expect(() => parseOptions(['--since', '3.5.0', '--hide', 'fixed'])).toThrow('--hide takes');
    expect(() => parseOptions(['--hide', 'ignored'])).toThrow('belongs to --since');
    expect(() => parseOptions(['--sinse', '3.5.0'])).toThrow('Unknown option');
  });

  it('splits a window into new and known groups and counts only inside it', () => {
    const startedAt = '2026-12-08T22:15:00.000Z';
    const group = (fingerprint: string, state: string, statusAt: number | null = null) => ({ fingerprint, state, statusAt, people: 100 });
    const row = (fp: string, people: number, before: number, category = 'product') => ({ fp, people, sessions: people, automated: 0, before, category, last: '2026-12-08T23:00:00.000Z' });
    const ledger = [
      group('new', STATES.UNMARKED), group('old', STATES.OPEN), group('quiet', STATES.OPEN),
      // Its old reports are deleted, its status is not.
      group('expired', STATES.IGNORED, Date.parse('2026-10-01')),
      group('marked-today', STATES.OPEN, Date.parse('2026-12-08T23:30:00Z')), group('driver', STATES.UNMARKED),
    ];
    const window = { startedAt, rows: [row('new', 1, 0), row('old', 3, 7), row('expired', 2, 0), row('marked-today', 2, 0), row('driver', 1, 4, 'unsupported')] };
    const ids = (rows: Array<{ fingerprint: string }>) => rows.map(entry => entry.fingerprint);

    const view = buildSinceView(ledger, window);
    expect(ids(view.fresh)).toEqual(['marked-today', 'new']);
    expect(ids(view.known)).toEqual(['old', 'expired', 'driver']);
    expect(view.known[0].since.people).toBe(3);

    const hidden = buildSinceView(ledger, window, ['ignored', 'environment']);
    expect(ids(hidden.known)).toEqual(['old']);
    expect(hidden.hidden).toBe(2);
  });
});
