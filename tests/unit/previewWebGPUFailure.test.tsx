import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useEngineStore } from '../../src/stores/engineStore';

import { PreviewEngineFailureNotice } from '../../src/components/preview/PreviewEngineFailureNotice';

describe('PreviewEngineFailureNotice', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useEngineStore.getState().setEngineInitFailed(false);
  });

  it('renders a prominent WebGPU failure without a browser recommendation', () => {
    render(<PreviewEngineFailureNotice error="No compatible GPU adapter was found." />);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveClass('preview-webgpu-failure');
    expect(screen.getByRole('heading', { name: 'WebGPU is not working' })).toBeTruthy();
    expect(alert.textContent).toContain('No compatible GPU adapter was found.');
    expect(alert.textContent).toContain('Vulkan');
    expect(alert.textContent).not.toContain('Chrome');
    expect(alert.textContent).not.toContain('Edge');
    expect(alert.textContent).not.toContain('Firefox');
    expect(alert.textContent).not.toContain('Safari');
  });

  it('names a browser without WebGPU, offers Copy link instead of Reload and leaves out the driver help', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0');
    useEngineStore.getState().setEngineInitFailed(true, 'The preview and export need WebGPU, which this browser does not offer.', {
      setupAdvice: false, missingWebGpu: true,
    });
    render(<PreviewEngineFailureNotice error={useEngineStore.getState().engineInitError} />);
    const alert = screen.getByRole('alert');
    expect(screen.getByRole('heading', { name: 'This browser has no WebGPU' })).toBeTruthy();
    expect(alert.textContent).not.toMatch(/Vulkan|driver/);
    expect(screen.queryByRole('button', { name: 'Reload editor' })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Copy link' })); });
    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(screen.getByRole('button', { name: 'Link copied' })).toBeTruthy();
  });

  it('keeps Reload and the setup help when the interface is there but no GPU works', () => {
    useEngineStore.getState().setEngineInitFailed(true, 'No compatible GPU adapter was found.', { setupAdvice: true });
    expect(useEngineStore.getState().engineInitMissingWebGpu).toBe(false);
    render(<PreviewEngineFailureNotice error="No compatible GPU adapter was found." />);
    expect(screen.getByRole('heading', { name: 'WebGPU is not working' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload editor' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
  });
});
