import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ToolbarShare } from '../../src/components/common/toolbar/ToolbarShare';
import { focusStableToolbarControl } from '../../src/components/common/toolbar/toolbarFocusFallback';
import { useCollabStore } from '../../src/stores/collabStore';

afterEach(() => { cleanup(); useCollabStore.setState({ available: false }); });

// The Share button looks like the save status but is not it: code and tests that look for the save status
// (focus fallback, journeys) must never find the Share button.
it('gives the Share button the shared look without the save-status class, so the focus fallback finds the save status', () => {
  useCollabStore.setState({ available: true });
  const { container } = render(
    <div className="toolbar-section">
      <ToolbarShare />
      <button type="button" className="toolbar-chip toolbar-save-status">Saved</button>
    </div>,
  );
  const share = screen.getByRole('button', { name: 'Share' });
  expect(share.classList.contains('toolbar-chip')).toBe(true);
  expect(share.classList.contains('toolbar-share')).toBe(true);
  expect(container.querySelectorAll('.toolbar-save-status')).toHaveLength(1);
  focusStableToolbarControl(container.firstElementChild!);
  expect(document.activeElement?.textContent).toBe('Saved');
});
