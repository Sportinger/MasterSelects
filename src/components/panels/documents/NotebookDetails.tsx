import { useState } from 'react';
import { endBatch, startBatch } from '../../../stores/historyStore';
import { useDocumentsStore } from '../../../stores/documentsStore';
import { useMediaStore } from '../../../stores/mediaStore';
import { useTimelineStore } from '../../../stores/timeline';
import { useAnnotationStore } from '../../../stores/annotationStore';
import { documentLinkExists } from '../../../services/documents/linkStatus';
import { DOCUMENT_MEDIA_REFERENCE_MIME, resolveDocumentMediaDrag } from '../../../services/documents/documentMediaDrag';
import { clearExternalDragPayload, createExternalDragPayloadForProjectItem,
  setExternalDragPayload } from '../../timeline/utils/externalDragSession';
import { ResolveInspectorRow, ResolveInspectorSection } from '../properties/resolveInspector/ResolveInspectorPrimitives';
import { InspectorSelect } from '../../inspector/InspectorSelect';
import type { DocumentAnchor, DocumentLinkTarget, NotebookScene, ProjectDocument } from '../../../types/documents';
import { msg, t } from '../../../i18n';

const LINK_KIND_NAMES: Record<DocumentLinkTarget['kind'], string> = {
  source: msg('source'), clip: msg('clip'), composition: msg('composition'),
  'source-annotation': msg('source-annotation'), 'composition-annotation': msg('composition-annotation'),
};

function linkButtonText(name: string, unresolved: boolean, missing: boolean): string {
  if (unresolved && missing) return t('Unresolved passage · Missing target · {name}', { name });
  if (unresolved) return t('Unresolved passage · {name}', { name });
  if (missing) return t('Missing target · {name}', { name });
  return name;
}

interface NotebookDetailsProps {
  document: ProjectDocument;
  captureSelection: () => DocumentAnchor | null;
  changeSceneRange: (id: string) => void;
  continueOutsideScene: (id: string) => void;
  notice: (value: string) => void;
}

export function NotebookDetails({ document, captureSelection, changeSceneRange,
  continueOutsideScene, notice }: NotebookDetailsProps) {
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(null);
  const media = useMediaStore(state => state.files);
  const compositions = useMediaStore(state => state.compositions);
  const activeCompositionId = useMediaStore(state => state.activeCompositionId);
  const clips = useTimelineStore(state => state.clips);
  const requestSourceSeek = useAnnotationStore(state => state.requestSourceSeek);
  const changeScene = (sceneId: string, changes: Partial<Pick<NotebookScene,
    'anchor' | 'name' | 'location' | 'interiorExterior' | 'timeOfDay' | 'labels' | 'mediaIds'>>) => {
    useDocumentsStore.getState().updateScene(document.id, sceneId, changes);
  };
  const navigateLink = async (target: DocumentLinkTarget) => {
    const mediaState = useMediaStore.getState();
    if (target.kind === 'source' || target.kind === 'source-annotation') {
      mediaState.setSourceMonitorFile(target.mediaId);
      if (target.kind === 'source' && target.start !== undefined) requestSourceSeek(target.mediaId, target.start);
      if (target.kind === 'source-annotation') {
        const annotation = mediaState.files.find(file => file.id === target.mediaId)?.sourceAnnotations
          ?.find(item => item.id === target.annotationId);
        if (annotation) requestSourceSeek(target.mediaId, annotation.startTime);
      }
      return;
    }
    await mediaState.openCompositionTab(target.compositionId);
    const timeline = useTimelineStore.getState();
    if (target.kind === 'clip') {
      const clip = timeline.clips.find(item => item.id === target.clipId);
      if (clip) { timeline.selectClips([clip.id]); timeline.setPlayheadPosition(clip.startTime + (target.start ?? 0)); }
    } else if (target.kind === 'composition') timeline.setPlayheadPosition(target.start);
    else {
      const annotation = useMediaStore.getState().compositions
        .find(item => item.id === target.compositionId)?.annotations?.find(item => item.id === target.annotationId);
      if (annotation) timeline.setPlayheadPosition(annotation.startTime);
    }
  };
  const hasDetails = Boolean(document.labels?.length || document.scenes?.length
    || document.links.length || document.comments.length);
  if (!hasDetails) return null;
  return <aside className="notebook-details" aria-label={t('Notebook annotations')}>
    {document.scenes?.map(scene => <div key={scene.id} className="notebook-scene-detail">
      <button type="button" className="notebook-detail" aria-expanded={selectedSceneId === scene.id}
        onClick={() => setSelectedSceneId(selectedSceneId === scene.id ? null : scene.id)}>
        {t('Scene · {name}', { name: scene.name || scene.anchor.quote.slice(0, 48) || t('Empty scene') })}
      </button>
      {selectedSceneId === scene.id && <ResolveInspectorSection title={t('Scene properties')} indicator="none">
        <ResolveInspectorRow label={t('Name')}><input aria-label={t('Scene name')} value={scene.name ?? ''}
          onFocus={() => startBatch('Edit Notebook scene')} onBlur={() => endBatch()}
          onChange={event => changeScene(scene.id, { name: event.target.value })} /></ResolveInspectorRow>
        <ResolveInspectorRow label={t('Location')}><input aria-label={t('Scene location')} value={scene.location ?? ''}
          onFocus={() => startBatch('Edit Notebook scene')} onBlur={() => endBatch()}
          onChange={event => changeScene(scene.id, { location: event.target.value })} /></ResolveInspectorRow>
        <ResolveInspectorRow label={t('Setting')}><InspectorSelect ariaLabel={t('Interior or exterior')}
          value={scene.interiorExterior ?? ''} onChange={value => changeScene(scene.id,
            { interiorExterior: value || undefined })}
          options={[{ value: '', label: t('Unspecified') }, { value: 'interior', label: t('Interior') },
            { value: 'exterior', label: t('Exterior') }]} /></ResolveInspectorRow>
        <ResolveInspectorRow label={t('Time')}><input aria-label={t('Scene time of day')} value={scene.timeOfDay ?? ''}
          onFocus={() => startBatch('Edit Notebook scene')} onBlur={() => endBatch()}
          onChange={event => changeScene(scene.id, { timeOfDay: event.target.value })} /></ResolveInspectorRow>
        <ResolveInspectorRow label={t('Labels')}><input aria-label={t('Scene labels')} key={`${scene.id}-labels`}
          defaultValue={scene.labels?.join(', ') ?? ''} placeholder={t('Optional, comma separated')}
          onBlur={event => {
            const labels = event.target.value.split(',').map(item => item.trim()).filter(Boolean);
            const batch = startBatch('Edit Notebook scene labels');
            changeScene(scene.id, { labels });
            if (batch.opened) endBatch();
          }} /></ResolveInspectorRow>
        <ResolveInspectorRow label={t('Media')}><div className="notebook-scene-media">
          <select aria-label={t('Link scene media')} value="" onChange={event => {
            const batch = startBatch('Link media to Notebook scene');
            changeScene(scene.id, { mediaIds: [...new Set([...(scene.mediaIds ?? []), event.target.value])] });
            if (batch.opened) endBatch();
          }}>
            <option value="">{t('Choose media…')}</option>
            {media.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          {scene.mediaIds?.map(mediaId => <span key={mediaId}>
            {media.find(item => item.id === mediaId)?.name ?? t('Missing media')}
            <button type="button" aria-label={t('Unlink scene media')} onClick={() => {
              const batch = startBatch('Unlink Notebook scene media');
              changeScene(scene.id, { mediaIds: scene.mediaIds?.filter(id => id !== mediaId) });
              if (batch.opened) endBatch();
            }}>×</button>
          </span>)}
        </div></ResolveInspectorRow>
        <div className="notebook-scene-actions">
          <button type="button" onClick={() => changeSceneRange(scene.id)}>{t('Change range to selection')}</button>
          <button type="button" onClick={() => continueOutsideScene(scene.id)}>{t('Continue outside scene')}</button>
          <button type="button" onClick={() => {
            const batch = startBatch('Remove Notebook scene');
            useDocumentsStore.getState().removeScene(document.id, scene.id);
            if (batch.opened) endBatch();
            setSelectedSceneId(null);
          }}>{t('Remove scene')}</button>
        </div>
      </ResolveInspectorSection>}
    </div>)}
    {document.labels?.map(label => <div key={label.id} className="notebook-detail">
      <input aria-label={t('Label name')} value={label.name}
        onFocus={() => startBatch('Edit Notebook label')} onBlur={() => endBatch()}
        onChange={event => useDocumentsStore.getState().updateLabel(document.id, label.id,
          { name: event.target.value })} />
      <input aria-label={t('Color for {name}', { name: label.name })} type="color" value={label.color ?? '#c3a34a'}
        onChange={event => {
          const batch = startBatch('Change Notebook label color');
          useDocumentsStore.getState().updateLabel(document.id, label.id,
            { color: event.target.value });
          if (batch.opened) endBatch();
        }} />
      <span>{label.anchor.quote}</span>
      <button type="button" aria-label={t('Remove label {name}', { name: label.name })} onClick={() => {
        const batch = startBatch('Remove Notebook label');
        useDocumentsStore.getState().removeLabel(document.id, label.id);
        if (batch.opened) endBatch();
      }}>×</button>
    </div>)}
    {document.links.map(link => {
      const missing = !documentLinkExists(link.target, { files: media, compositions, activeCompositionId, clips });
      return <div key={link.id} className="notebook-detail">
        <button type="button" className="notebook-detail"
          draggable={Boolean(resolveDocumentMediaDrag(link.target, media))}
          onDragStart={event => {
            const payload = resolveDocumentMediaDrag(link.target, media);
            if (!payload) { event.preventDefault(); return; }
            event.dataTransfer.setData('application/x-media-file-id', payload.mediaId);
            event.dataTransfer.setData(DOCUMENT_MEDIA_REFERENCE_MIME, JSON.stringify(payload));
            event.dataTransfer.effectAllowed = 'copy';
            const file = media.find(item => item.id === payload.mediaId);
            if (file) setExternalDragPayload(createExternalDragPayloadForProjectItem(file));
          }}
          onDragEnd={() => clearExternalDragPayload()}
          onClick={() => void navigateLink(link.target)}>
          {linkButtonText(link.label || t(LINK_KIND_NAMES[link.target.kind]),
            link.anchor.status === 'orphaned', missing)}
        </button>
        <button type="button" onClick={() => {
          const anchor = captureSelection();
          if (!anchor?.quote) { notice(t('Select a passage to repair this reference.')); return; }
          const batch = startBatch('Repair Notebook reference');
          useDocumentsStore.getState().updateLinkAnchor(document.id, link.id, anchor);
          if (batch.opened) endBatch();
        }}>{t('Repair passage')}</button>
        {missing && <select aria-label={t('Repair media target')} value="" onChange={event => {
          const batch = startBatch('Repair Notebook media target');
          useDocumentsStore.getState().updateLinkTarget(document.id, link.id,
            { kind: 'source', mediaId: event.target.value });
          if (batch.opened) endBatch();
        }}>
          <option value="">{t('Choose media…')}</option>
          {media.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>}
        <button type="button" aria-label={t('Remove media reference')} onClick={() => {
          const batch = startBatch('Remove Notebook reference');
          useDocumentsStore.getState().removeLink(document.id, link.id);
          if (batch.opened) endBatch();
        }}>×</button>
      </div>;
    })}
    {document.comments.map(comment => <div key={comment.id} className="notebook-detail">{t('Comment: {text}', { text: comment.text })}</div>)}
  </aside>;
}
