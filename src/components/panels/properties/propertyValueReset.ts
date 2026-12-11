import type { MouseEvent as ReactMouseEvent } from 'react';
import { msg } from '../../../i18n';

export const PROPERTY_VALUE_RESET_TITLE = msg('Right-click to reset to default');

export function resetPropertyValueOnContextMenu(
  event: ReactMouseEvent<HTMLElement>,
  reset: () => void,
): void {
  event.preventDefault();
  event.stopPropagation();
  reset();
}
