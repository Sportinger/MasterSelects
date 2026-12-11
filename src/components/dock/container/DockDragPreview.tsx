import type { DockDragState } from '../../../types/dock';
import { t } from '../../../i18n';

interface DockDragPreviewProps {
  dragState: DockDragState;
}

export function DockDragPreview({ dragState }: DockDragPreviewProps) {
  if (!dragState.isDragging || !dragState.draggedPanel) return null;

  return (
    <div
      className="dock-drag-preview"
      style={{
        left: dragState.currentPos.x - dragState.dragOffset.x,
        top: dragState.currentPos.y - dragState.dragOffset.y,
      }}
    >
      {t(dragState.draggedPanel.title)}
    </div>
  );
}
