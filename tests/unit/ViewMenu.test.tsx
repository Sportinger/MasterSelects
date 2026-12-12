import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ViewMenu } from '../../src/components/common/toolbar/ViewMenu';

it('groups live panels together and keeps their visibility and actions independent', () => {
  const toggle = vi.fn();
  render(
    <ViewMenu
      openMenu="view"
      activeSavedLayout={null}
      activeSavedLayoutId={null}
      activeSavedLayoutProtected={false}
      canEditFactoryDockLayouts={false}
      defaultSavedLayoutId={null}
      sortedSavedLayouts={[]}
      isPanelTypeVisible={type => type === 'stream-chat'}
      onMenuClick={vi.fn()}
      onMenuHover={vi.fn()}
      onLoadDefaultLayout={vi.fn()}
      onLoadSavedLayout={vi.fn()}
      onSaveCurrentLayout={vi.fn()}
      onSaveCurrentNamedLayout={vi.fn()}
      onSaveNamedLayout={vi.fn()}
      onSetDefaultSavedLayout={vi.fn()}
      onToggleFavoriteSavedLayout={vi.fn()}
      onToggleViewPanelType={toggle}
    />,
  );

  const live = within(screen.getByText('Live').parentElement!);
  expect(live.getByRole('button', { name: 'Stream Chat', pressed: true })).toBeEnabled();
  expect(live.queryByText('Timeline')).toBeNull();
  fireEvent.click(live.getByRole('button', { name: 'Stream Analytics', pressed: false }));
  expect(toggle).toHaveBeenCalledWith('stream-analytics');
});
