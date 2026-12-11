import type { CSSProperties, RefObject } from 'react';
import { t } from '../../../i18n';

interface TimelinePlayheadOverlayProps {
  inlineStyle: CSSProperties | undefined;
  onMouseDown: (event: React.MouseEvent<HTMLDivElement>) => void;
  playheadRef: RefObject<HTMLDivElement | null>;
  show: boolean;
  switchMotionClass: string;
}

export function TimelinePlayheadOverlay({
  inlineStyle,
  onMouseDown,
  playheadRef,
  show,
  switchMotionClass,
}: TimelinePlayheadOverlayProps) {
  if (!show) return null;

  return (
    <div
      ref={playheadRef}
      className={`playhead ${switchMotionClass}`}
      data-ai-id="timeline-playhead"
      aria-label={t('Timeline playhead')}
      style={inlineStyle}
      onMouseDown={onMouseDown}
      onPointerDown={(event) => {
        if (event.pointerType === 'mouse' || event.button !== 0) return;
        onMouseDown(event);
      }}
    >
      <div className="playhead-head" />
      <div className="playhead-line" />
    </div>
  );
}
