import { memo, useState } from 'react';

/** Below this clip height the bar would cover the clip, so it folds into its count. */
export const AUDIO_EDIT_STACK_MIN_CLIP_HEIGHT = 56;
import type { ClipAudioEditOperation } from '../../../types';

interface ClipAudioEditStackControlsProps {
  operations: readonly ClipAudioEditOperation[];
  activeCount: number;
  clipHeight: number;
  audioBakePending: boolean;
  canUnbakeAudioEditStack: boolean;
  onMouseDown: (e: React.MouseEvent) => void;
  onToggleOperation: (operationId: string, disabled: boolean) => void;
  onRemoveOperation: (operationId: string) => void;
  onBake: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onUnbake: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onClear: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export const ClipAudioEditStackControls = memo(function ClipAudioEditStackControls({
  operations,
  activeCount,
  clipHeight,
  audioBakePending,
  canUnbakeAudioEditStack,
  onMouseDown,
  onToggleOperation,
  onRemoveOperation,
  onBake,
  onUnbake,
  onClear,
}: ClipAudioEditStackControlsProps) {
  const [expanded, setExpanded] = useState(false);
  const compact = clipHeight < AUDIO_EDIT_STACK_MIN_CLIP_HEIGHT;
  const count = `${activeCount}/${operations.length}`;
  if (compact && !expanded) {
    return (
      <div className="clip-audio-edit-stack compact" onMouseDown={onMouseDown}>
        <button
          type="button"
          className="clip-audio-edit-stack-count"
          aria-expanded={false}
          title={`${activeCount} active audio edits: show Bake, Unbake and Clear`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setExpanded(true);
          }}
        >
          {count}
        </button>
      </div>
    );
  }

  return (
    <div
      className="clip-audio-edit-stack"
      onMouseDown={onMouseDown}
      onPointerLeave={compact ? (e) => { if (e.pointerType === 'mouse') setExpanded(false); } : undefined}
      onKeyDown={compact ? (e) => { if (e.key === 'Escape') { e.stopPropagation(); setExpanded(false); } } : undefined}
    >
      {compact ? (
        <button
          type="button"
          className="clip-audio-edit-stack-count"
          aria-expanded
          title="Fold the audio edit bar"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setExpanded(false);
          }}
        >
          {count}
        </button>
      ) : (
        <span className="clip-audio-edit-stack-count" title={`${activeCount} active audio edits`}>
          {count}
        </span>
      )}
      {operations.map(operation => (
        <button
          type="button"
          key={operation.id}
          className={operation.enabled === false ? 'disabled' : ''}
          title={`${operation.params.label ?? operation.type}: click to ${operation.enabled === false ? 'enable' : 'bypass'}, Alt-click to remove`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.altKey) {
              onRemoveOperation(operation.id);
              return;
            }
            onToggleOperation(operation.id, operation.enabled === false);
          }}
        >
          {String(operation.params.label ?? operation.type).slice(0, 3)}
        </button>
      ))}
      <button type="button" onClick={onBake} disabled={audioBakePending || activeCount === 0} title="Bake active audio edits into a new WAV source">
        {audioBakePending ? '...' : 'Bake'}
      </button>
      <button type="button" onClick={onUnbake} disabled={audioBakePending || !canUnbakeAudioEditStack} title="Restore the source audio and region edits from the latest bake">
        Unbake
      </button>
      <button type="button" onClick={onClear} title="Clear audio edit stack">
        Clear
      </button>
    </div>
  );
});
