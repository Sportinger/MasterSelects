import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResolveInspectorNumberRow } from '../../src/components/panels/properties/resolveInspector/ResolveInspectorNumberRow';
import { useMIDIStore } from '../../src/stores/midiStore';

vi.mock('../../src/components/panels/properties/LabeledValue', () => ({
  LabeledValue: () => <input aria-label="Typed value" />,
}));

afterEach(() => { cleanup(); useMIDIStore.getState().cancelLearning(); });

describe('Resolve effect rows: MIDI menu on the visible label', () => {
  it('opens Learn MIDI when the parameter name is right-clicked', () => {
    const target = { clipId: 'clip-1', property: 'effect.fx-1.level', label: 'Level', currentValue: 0.5, min: 0, max: 1 };
    render(<ResolveInspectorNumberRow label="Level" value={0.5} defaultValue={0.5} min={0} max={1} step={0.01}
      persistenceKey="effect.clip-1.fx-1.level" onChange={() => undefined} midiTarget={target} />);
    fireEvent.contextMenu(screen.getByText('Level'));
    fireEvent.click(screen.getByText('Learn MIDI'));
    const learn = useMIDIStore.getState().learnTarget;
    expect(learn?.kind).toBe('parameter');
    expect(learn && 'property' in learn ? learn.property : null).toBe('effect.fx-1.level');
  });

  it('keeps a plain label without a MIDI target', () => {
    render(<ResolveInspectorNumberRow label="Softness" value={0} defaultValue={0} min={0} max={1} step={0.01}
      persistenceKey="softness" onChange={() => undefined} />);
    fireEvent.contextMenu(screen.getByText('Softness'));
    expect(screen.queryByText('Learn MIDI')).toBeNull();
  });
});
