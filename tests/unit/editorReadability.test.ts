import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useTheme } from '../../src/hooks/useTheme';
import { useSettingsStore } from '../../src/stores/settingsStore';
import { useUiSettingsStore } from '../../src/stores/uiSettingsStore';

vi.unmock('../../src/stores/settingsStore');

it('keeps high readability text opposite the custom background when brightness changes', () => {
  const settings = useSettingsStore.getState();
  const ui = useUiSettingsStore.getState();
  const root = document.documentElement;
  const before = root.style.cssText;
  const theme = root.dataset.theme;
  useSettingsStore.setState({ theme: 'custom', customBrightness: 50 });
  useUiSettingsStore.setState({ highReadabilityMode: true });
  const hook = renderHook(() => useTheme());
  try {
    const text = () => root.style.getPropertyValue('--text-primary');
    const onDark = text();
    expect(onDark).toBe('#f7f9fc');
    act(() => useSettingsStore.setState({ customBrightness: 51 }));
    expect(text()).toBe('#05070a');
    act(() => useSettingsStore.setState({ customBrightness: 50 }));
    expect(text()).toBe(onDark);
    act(() => useUiSettingsStore.setState({ highReadabilityMode: false }));
    expect(text()).not.toBe(onDark);
  } finally {
    hook.unmount();
    useSettingsStore.setState(settings);
    useUiSettingsStore.setState(ui);
    root.style.cssText = before;
    if (theme === undefined) delete root.dataset.theme;
    else root.dataset.theme = theme;
  }
});
