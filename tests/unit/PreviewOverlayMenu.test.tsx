import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PreviewOverlayMenu } from '../../src/components/preview/overlayMenu/PreviewOverlayMenu';
import { resolvePreviewOverlayFlags } from '../../src/services/previewOverlayCatalog';
import { usePreviewOverlayStore } from '../../src/stores/previewOverlayStore';

const trigger = document.createElement('button');

function openMenu(overrides: Partial<Parameters<typeof PreviewOverlayMenu>[0]> = {}) {
  const props = {
    anchor: { x: 10, y: 20, keyboard: false, trigger }, currentMode: 'preview' as const, enabled: true, onClose: vi.fn(),
    onEnabledChange: vi.fn(), onToggleRulers: vi.fn(), onToggleTransparency: vi.fn(),
    showRulers: false, showTransparencyGrid: false, ...overrides,
  };
  return { props, ...render(<PreviewOverlayMenu {...props} />) };
}

describe('PreviewOverlayMenu', () => {
  beforeEach(() => {
    document.body.appendChild(trigger);
    usePreviewOverlayStore.getState().resetOverlays();
  });
  afterEach(() => {
    cleanup();
    trigger.remove();
  });

  it('changes the current mode and follows the preview into another one', () => {
    const { props, rerender } = openMenu();
    fireEvent.click(screen.getByLabelText('Thirds'));
    const { overrides } = usePreviewOverlayStore.getState();
    expect(resolvePreviewOverlayFlags('preview', overrides).thirds).toBe(true);
    expect(screen.queryByLabelText('Motion path')).toBeNull();
    rerender(<PreviewOverlayMenu {...props} currentMode="edit" />);
    expect((screen.getByLabelText('Thirds') as HTMLInputElement).checked).toBe(false);
    expect(screen.getByLabelText('Motion path')).toBeTruthy();
  });

  it('closes on Escape and outside clicks, not on clicks inside or on its button', () => {
    const { props } = openMenu();
    fireEvent.pointerDown(screen.getByLabelText('Thirds'));
    fireEvent.pointerDown(trigger);
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it('moves keyboard focus into the menu and back to the button', () => {
    const { unmount } = openMenu({ anchor: { x: 0, y: 0, keyboard: true, trigger } });
    expect(document.activeElement).toBe(screen.getByLabelText('Show overlays'));
    unmount();
    expect(document.activeElement).toBe(trigger);
  });

  it('keeps keys away from the editor shortcuts', () => {
    openMenu();
    const shortcut = vi.fn();
    window.addEventListener('keydown', shortcut);
    fireEvent.keyDown(screen.getByLabelText('Thirds'), { key: ' ' });
    window.removeEventListener('keydown', shortcut);
    expect(shortcut).not.toHaveBeenCalled();
  });
});
