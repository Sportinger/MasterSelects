import { useMemo, useRef, useState, type DragEvent } from 'react';
import {
  IconCamera,
  IconDownload,
  IconFilePlus,
  IconPhotoPlus,
  IconSquareFilled,
  IconTrash,
  IconTypography,
} from '@tabler/icons-react';
import { InspectorSelect } from '../../inspector/InspectorSelect';
import { ResolveInspectorNumberRow } from '../properties/resolveInspector/ResolveInspectorNumberRow';
import { BLEND_MODE_GROUPS, formatBlendModeName } from '../properties/sharedConstants';
import { Logger } from '../../../services/logger';
import { getImageLayers } from '../../../services/imageDocument/imageLayers';
import {
  addImageLayersFromFiles,
  addSolidLayer,
  addTextLayer,
  createImageDocumentFromCurrentFrame,
  deleteImageLayer,
  exportActiveImageAsPng,
  openLayerProperties,
} from '../../../services/imageDocument/imageDocumentService';
import { useMediaStore } from '../../../stores/mediaStore';
import { useTimelineStore } from '../../../stores/timeline';
import type { BlendMode } from '../../../types/blendMode';
import { LayerRow, type LayerRowActions } from './LayerRow';
import { NewImageForm } from './NewImageForm';
import './LayersPanel.css';
import { t } from '../../../i18n';

const log = Logger.create('LayersPanel');

const BLEND_GROUPS = BLEND_MODE_GROUPS.map((group) => ({
  label: group.label,
  options: group.modes.map((mode) => ({ value: mode, label: formatBlendModeName(mode) })),
}));

function runAction(label: string, action: () => Promise<unknown>) {
  void action().catch((error: unknown) => log.warn(`${label} failed`, error));
}

export function LayersPanel() {
  const composition = useMediaStore((state) => state.compositions.find((comp) => comp.id === state.activeCompositionId) ?? null);
  const still = composition?.still === true;
  const tracks = useTimelineStore((state) => state.tracks);
  const clips = useTimelineStore((state) => state.clips);
  // A still document ignores the playhead, so it does not re-render during playback.
  const playheadPosition = useTimelineStore((state) => (still ? 0 : state.playheadPosition));
  const selectedClipIds = useTimelineStore((state) => state.selectedClipIds);
  const layers = useMemo(
    () => (composition ? getImageLayers(tracks, clips, { still, time: playheadPosition }) : []),
    [clips, composition, playheadPosition, still, tracks],
  );
  const selectedLayer = layers.find((layer) => selectedClipIds.has(layer.clip.id)) ?? null;
  const [dropTarget, setDropTarget] = useState<{ trackId: string; position: 'above' | 'below' } | null>(null);
  const [fileDropActive, setFileDropActive] = useState(false);
  const [showNewImage, setShowNewImage] = useState(false);
  const [expandedClipIds, setExpandedClipIds] = useState<ReadonlySet<string>>(() => new Set());
  const fileInput = useRef<HTMLInputElement>(null);

  if (!composition || showNewImage) {
    return (
      <div className="layers-panel">
        {composition && (
          <div className="layers-header">
            <div className="layers-title"><strong>{t('New image')}</strong></div>
            <button onClick={() => setShowNewImage(false)} type="button">{t('Back to layers')}</button>
          </div>
        )}
        <NewImageForm
          canUseCurrentFrame={composition !== null}
          onCreated={() => setShowNewImage(false)}
          onCurrentFrame={() => runAction('Image from frame', async () => {
            await createImageDocumentFromCurrentFrame();
            setShowNewImage(false);
          })}
        />
      </div>
    );
  }

  const timeline = useTimelineStore.getState();
  const rowActions: LayerRowActions = {
    onSelect: (clipId, additive) => timeline.selectClip(clipId, additive),
    onToggleVisible: (trackId, visible) => timeline.setTrackVisible(trackId, visible),
    onToggleLocked: (trackId, locked) => timeline.setTrackLocked(trackId, locked),
    onRename: (clipId, name) => timeline.updateClip(clipId, { name }),
    onDragOverRow: (trackId, position) => setDropTarget({ trackId, position }),
    onDropOnRow: (sourceTrackId, targetTrackId) => {
      const position = dropTarget?.trackId === targetTrackId ? dropTarget.position : 'above';
      setDropTarget(null);
      if (sourceTrackId !== targetTrackId) timeline.reorderTrack(sourceTrackId, targetTrackId, position === 'below');
    },
    onToggleExpanded: (clipId) => setExpandedClipIds((previous) => {
      const next = new Set(previous);
      if (!next.delete(clipId)) next.add(clipId);
      return next;
    }),
    onOpenProperties: openLayerProperties,
    onToggleMask: (clipId, maskId, enabled) => timeline.updateMask(clipId, maskId, { enabled }),
    onToggleEffect: (clipId, effectId, enabled) => timeline.setClipEffectEnabled(clipId, effectId, enabled),
    onReorderEffect: (clipId, effectId, newIndex) => timeline.reorderClipEffect(clipId, effectId, newIndex),
  };
  const handlePanelDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setFileDropActive(true);
  };
  const handlePanelDrop = (event: DragEvent<HTMLDivElement>) => {
    setFileDropActive(false);
    if (event.dataTransfer.files.length === 0) return;
    event.preventDefault();
    const files = [...event.dataTransfer.files];
    runAction('Adding dropped layers', () => addImageLayersFromFiles(files));
  };

  return (
    <div
      className={`layers-panel${fileDropActive ? ' file-drop' : ''}`}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFileDropActive(false);
      }}
      onDragOver={handlePanelDragOver}
      onDrop={handlePanelDrop}
    >
      <div className="layers-header">
        <div className="layers-title">
          <strong title={composition.name}>{composition.name}</strong>
          <span>{still
            ? `${composition.width} × ${composition.height}`
            : t('{width} × {height} · at playhead', { width: composition.width, height: composition.height })}</span>
        </div>
        <button
          aria-label={t('New image')}
          className="layers-icon-button"
          onClick={() => setShowNewImage(true)}
          title={t('New image')}
          type="button"
        >
          <IconFilePlus aria-hidden="true" size={16} />
        </button>
        {!still && (
          <button
            aria-label={t('Image from this frame')}
            className="layers-icon-button"
            onClick={() => runAction('Image from frame', createImageDocumentFromCurrentFrame)}
            title={t('Image from this frame')}
            type="button"
          >
            <IconCamera aria-hidden="true" size={16} />
          </button>
        )}
        <button
          aria-label={t('Save as PNG')}
          className="layers-icon-button"
          onClick={() => runAction('PNG export', exportActiveImageAsPng)}
          title={t('Save as PNG')}
          type="button"
        >
          <IconDownload aria-hidden="true" size={16} />
        </button>
      </div>

      {selectedLayer && (
        <div className="layers-blend">
          <InspectorSelect
            ariaLabel={t('Layer blend mode')}
            groups={BLEND_GROUPS}
            onChange={(mode) => timeline.updateClipTransform(selectedLayer.clip.id, { blendMode: mode as BlendMode })}
            onReset={() => timeline.updateClipTransform(selectedLayer.clip.id, { blendMode: 'normal' })}
            value={selectedLayer.clip.transform.blendMode}
          />
          <ResolveInspectorNumberRow
            defaultValue={100}
            label={t('Opacity')}
            max={100}
            min={0}
            onChange={(percent) => timeline.setPropertyValue(selectedLayer.clip.id, 'opacity', percent / 100)}
            step={1}
            suffix="%"
            value={selectedLayer.clip.transform.opacity * 100}
          />
        </div>
      )}

      <div aria-label={t('Layers')} className="layers-list" onDragLeave={() => setDropTarget(null)} role="listbox">
        {layers.length === 0 && (
          <div className="layers-empty">
            {still ? t('No layers yet. Add an image, text, or drop files here.') : t('No visual clip under the playhead.')}
          </div>
        )}
        {layers.map((layer) => (
          <LayerRow
            actions={rowActions}
            dropPosition={dropTarget?.trackId === layer.track.id ? dropTarget.position : null}
            expanded={expandedClipIds.has(layer.clip.id)}
            key={layer.clip.id}
            layer={layer}
            selected={selectedClipIds.has(layer.clip.id)}
          />
        ))}
      </div>

      <div className="layers-toolbar">
        <button aria-label={t('Add image layer')} className="layers-icon-button" onClick={() => fileInput.current?.click()} title={t('Add image layer')} type="button">
          <IconPhotoPlus aria-hidden="true" size={16} />
        </button>
        <button aria-label={t('Add text layer')} className="layers-icon-button" onClick={() => runAction('Text layer', addTextLayer)} title={t('Add text layer')} type="button">
          <IconTypography aria-hidden="true" size={16} />
        </button>
        <button aria-label={t('Add color layer')} className="layers-icon-button" onClick={() => addSolidLayer()} title={t('Add color layer')} type="button">
          <IconSquareFilled aria-hidden="true" size={15} />
        </button>
        <span className="layers-toolbar-spacer" />
        <button
          aria-label={t('Delete layer')}
          className="layers-icon-button"
          disabled={!selectedLayer || selectedLayer.track.locked === true}
          onClick={() => { if (selectedLayer) deleteImageLayer(selectedLayer.clip.id); }}
          title={t('Delete layer')}
          type="button"
        >
          <IconTrash aria-hidden="true" size={16} />
        </button>
      </div>
      <input
        accept="image/*,video/*"
        hidden
        multiple
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = '';
          if (files.length > 0) runAction('Adding image layers', () => addImageLayersFromFiles(files));
        }}
        ref={fileInput}
        type="file"
      />
    </div>
  );
}
