import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ExportStorageNotice } from '../../src/components/export/ExportStorageNotice';

it('shows the storage shortfall in a few words with the numbers bold', () => {
  render(<ExportStorageNotice shortfall={{ estimatedBytes: 23.8 * 1024 ** 3, freeBytes: 10 * 1024 ** 3, maxVideoBitrate: 15_500_000 }} />);
  const notice = screen.getByTestId('export-storage-notice');
  expect([...notice.querySelectorAll('strong')].map(node => node.textContent)).toEqual(['23.8 GB', '10.0 GB', '15.5 Mbps']);
  expect(notice.textContent!.length).toBeLessThan(80);
});
