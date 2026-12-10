import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useBottomSpace } from '../../src/hooks/useBottomSpace';

afterEach(cleanup);

function Bar() {
  return <nav ref={useBottomSpace('--test-bar-space')} />;
}

it('keeps the height of a bottom bar in a document variable while it is there', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 36.4 } as DOMRect);
  const { unmount } = render(<Bar />);
  expect(document.documentElement.style.getPropertyValue('--test-bar-space')).toBe('37px');
  unmount();
  expect(document.documentElement.style.getPropertyValue('--test-bar-space')).toBe('');
  vi.restoreAllMocks();
});
