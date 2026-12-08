import { afterEach, describe, expect, it, vi } from 'vitest';
import { collectDiagnosticContext } from '../../src/services/diagnostics/diagnosticContext';

describe('diagnostic context', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
    for (const key of ['webdriver', 'userAgentData']) Reflect.deleteProperty(navigator, key);
  });

  it('records the page path without campaign query strings or fragments', () => {
    window.history.replaceState(null, '', '/editor?utm_source=ig&fbclid=PAZX#panel');
    const context = collectDiagnosticContext();
    expect(context.pageUrl).toBe('/editor');
    expect(JSON.stringify(context)).not.toContain('fbclid');
  });

  it('marks a browser driven by a program, also behind a normal user agent', () => {
    const define = (key: string, value: unknown) => Object.defineProperty(navigator, key, { configurable: true, value });
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Safari/605.1.15');
    define('userAgentData', { brands: [{ brand: 'Google Chrome', version: '157' }] });
    expect(collectDiagnosticContext().automation).toBeUndefined();
    define('userAgentData', { brands: [{ brand: 'HeadlessChrome', version: '138' }] });
    expect(collectDiagnosticContext().automation).toBe('headless');
    define('webdriver', true);
    expect(collectDiagnosticContext().automation).toBe('webdriver');
  });

  it('carries no source commit outside a production build', () => {
    const context = collectDiagnosticContext();
    expect(context.sourceRevision).toBeNull();
    expect(context.releaseId).toBeNull();
  });
});
