import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { EditMenu } from '../../src/components/common/toolbar/EditMenu';
import { useTimelineStore } from '../../src/stores/timeline';

const initial = useTimelineStore.getState();
afterEach(() => useTimelineStore.setState(initial, true));

function openEdit() {
  const closeMenu = vi.fn();
  const applyHistoryOperation = vi.fn();
  render(<EditMenu
    history={{ canUndo: true, canRedo: false, applyHistoryOperation }}
    closeMenu={closeMenu}
    onMenuClick={vi.fn()}
    onMenuHover={vi.fn()}
    onOpenSettings={vi.fn()}
    openMenu="edit"
  />);
  return { closeMenu, applyHistoryOperation };
}

it('uses editor history and disables unavailable commands', () => {
  const { closeMenu, applyHistoryOperation } = openEdit();
  expect(screen.getByText('Redo').closest('button')).toBeDisabled();
  expect(screen.getByText('Cut').closest('button')).toBeDisabled();
  fireEvent.click(screen.getByText('Undo'));
  expect(applyHistoryOperation).toHaveBeenCalledWith('undo');
  expect(closeMenu).toHaveBeenCalledOnce();
});

it('selects only unlocked clips and preserves clips if a cut cannot copy them', () => {
  const selectClips = vi.fn();
  const applyTimelineEditOperation = vi.fn();
  useTimelineStore.setState({
    clips: [{ id: 'a', trackId: 'v' }, { id: 'b', trackId: 'locked' }] as typeof initial.clips,
    tracks: [{ id: 'v' }, { id: 'locked', locked: true }] as typeof initial.tracks,
    selectedClipIds: new Set(['a']),
    copyClips: vi.fn(),
    selectClips,
    applyTimelineEditOperation,
  });
  openEdit();
  fireEvent.click(screen.getByText('Select All Clips'));
  expect(selectClips).toHaveBeenCalledWith(['a']);
  fireEvent.click(screen.getByText('Cut'));
  expect(applyTimelineEditOperation).not.toHaveBeenCalled();
});
