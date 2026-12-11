import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { CommittedNumberInput } from '../../src/components/common/CommittedNumberInput';
import { ensureMasterAudioState } from '../../src/stores/timeline/tracks/trackAudioState';

afterEach(cleanup);

/** Wires the field to the real master-audio clamp, as the Master popover and the Properties master tab do. */
function TargetLufsField({ initial, onValue }: { initial: number | undefined; onValue: (value: number | undefined) => void }) {
  const [state, setState] = useState(() => ensureMasterAudioState(undefined, { targetLufs: initial }));
  const set = (targetLufs: number | undefined) => {
    const next = ensureMasterAudioState(state, { targetLufs });
    setState(next);
    onValue(next.targetLufs);
  };
  return (
    <CommittedNumberInput
      aria-label="Target LUFS"
      min={-36}
      max={-5}
      step="0.5"
      placeholder="Off"
      value={state.targetLufs}
      onCommit={set}
      onClear={() => set(undefined)}
    />
  );
}

describe('CommittedNumberInput (A23 Target LUFS typing, A2 no fake target)', () => {
  it('keeps a typed -16 instead of clamping the lone minus sign', async () => {
    const onValue = vi.fn();
    render(<TargetLufsField initial={-14} onValue={onValue} />);
    const user = userEvent.setup();
    const input = screen.getByRole('spinbutton', { name: 'Target LUFS' });
    await user.tripleClick(input);
    await user.keyboard('-16');
    await user.tab();
    expect(input).toHaveValue(-16);
    expect(onValue).toHaveBeenLastCalledWith(-16);
  });

  it('clamps an out-of-range number on Enter and shows the clamped value', async () => {
    const onValue = vi.fn();
    render(<TargetLufsField initial={-14} onValue={onValue} />);
    const user = userEvent.setup();
    const input = screen.getByRole('spinbutton', { name: 'Target LUFS' });
    await user.tripleClick(input);
    await user.keyboard('-50{Enter}');
    expect(onValue).toHaveBeenLastCalledWith(-36);
    expect(input).toHaveValue(-36);
  });

  it('shows no target when none is set and clears the target when emptied', async () => {
    const onValue = vi.fn();
    render(<TargetLufsField initial={undefined} onValue={onValue} />);
    const user = userEvent.setup();
    const input = screen.getByRole('spinbutton', { name: 'Target LUFS' });
    expect(input).toHaveValue(null);
    expect(input).toHaveAttribute('placeholder', 'Off');
    await user.click(input);
    await user.keyboard('-23');
    await user.tab();
    expect(onValue).toHaveBeenLastCalledWith(-23);
    await user.tripleClick(input);
    await user.keyboard('{Backspace}');
    await user.tab();
    expect(onValue).toHaveBeenLastCalledWith(undefined);
    expect(input).toHaveValue(null);
  });

  it('restores the value from before the edit on Escape', async () => {
    const onValue = vi.fn();
    render(<TargetLufsField initial={-14} onValue={onValue} />);
    const user = userEvent.setup();
    const input = screen.getByRole('spinbutton', { name: 'Target LUFS' });
    await user.tripleClick(input);
    await user.keyboard('-9{Escape}');
    expect(onValue).toHaveBeenLastCalledWith(-14);
    expect(input).toHaveValue(-14);
    await user.tripleClick(input);
    await user.keyboard('{Backspace}{Escape}');
    expect(input).toHaveValue(-14);
  });

  it('keeps a value confirmed with Enter when Escape follows (review)', async () => {
    const onValue = vi.fn();
    render(<TargetLufsField initial={-14} onValue={onValue} />);
    const user = userEvent.setup();
    const input = screen.getByRole('spinbutton', { name: 'Target LUFS' });
    await user.tripleClick(input);
    await user.keyboard('-18{Enter}{Escape}');
    expect(onValue).toHaveBeenLastCalledWith(-18);
    expect(input).toHaveValue(-18);
  });
});
