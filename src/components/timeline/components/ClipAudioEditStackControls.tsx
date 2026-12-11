import { memo, useState } from 'react';

import type { ClipAudioEditOperation } from '../../../types';
import { isCompactClipHeight } from '../utils/timelineNarrowClip';
import { t, plural } from '../../../i18n';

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
  const compact = isCompactClipHeight(clipHeight);
  const count = `${activeCount}/${operations.length}`;
  if (compact && !expanded) {
    return (
      <div className="clip-audio-edit-stack compact" onMouseDown={onMouseDown}>
        <button
          type="button"
          className="clip-audio-edit-stack-count"
          aria-expanded={false}
          title={plural(activeCount, '{count} active audio edits: show Bake, Unbake and Clear', '{count} active audio edits: show Bake, Unbake and Clear')}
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
          title={t('Fold the audio edit bar')}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setExpanded(false);
          }}
        >
          {count}
        </button>
      ) : (
        <span className="clip-audio-edit-stack-count" title={plural(activeCount, '{count} active audio edits', '{count} active audio edits')}>
          {count}
        </span>
      )}
      {operations.map(operation => (
        <button
          type="button"
          key={operation.id}
          className={operation.enabled === false ? 'disabled' : ''}
          title={operation.enabled === false
            ? t('{name}: click to enable, Alt-click to remove', { name: t(String(operation.params.label ?? operation.type)) })
            : t('{name}: click to bypass, Alt-click to remove', { name: t(String(operation.params.label ?? operation.type)) })}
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
          {t(String(operation.params.label ?? operation.type)).slice(0, 3)}
        </button>
      ))}
      <button type="button" onClick={onBake} disabled={audioBakePending || activeCount === 0} title={t('Bake active audio edits into a new WAV source')}>
        {audioBakePending ? '...' : t('Bake')}
      </button>
      <button type="button" onClick={onUnbake} disabled={audioBakePending || !canUnbakeAudioEditStack} title={t('Restore the source audio and region edits from the latest bake')}>
        {t('Unbake')}
      </button>
      <button type="button" onClick={onClear} title={t('Clear audio edit stack')}>
        {t('Clear')}
      </button>
    </div>
  );
});
