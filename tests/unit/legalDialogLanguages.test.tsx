// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LegalDialog } from '../../src/components/common/LegalDialog';
import { detectLegalLang } from '../../src/components/common/legal/legalLang';

describe('legal dialog languages', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('offers exactly German and English', () => {
    render(<LegalDialog onClose={vi.fn()} initialLang="de" initialPage="privacy" />);
    const options = [...(screen.getByLabelText('Language') as HTMLSelectElement).options].map(option => option.value);
    expect(options).toEqual(['de', 'en']);
  });

  it('shows the privacy policy with its date in both languages', () => {
    render(<LegalDialog onClose={vi.fn()} initialLang="de" initialPage="privacy" />);
    expect(screen.getByText('Stand: 9. Dezember 2026')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'en' } });
    expect(screen.getByText('Last updated: December 9, 2026')).toBeTruthy();
  });

  it.each([['de-DE', 'de'], ['de', 'de'], ['en-US', 'en'], ['fr-FR', 'en'], ['ja', 'en']])(
    'browser language %s opens the %s text', (language, expected) => {
      vi.stubGlobal('navigator', { language });
      expect(detectLegalLang()).toBe(expected);
    },
  );
});
