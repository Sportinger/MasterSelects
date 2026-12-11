import type { ConnectionGraph } from '../../../../services/nodeGraph/graphConnections';
import { resolveAdaptiveGraphConnection } from '../../../../services/nodeGraph/adaptiveGraphConnections';
import { describeNodePort } from '../../../../services/nodeGraph/nodePortPresentation';
import type { NodeGraphConnectionRequest } from '../../../../types/nodeGraph';
import { ResolveInspectorSection, ResolveInspectorRow, ResolveInspectorIconButton } from '../../properties/resolveInspector/ResolveInspectorPrimitives';
import { InspectorSelect } from '../../../inspector/InspectorSelect';
import './GraphPortConnections.css';
import '../../properties/resolveInspector/ResolveInspector.css';
import '../../properties/resolveInspector/ResolveInspectorNarrow.css';
import { plural, t } from '../../../../i18n';
import { nodeText } from '../nodeText';

/** Shared keyboard-accessible counterpart to dragging cables on the canvas. */
export function GraphPortConnections({ graph, nodeId, labelForNode, onConnect, onDisconnect, onSelectNode }: {
  graph: ConnectionGraph; nodeId: string; labelForNode: (id: string) => string;
  onConnect: (connection: NodeGraphConnectionRequest) => void;
  onDisconnect: (id: string) => void; onSelectNode?: (id: string) => void;
}) {
  const node = graph.nodes.find(candidate => candidate.id === nodeId);
  if (!node) return null;
  return <div className="node-graph-port-connections" onPointerUp={event => {
    if (event.target instanceof Element) event.target.closest<HTMLElement>('button')?.blur();
  }}><ResolveInspectorSection title={t('Connections')}>
    {node.inputs.map(port => {
      const incoming = graph.edges.filter(edge => edge.toNodeId === nodeId && edge.toPortId === port.id);
      const candidates = graph.nodes.flatMap(source => source.outputs.flatMap(output => {
        const connection = { fromNodeId: source.id, fromPortId: output.id, toNodeId: nodeId, toPortId: port.id };
        return resolveAdaptiveGraphConnection(graph, connection).ok ? [{ connection, label: `${labelForNode(source.id)} · ${t(output.label)}` }] : [];
      }));
      const info = describeNodePort(port);
      return <div key={port.id}>
        <ResolveInspectorRow label={nodeText(port.label)} title={`${t(info.typeLabel)}: ${t(info.description)}`}>
          <InspectorSelect ariaLabel={t('{name} source', { name: nodeText(port.label) })} value="" disabled={port.metadata?.readOnly}
            options={[{ value: '', label: incoming.length ? port.metadata?.repeated ? t('Add source…') : t('Replace source…') : port.metadata?.required ? t('Connect required input…') : t('Disconnected') },
              ...candidates.map((candidate, index) => ({ value: String(index), label: candidate.label }))]}
            onChange={value => { const candidate = candidates[Number(value)]; if (value !== '' && candidate) onConnect(candidate.connection); }} />
        </ResolveInspectorRow>
        {incoming.map(edge => <ResolveInspectorRow key={edge.id} label="" actions={<ResolveInspectorIconButton
          ariaLabel={t('Disconnect {port} from {node}', { port: nodeText(port.label), node: labelForNode(edge.fromNodeId) })} disabled={edge.readOnly || port.metadata?.readOnly}
          onClick={() => onDisconnect(edge.id)}>×</ResolveInspectorIconButton>}>
          {onSelectNode ? <button type="button" className="node-workspace-breadcrumb-link" onClick={event => {
            if (event.detail > 0) event.currentTarget.blur(); onSelectNode(edge.fromNodeId);
          }}>{labelForNode(edge.fromNodeId)} · {edge.fromPortId}</button> : <span>{labelForNode(edge.fromNodeId)} · {edge.fromPortId}</span>}
        </ResolveInspectorRow>)}
      </div>;
    })}
    {!node.inputs.length && <p className="face-cable-hint">{t('No inputs')}</p>}
    {node.outputs.map(port => <ResolveInspectorRow key={port.id} label={nodeText(port.label)} title={t(describeNodePort(port).description)}>
      <span>{plural(graph.edges.filter(edge => edge.fromNodeId === nodeId && edge.fromPortId === port.id).length, '{count} connections', '{count} connections')}</span>
    </ResolveInspectorRow>)}
  </ResolveInspectorSection></div>;
}
