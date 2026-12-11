import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

// The category pages read many settings; this test is about the dialog frame only.
vi.mock('../../src/components/common/settings/GeneralSettings', () => ({ GeneralSettings: () => <input aria-label="General field" /> }));
vi.mock('../../src/components/common/settings/ShortcutsSettings', () => ({ ShortcutsSettings: () => <div>Shortcuts page</div> }));

import { SettingsDialog } from '../../src/components/common/SettingsDialog';
import { useSettingsStore } from '../../src/stores/settingsStore';

const mockedUseSettingsStore = useSettingsStore as unknown as Mock;
const setYouTubeApiKey = vi.fn();

describe('SettingsDialog keyboard', () => {
  beforeEach(() => {
    setYouTubeApiKey.mockReset();
    mockedUseSettingsStore.mockImplementation((selector: (state: object) => unknown) => selector({
      settingsInitialCategory: 'general',
      youtubeApiKey: '',
      setYouTubeApiKey,
    }));
  });

  // Live test 3.9.0 (EN and DE): Escape left the dialog open.
  it('closes with Escape like Cancel, without saving', () => {
    const onClose = vi.fn();
    render(<SettingsDialog onClose={onClose} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(setYouTubeApiKey).not.toHaveBeenCalled();
  });

  it('closes with Escape while a field inside it has focus', () => {
    const onClose = vi.fn();
    render(<SettingsDialog onClose={onClose} />);
    const field = screen.getByLabelText('General field');
    field.focus();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('leaves an Escape that a control inside already handled to that control', () => {
    const onClose = vi.fn();
    render(<SettingsDialog onClose={onClose} />);
    const field = screen.getByLabelText('General field');
    field.addEventListener('keydown', event => event.preventDefault());
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('is a labelled modal dialog that takes keyboard focus when it opens', () => {
    render(<SettingsDialog onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: 'Preferences' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(dialog);
  });
});
