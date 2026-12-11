import { useState } from 'react';
import { useTimelineStore } from '../../../../stores/timeline';
import { useDockStore } from '../../../../stores/dockStore';
import type { OperatorEndpoint } from '../../../../types/operatorGraph';
import { createParameterSourceEvaluator } from '../../../../services/parameterSources/parameterSourceEvaluation';
import { getControlOperator } from '../../../../services/parameterSources/controlOperators';
import { setParameterSourceBinding } from '../../../../services/parameterSources/parameterSourceActions';
import { requestNodeAnimation } from '../../../../services/nodeGraph/nodeWorkspaceNavigation';
import { ResolveInspectorIconButton, ResolveNodeSourceIcon } from '../resolveInspector/ResolveInspectorPrimitives';
import { t } from '../../../../i18n';
import { nodeText } from '../../../../services/nodeGraph/nodeText';

function UnlinkIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16">
      <path d="M6.2 9.8 4.6 11.4a2.1 2.1 0 0 1-3-3l1.6-1.6M9.8 6.2l1.6-1.6a2.1 2.1 0 0 1 3 3l-1.6 1.6" />
      <path d="m2.5 2.5 11 11" />
    </svg>
  );
}

/**
 * Row actions for transform properties driven by control nodes: replaces the keyframe and reset
 * actions with the way to the source and back to the local value. A failing source is marked;
 * rendering keeps the keyframe value for it.
 */
export function TransformNodeSourceActions({ clipId, properties, sources }: {
  clipId: string;
  properties: readonly string[];
  sources: ReadonlyMap<string, OperatorEndpoint>;
}) {
  const clip = useTimelineStore(state => state.clips.find(item => item.id === clipId));
  const keys = useTimelineStore(state => state.clipKeyframes?.get(clipId));
  const playhead = useTimelineStore(state => state.playheadPosition);
  const locked = useTimelineStore(state => state.isExporting || Boolean(state.tracks?.some(track => track.id === clip?.trackId && track.locked)));
  const [message, setMessage] = useState('');
  const driven = properties.filter(path => sources.has(path));
  if (!clip || !driven.length) return null;
  const graph = clip.nodeGraph?.parameterSources?.graph;
  const first = sources.get(driven[0])!;
  const node = graph?.nodes.find(item => item.id === first.nodeId);
  const definition = node && getControlOperator(node.operator);
  const portLabel = definition && definition.outputs.length > 1 ? definition.outputs.find(output => output.id === first.portId)?.label : undefined;
  const port = definition && definition.outputs.length > 1 ? ` / ${portLabel ? nodeText(portLabel) : first.portId}` : '';
  let error = message;
  if (!error) {
    const evaluator = createParameterSourceEvaluator(clip, keys ?? [], Math.max(0, Math.min(clip.duration, playhead - clip.startTime)));
    for (const path of driven) {
      try { evaluator.resolve(path); } catch (failure) { error = t(t(t(failure instanceof Error ? failure.message : String(failure)))); break; }
    }
  }
  const sourceName = `${definition?.label ? nodeText(definition.label) : node?.operator ?? t('node')}${port}`;
  const goTitle = error ? t('Node source failed: {error}. Using the keyframe value.', { error }) : t('Driven by {source}. Go to source', { source: sourceName });
  return (
    <>
      <ResolveInspectorIconButton
        active
        ariaLabel={t('Go to node source of {properties}', { properties: driven.join(', ') })}
        className={`transform-node-source-button${error ? ' has-error' : ''}`}
        onClick={event => {
          event.currentTarget.blur();
          requestNodeAnimation(clipId, first.nodeId, false);
          useDockStore.getState().activatePanelType('node-workspace');
        }}
        title={goTitle}
      >
        <ResolveNodeSourceIcon />
      </ResolveInspectorIconButton>
      <ResolveInspectorIconButton
        ariaLabel={t('Use local value for {properties}', { properties: driven.join(', ') })}
        disabled={locked}
        onClick={event => {
          event.currentTarget.blur();
          try {
            for (const path of driven) setParameterSourceBinding(clipId, path, { enabled: false });
            setMessage('');
          } catch (failure) { setMessage(t(t(failure instanceof Error ? failure.message : String(failure)))); }
        }}
        title={t('Use the local value and keys (the node stays connected but inactive)')}
      >
        <UnlinkIcon />
      </ResolveInspectorIconButton>
    </>
  );
}
