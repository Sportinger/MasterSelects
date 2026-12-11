import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * C15: the viewer tools row lies over the bottom of the preview image across its whole width. Only its controls
 * may take the pointer; the empty space between them must pass pen and mask clicks to the preview.
 */
const css = readFileSync('src/components/preview/PreviewTransport.css', 'utf8');
const body = (selector: string) => {
  const match = new RegExp(`(?:^|\\n)${selector.replace(/[.>*]/g, m => `\\${m}`)}\\s*\\{([^}]*)\\}`).exec(css);
  return match?.[1] ?? '';
};

describe('preview viewer tools row (C15)', () => {
  it('lets clicks between its buttons through to the preview', () => {
    expect(body('.preview-transport-viewer-tools')).toMatch(/position:\s*absolute/);
    expect(body('.preview-transport-viewer-tools')).toMatch(/pointer-events:\s*none/);
    expect(body('.preview-transport-viewer-tools > *')).toMatch(/pointer-events:\s*auto/);
  });
});
