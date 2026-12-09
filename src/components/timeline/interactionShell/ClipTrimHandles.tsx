import type {
  CSSProperties,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import { getTrimHandleArrowDirections } from '../utils/trimHandleDirections';
import { TRIM_TOUCH_SLOP_PX, trimEdgeInwardReachPx } from '../utils/timelineNarrowClip';
import { touchIsOnControl } from '../utils/timelineTouchTarget';
import type {
  ClipInteractionShellCommandContext,
  ClipInteractionShellCommands,
  ClipInteractionShellEdge,
  ClipInteractionShellRect,
} from './types';

const TRIM_EDGES = ['left', 'right'] as const satisfies readonly ClipInteractionShellEdge[];

interface ClipTrimHandlesProps {
  context: ClipInteractionShellCommandContext;
  commands?: ClipInteractionShellCommands;
}

function TrimHandleArrows({ directions }: { directions: readonly ClipInteractionShellEdge[] }) {
  return (
    <span className="trim-handle-arrows" aria-hidden="true">
      {directions.includes('left') && <span className="trim-handle-arrow left" />}
      {directions.includes('right') && <span className="trim-handle-arrow right" />}
    </span>
  );
}

export function ClipTrimHandles({ context, commands }: ClipTrimHandlesProps) {
  const trim = context.activeModules.trim;
  if (!trim?.enabled) return null;

  return (
    <>
      {TRIM_EDGES.map((edge) => {
        const rect = context.geometry.trimHandles[edge];
        if (!rect) return null;

        const directions = getTrimHandleArrowDirections(context.clip, edge);
        const isActiveEdge = trim.activeEdges.includes(edge);

        return (
          <div
            key={edge}
            className={[
              'trim-handle',
              'shell-trim-handle',
              edge,
              `arrows-${directions.length}`,
              isActiveEdge ? 'active' : '',
            ].filter(Boolean).join(' ')}
            data-shell-trim-edge={edge}
            style={toShellHandleStyle(rect, context.geometry.clip)}
            onMouseDown={(event: ReactMouseEvent<HTMLElement>) => {
              if (event.button !== 0) return;
              event.stopPropagation();
              commands?.onTrimStart?.(event, context, edge);
            }}
            onPointerDown={(event: ReactPointerEvent<HTMLElement>) => {
              if (event.pointerType === 'mouse' || event.button !== 0) return;
              // A touch moved onto the handle from further inside the clip belongs to the row (move or trim by reach).
              if (!touchIsOnControl(event, event.currentTarget)) return;
              event.stopPropagation();
              commands?.onTrimStart?.(event, context, edge);
            }}
          >
            <TrimHandleArrows directions={directions} />
          </div>
        );
      })}
    </>
  );
}

function toShellHandleStyle(
  rect: ClipInteractionShellRect,
  clipRect: ClipInteractionShellRect,
): CSSProperties {
  // A finger's target reaches TRIM_TOUCH_SLOP_PX into the clip, but on short clips at most a third of it.
  const inwardSlop = Math.max(0, trimEdgeInwardReachPx(clipRect.width, rect.width, TRIM_TOUCH_SLOP_PX) - rect.width / 2);
  return {
    '--trim-touch-inner': `${inwardSlop}px`,
    left: rect.x - clipRect.x,
    top: rect.y - clipRect.y,
    right: 'auto',
    bottom: 'auto',
    width: rect.width,
    height: rect.height,
  } as CSSProperties;
}
