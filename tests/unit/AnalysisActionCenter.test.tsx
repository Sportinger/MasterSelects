import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AnalysisActionCenter } from '../../src/components/panels/properties/AnalysisActionCenter';
import { TranscribeBlockedNotice } from '../../src/components/panels/properties/TranscribeBlockedNotice';

describe('AnalysisActionCenter', () => {
  it('keeps global actions compact and channel actions as pills', () => {
    render(
      <AnalysisActionCenter
        actions={[
          { id: 'focus', title: 'Focus & Motion', detail: 'Sampled metrics', state: 'ready', statusText: 'Ready', onRun: vi.fn() },
          { id: 'faces', title: 'Faces', detail: 'Grouped people', state: 'none', statusText: 'Not analyzed', onRun: vi.fn() },
          { id: 'cuts', title: 'Scene Cuts', detail: '160×90 scan', state: 'error', statusText: 'Retry scan', onRun: vi.fn() },
        ]}
        onAnalyzeAll={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Analyze all' })).toBeInTheDocument();
    const pills = document.querySelectorAll('.analysis-action-pill');
    expect(pills).toHaveLength(3);

    // Clear analysis lives behind the settings toggle, not in the main bar.
    expect(screen.queryByRole('button', { name: 'Clear analysis' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Analysis settings' }));
    expect(screen.getByRole('button', { name: 'Clear analysis' })).toBeInTheDocument();
  });

  it('says in place why a hosted transcription did not start, with both ways forward', () => {
    const onGetCredits = vi.fn();
    const onUseLocalWhisper = vi.fn();
    const onDismiss = vi.fn();
    render(
      <AnalysisActionCenter
        actions={[{ id: 'transcript', title: 'Transcribe (Best Quality)', detail: 'Timed words', state: 'none', statusText: 'Not transcribed', onRun: vi.fn() }]}
        notice={<TranscribeBlockedNotice reason="No MasterSelects credits left for Best Quality."
          onGetCredits={onGetCredits} onUseLocalWhisper={onUseLocalWhisper} onDismiss={onDismiss} />}
        onAnalyzeAll={vi.fn()}
        onClearAll={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /Transcribe \(Best Quality\)/ })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('No MasterSelects credits left');
    fireEvent.click(screen.getByRole('button', { name: 'Use Local Whisper' }));
    fireEvent.click(screen.getByRole('button', { name: 'Get credits' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onUseLocalWhisper).toHaveBeenCalledOnce();
    expect(onGetCredits).toHaveBeenCalledOnce();
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
