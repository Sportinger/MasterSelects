// Preview top toolbar: scene overlay, edit/source controls, and 3D tools

import React from 'react';
import './PreviewControls.css';
import type { Composition } from '../../stores/mediaStore/types';
import { isUserVisibleComposition } from '../../stores/mediaStore/compositionVisibility';
import type { TimelineTrack } from '../../types/timeline';
import type { PreviewPanelSource } from '../../types/dock';
import type { PreviewOverlayMenuAnchor } from './overlayMenu/PreviewOverlayMenu';
import { PreviewCompositionSourceGroup } from './PreviewCompositionSourceGroup';
import { PreviewRenderEngineControls } from './PreviewRenderEngineControls';
import {
  getCompositionVideoTracks,
  getPreviewLayerLabel,
  isSamePreviewPanelSource,
} from '../../utils/previewPanelSource';
import { t } from '../../i18n';

interface PreviewControlsProps {
  // Source monitor
  sourceMonitorActive: boolean;
  sourceMonitorFileName: string | null;
  closeSourceMonitor: () => void;
  // Edit mode
  editMode: boolean;
  canEdit: boolean;
  setEditMode: (v: boolean) => void;
  showEditViewControls: boolean;
  sceneObjectOverlayEnabled: boolean;
  setSceneObjectOverlayEnabled: (v: boolean) => void;
  overlayMenuOpen: boolean;
  setOverlayMenuAnchor: (anchor: PreviewOverlayMenuAnchor | null) => void;
  viewZoom: number;
  resetView: () => void;
  // Source selector
  source: PreviewPanelSource;
  sourceLabel: string;
  activeCompositionId: string | null;
  activeCompositionVideoTracks: TimelineTrack[];
  selectorOpen: boolean;
  setSelectorOpen: (v: boolean) => void;
  setSceneGizmoToolbarTarget: (target: HTMLDivElement | null) => void;
  dropdownRef: React.RefObject<HTMLDivElement | null>;
  dropdownStyle: React.CSSProperties;
  compositions: Composition[];
  setPanelSource: (source: PreviewPanelSource) => void;
}

export function PreviewControls({
  sourceMonitorActive,
  sourceMonitorFileName,
  closeSourceMonitor,
  editMode,
  canEdit,
  setEditMode,
  showEditViewControls,
  sceneObjectOverlayEnabled,
  setSceneObjectOverlayEnabled,
  overlayMenuOpen,
  setOverlayMenuAnchor,
  viewZoom,
  resetView,
  source,
  sourceLabel,
  activeCompositionId,
  activeCompositionVideoTracks,
  selectorOpen,
  setSelectorOpen,
  setSceneGizmoToolbarTarget,
  dropdownRef,
  dropdownStyle,
  compositions,
  setPanelSource,
}: PreviewControlsProps) {
  const openOverlayMenu = (trigger: HTMLElement, keyboard: boolean) => {
    const rect = trigger.getBoundingClientRect();
    setOverlayMenuAnchor({ x: rect.left, y: rect.bottom + 4, keyboard, trigger });
  };
  const visibleCompositions = compositions.filter(isUserVisibleComposition);
  const renderLayerOptions = (compositionId: string | null) => {
    const videoTracks = getCompositionVideoTracks(
      compositionId,
      compositions,
      activeCompositionId,
      activeCompositionVideoTracks,
    );

    return videoTracks.map((track, layerIndex) => {
      const layerSource: PreviewPanelSource = {
        type: 'layer-index',
        compositionId,
        layerIndex,
      };

      return (
        <button
          key={`${compositionId ?? 'active'}-layer-${layerIndex}`}
          className={`preview-comp-option layer-option ${isSamePreviewPanelSource(source, layerSource) ? 'active' : ''}`}
          onClick={() => {
            setPanelSource(layerSource);
            setSelectorOpen(false);
          }}
        >
          {getPreviewLayerLabel(layerIndex, track.name)}
        </button>
      );
    });
  };

  const renderSourceSelector = () => (
    <div className="preview-comp-dropdown-wrapper">
      <button
        className="preview-comp-dropdown-btn"
        onClick={() => setSelectorOpen(!selectorOpen)}
        title={t('Select preview source')}
      >
        <span className="preview-comp-name">{sourceLabel}</span>
        <span className="preview-comp-arrow">v</span>
      </button>
      {selectorOpen && (
        <div className="preview-comp-dropdown" ref={dropdownRef} style={dropdownStyle}>
          <div className="preview-comp-group-label">{t('Dynamic')}</div>
          <PreviewCompositionSourceGroup
            label={t('Active Composition')}
            active={source.type === 'activeComp'}
            onSelect={() => {
              setPanelSource({ type: 'activeComp' });
              setSelectorOpen(false);
            }}
          >
            {renderLayerOptions(null)}
          </PreviewCompositionSourceGroup>
          <div className="preview-comp-separator" />
          <div className="preview-comp-group-label">{t('Compositions')}</div>
          {visibleCompositions.map((comp) => (
            <PreviewCompositionSourceGroup
              key={comp.id}
              label={comp.name}
              active={source.type === 'composition' && source.compositionId === comp.id}
              onSelect={() => {
                setPanelSource({ type: 'composition', compositionId: comp.id });
                setSelectorOpen(false);
              }}
            >
              {renderLayerOptions(comp.id)}
            </PreviewCompositionSourceGroup>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="preview-controls">
      {sourceMonitorActive ? (
        <>
          <span className="preview-source-label" title={sourceMonitorFileName ?? undefined}>
            {sourceMonitorFileName}
          </span>
          <button
            className="preview-close-source-btn"
            onClick={closeSourceMonitor}
            title={t('Close source monitor [Esc]')}
          >
            x
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className={`preview-scene-toggle-btn ${sceneObjectOverlayEnabled ? 'active' : ''}`}
            onClick={() => setSceneObjectOverlayEnabled(!sceneObjectOverlayEnabled)}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              // The menu key and Shift+F10 report no pressed mouse button.
              if (overlayMenuOpen) setOverlayMenuAnchor(null);
              else openOverlayMenu(event.currentTarget, event.button !== 2 && event.currentTarget.matches(':focus-visible'));
            }}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowDown') return;
              event.preventDefault();
              event.stopPropagation();
              openOverlayMenu(event.currentTarget, true);
            }}
            title={sceneObjectOverlayEnabled
              ? t('Hide overlays (right-click, hold or Arrow Down: choose which)')
              : t('Show overlays (right-click, hold or Arrow Down: choose which)')}
            aria-label={sceneObjectOverlayEnabled ? t('Hide overlays') : t('Show overlays')}
            aria-expanded={overlayMenuOpen}
            aria-haspopup="dialog"
            aria-pressed={sceneObjectOverlayEnabled}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M8 8h5" />
              <path d="M8 8V3" />
              <path d="M8 8l-3.5 3.5" />
              <circle cx="8" cy="8" r="1.7" fill="currentColor" stroke="none" />
            </svg>
          </button>
          <PreviewRenderEngineControls compositionId={source.type === 'composition' ? source.compositionId : activeCompositionId} />
          {sceneObjectOverlayEnabled && (
            <>
              <button
                className={`preview-edit-btn ${editMode ? 'active' : ''}`}
                onClick={() => canEdit && setEditMode(!editMode)}
                title={canEdit ? t('Toggle Edit Mode [Tab]') : t('Edit mode only works on the full active composition')}
                disabled={!canEdit}
              >
                {t('Edit')}
              </button>
              {renderSourceSelector()}
              <div
                ref={setSceneGizmoToolbarTarget}
                className="preview-scene-gizmo-toolbar-slot"
              />
              {showEditViewControls && canEdit && (
                <>
                  <span className="preview-zoom-label">{Math.round(viewZoom * 100)}%</span>
                  <button
                    className="preview-reset-btn"
                    onClick={resetView}
                    title={t('Reset View')}
                  >
                    {t('Reset')}
                  </button>
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
