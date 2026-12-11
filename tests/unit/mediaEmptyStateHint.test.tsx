import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MediaNoMediaEmptyState } from '../../src/components/panels/media/panel/MediaNoMediaEmptyState';

afterEach(cleanup);

describe('empty Media panel hint (M16)', () => {
  it('points at the right-click Import Media entry, not the header button desktop hides', () => {
    render(<MediaNoMediaEmptyState onContextMenu={() => undefined} />);
    const hint = screen.getByText(/Drag & drop files or folders here/).textContent ?? '';
    expect(hint).not.toMatch(/click Import\b/);
    expect(hint).toMatch(/right-click for Import Media/);
    // The header button stays hidden outside coarse pointers; the hint must not depend on it.
    const css = readFileSync('src/components/panels/MediaPanel.css', 'utf8');
    expect(css).toMatch(/\.media-panel-header \.media-panel-import-button,[\s\S]*?display: none;/);
    const menu = readFileSync('src/components/panels/media/context/MediaContextActionsMenu.tsx', 'utf8');
    expect(menu).toContain('Import Media...');
  });
});
