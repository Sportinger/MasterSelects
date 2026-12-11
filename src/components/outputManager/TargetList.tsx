// TargetList - lists all output-type render targets with controls
// Slices are shown nested under each target

import { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import { useRenderTargetStore } from '../../stores/renderTargetStore';
import { useSliceStore } from '../../stores/sliceStore';
import { SourceSelector } from './SourceSelector';
import { renderHostPort } from '../../services/render/renderHostPort';
import {
  closeOutputTarget, isOutputTarget, isOutputTargetClosed, removeOutputTarget, restoreOutputTarget, routeOutputTargetSource,
} from './outputTargetCommands';
import type { RenderSource, RenderTarget } from '../../types/renderTarget';
import type { OutputSlice } from '../../types/outputSlice';
import { t as translate } from '../../i18n';

interface TargetListProps {
  selectedTargetId: string | null;
  onSelect: (id: string) => void;
}

const isTargetClosed = isOutputTargetClosed;

/** Inline editable name — double-click to edit, Enter/blur to confirm, Escape to cancel */
function InlineEdit({ value, onCommit, className }: { value: string; onCommit: (v: string) => void; className?: string }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      // Focus + select all after mount
      requestAnimationFrame(() => inputRef.current?.select());
    }
  }, [editing]);

  const commit = useCallback(() => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== value) {
      onCommit(trimmed);
    }
    setEditing(false);
  }, [draft, value, onCommit]);

  if (!editing) {
    const startEditing = (event: React.MouseEvent) => {
      event.stopPropagation();
      setDraft(value);
      setEditing(true);
    };

    return (
      <span
        className={className}
        onDoubleClick={startEditing}
        title={translate('Double-click to rename')}
      >
        {value}
      </span>
    );
  }

  return (
    <input
      ref={inputRef}
      className="om-inline-edit"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setEditing(false);
      }}
      onClick={(e) => e.stopPropagation()}
      autoFocus
    />
  );
}

export function TargetList({ selectedTargetId, onSelect }: TargetListProps) {
  const targets = useRenderTargetStore((s) => s.targets);
  const sliceConfigs = useSliceStore((s) => s.configs);
  const addSlice = useSliceStore((s) => s.addSlice);
  const addMask = useSliceStore((s) => s.addMask);
  const removeSlice = useSliceStore((s) => s.removeSlice);
  const selectSlice = useSliceStore((s) => s.selectSlice);
  const setSliceEnabled = useSliceStore((s) => s.setSliceEnabled);
  const setMaskInverted = useSliceStore((s) => s.setMaskInverted);
  const reorderItems = useSliceStore((s) => s.reorderItems);
  const resetSliceWarp = useSliceStore((s) => s.resetSliceWarp);
  const renameSlice = useSliceStore((s) => s.renameSlice);
  const updateTargetName = useRenderTargetStore((s) => s.updateTargetName);

  // Drag-drop state
  const dragIndexRef = useRef<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [dragTargetId, setDragTargetId] = useState<string | null>(null);
  const dragTargetIdRef = useRef<string | null>(null);

  const outputTargets = useMemo(() => {
    const result: RenderTarget[] = [];
    for (const t of targets.values()) {
      if (isOutputTarget(t)) {
        result.push(t);
      }
    }
    return result;
  }, [targets]);

  const handleSourceChange = (targetId: string, source: RenderSource) => {
    routeOutputTargetSource(targetId, source);
  };

  const handleToggleEnabled = (targetId: string, enabled: boolean) => {
    useRenderTargetStore.getState().setTargetEnabled(targetId, enabled);
  };

  const handleClose = (targetId: string) => {
    closeOutputTarget(targetId);
  };

  const handleRestore = (targetId: string) => {
    restoreOutputTarget(targetId);
  };

  const handleRemove = (targetId: string) => {
    removeOutputTarget(targetId);
  };

  const handleNewOutput = () => {
    const id = `output_${Date.now()}`;
    renderHostPort.createOutputWindow(id, `Output ${Date.now()}`);
  };

  const handleAddSlice = () => {
    if (selectedTargetId) {
      addSlice(selectedTargetId);
    }
  };

  const handleAddMask = () => {
    if (selectedTargetId) {
      addMask(selectedTargetId);
    }
  };

  const handleDragStart = (targetId: string, index: number) => {
    dragIndexRef.current = index;
    dragTargetIdRef.current = targetId;
    setDragTargetId(targetId);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    setDropTargetIndex(index);
  };

  const handleDragLeave = () => {
    setDropTargetIndex(null);
  };

  const handleDrop = (targetId: string, toIndex: number) => {
    const fromIndex = dragIndexRef.current;
    if (fromIndex !== null && dragTargetIdRef.current === targetId && fromIndex !== toIndex) {
      reorderItems(targetId, fromIndex, toIndex);
    }
    dragIndexRef.current = null;
    dragTargetIdRef.current = null;
    setDragTargetId(null);
    setDropTargetIndex(null);
  };

  const handleDragEnd = () => {
    dragIndexRef.current = null;
    dragTargetIdRef.current = null;
    setDragTargetId(null);
    setDropTargetIndex(null);
  };

  return (
    <div className="om-target-list">
      <div className="om-target-list-header">
        <span className="om-target-list-title">{translate('Outputs')}</span>
        <div className="om-header-buttons">
          <button className="om-add-btn" onClick={handleNewOutput} title={translate('Add Output Window')}>
            {translate('+ Output')}
          </button>
          <button
            className="om-add-btn om-add-slice-btn"
            onClick={handleAddSlice}
            disabled={!selectedTargetId}
            title={selectedTargetId ? translate('Add Slice to selected output') : translate('Select an output first')}
          >
            {translate('+ Slice')}
          </button>
          <button
            className="om-add-btn om-add-mask-btn"
            onClick={handleAddMask}
            disabled={!selectedTargetId}
            title={selectedTargetId ? translate('Add Mask to selected output') : translate('Select an output first')}
          >
            {translate('+ Mask')}
          </button>
        </div>
      </div>
      <div className="om-target-items">
        {outputTargets.length === 0 && (
          <div className="om-empty">{translate('No output targets. Click "+ Output" to create one.')}</div>
        )}
        {outputTargets.map((target) => {
          const closed = isTargetClosed(target);
          const isSelected = selectedTargetId === target.id;
          const config = sliceConfigs.get(target.id);
          const slices = config?.slices ?? [];
          const selectedSliceId = config?.selectedSliceId ?? null;

          return (
            <div key={target.id}>
              <div
                className={`om-target-item ${isSelected ? 'selected' : ''} ${closed ? 'closed' : ''}`}
                onClick={() => onSelect(target.id)}
              >
                <div className="om-target-row">
                  <span className={`om-target-status ${closed ? 'closed' : target.enabled ? 'enabled' : 'disabled'}`} />
                  <InlineEdit
                    value={target.name}
                    onCommit={(name) => updateTargetName(target.id, name)}
                    className="om-target-name"
                  />
                  <span className="om-target-type">{closed ? translate('closed') : target.destinationType}</span>
                </div>
                <div className="om-target-row om-target-controls">
                  {closed ? (
                    <>
                      <span className="om-source-label-readonly">
                        {target.source.type === 'activeComp' ? translate('Active Comp') :
                         target.source.type === 'composition' ? translate('Composition') :
                         target.source.type}
                      </span>
                      <button
                        className="om-restore-btn"
                        onClick={(e) => { e.stopPropagation(); handleRestore(target.id); }}
                        title={translate('Restore output window')}
                      >
                        {translate('Restore')}
                      </button>
                      <button
                        className="om-remove-btn"
                        onClick={(e) => { e.stopPropagation(); handleRemove(target.id); }}
                        title={translate('Remove from list')}
                      >
                        {translate('Remove')}
                      </button>
                    </>
                  ) : (
                    <>
                      <SourceSelector
                        currentSource={target.source}
                        onChange={(source) => handleSourceChange(target.id, source)}
                      />
                      <button
                        className={`om-toggle-btn ${target.enabled ? 'active' : ''}`}
                        onClick={(e) => { e.stopPropagation(); handleToggleEnabled(target.id, !target.enabled); }}
                        title={target.enabled ? translate('Disable') : translate('Enable')}
                      >
                        {target.enabled ? translate('ON') : translate('OFF')}
                      </button>
                      <button
                        className="om-close-btn"
                        onClick={(e) => { e.stopPropagation(); handleClose(target.id); }}
                        title={translate('Close output')}
                      >
                        X
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Slices and masks nested under this target */}
              {slices.length > 0 && (
                <div className="om-slice-items-nested">
                  {slices.map((slice: OutputSlice, idx: number) => {
                    const isMask = slice.type === 'mask';
                    return (
                      <div
                        key={slice.id}
                        className={`om-slice-item ${selectedSliceId === slice.id ? 'selected' : ''} ${!slice.enabled ? 'disabled' : ''} ${isMask ? 'om-mask-item' : ''} ${dropTargetIndex === idx && dragTargetId === target.id ? 'om-drop-target' : ''}`}
                        draggable
                        onDragStart={() => handleDragStart(target.id, idx)}
                        onDragOver={(e) => handleDragOver(e, idx)}
                        onDragLeave={handleDragLeave}
                        onDrop={() => handleDrop(target.id, idx)}
                        onDragEnd={handleDragEnd}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelect(target.id);
                          selectSlice(target.id, slice.id);
                        }}
                      >
                        <div className="om-slice-row">
                          <span className="om-drag-handle" title={translate('Drag to reorder')}>⠿</span>
                          <span className={`om-target-status small ${slice.enabled ? 'enabled' : 'disabled'}`} />
                          <InlineEdit
                            value={slice.name}
                            onCommit={(name) => renameSlice(target.id, slice.id, name)}
                            className="om-slice-name"
                          />
                          <span className="om-slice-mode">{isMask ? translate('Mask') : translate('Corner Pin')}</span>
                        </div>
                        <div className="om-slice-controls">
                          {isMask && (
                            <button
                              className={`om-invert-toggle ${slice.inverted ? 'active' : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setMaskInverted(target.id, slice.id, !slice.inverted);
                              }}
                              title={slice.inverted ? translate('Inverted: blacks out inside mask') : translate('Non-inverted: blacks out outside mask')}
                            >
                              {translate('Inv')}
                            </button>
                          )}
                          <button
                            className={`om-toggle-btn ${slice.enabled ? 'active' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSliceEnabled(target.id, slice.id, !slice.enabled);
                            }}
                          >
                            {slice.enabled ? translate('ON') : translate('OFF')}
                          </button>
                          <button
                            className="om-close-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              resetSliceWarp(target.id, slice.id);
                            }}
                            title={translate('Reset warp')}
                          >
                            {translate('Reset')}
                          </button>
                          <button
                            className="om-remove-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeSlice(target.id, slice.id);
                            }}
                            title={isMask ? translate('Delete mask') : translate('Delete slice')}
                          >
                            {translate('Del')}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
