import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('../../src/services/aiTools/previewCapture', () => ({ captureStableRenderHostFrame: vi.fn() }));
vi.mock('../../src/services/aiTools/handlers/renderOnce', () => ({ ensureRenderForDiagnostics: vi.fn() }));
vi.mock('../../src/stores/timeline', () => ({ useTimelineStore: { getState: () => ({ playheadPosition: 0, setPlayheadPosition: vi.fn() }) } }));
import { colorReferenceTimeForClip, useColorReferenceStore } from '../../src/services/colorGrades/colorReference';
import { ColorReferenceOverlay } from '../../src/components/preview/colorReference/ColorReferenceOverlay';

afterEach(() => { cleanup(); useColorReferenceStore.setState({ reference: null, mode: 'wipe', split: 0.5, swapped: false, hidden: false, error: null }); });

const withReference = () => useColorReferenceStore.setState({ reference: { url: 'blob:ref', label: 'Jonas1.MXF · 92:00', time: 5520, width: 1920, height: 1080 } });

it('takes the reference at the playhead inside the clip, else at the clip middle', () => {
  expect(colorReferenceTimeForClip({ startTime: 10, duration: 20 }, 15)).toBe(15);
  expect(colorReferenceTimeForClip({ startTime: 10, duration: 20 }, 40)).toBe(20);
});

it('shows the reference left of a draggable wipe line and swaps sides', () => {
  withReference();
  const canvasRef = createRef<HTMLCanvasElement>();
  render(<><canvas ref={canvasRef} /><ColorReferenceOverlay canvasRef={canvasRef} /></>);
  const image = screen.getByAltText(/Color reference/) as HTMLImageElement;
  expect(image.style.clipPath).toBe('inset(0 calc(100% - 50.00%) 0 0)');
  act(() => useColorReferenceStore.getState().setSplit(0.25));
  expect(image.style.clipPath).toBe('inset(0 calc(100% - 25.00%) 0 0)');
  fireEvent.click(screen.getByRole('button', { name: 'Swap reference side' }));
  expect(image.style.clipPath).toBe('inset(0 0 0 25.00%)');
  expect(screen.getByRole('slider', { name: 'Reference wipe position' })).toBeTruthy();
});

it('side by side scales the live canvas into its half and restores it afterwards', () => {
  withReference();
  const canvasRef = createRef<HTMLCanvasElement>();
  render(<><canvas ref={canvasRef} /><ColorReferenceOverlay canvasRef={canvasRef} /></>);
  fireEvent.click(screen.getByRole('button', { name: 'Side by side' }));
  expect(canvasRef.current!.style.transform).toBe('translateX(25%) scale(0.5)');
  expect((screen.getByAltText(/Color reference/) as HTMLImageElement).style.width).toBe('50%');
  fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
  expect(canvasRef.current!.style.transform).toBe('');
  expect(screen.queryByAltText(/Color reference/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Remove color reference' }));
  expect(useColorReferenceStore.getState().reference).toBeNull();
});
