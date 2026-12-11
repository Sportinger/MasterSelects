import type { NodeGraphPort } from '../../../../types/nodeGraph';
import { describeNodePort } from '../../../../services/nodeGraph/nodePortPresentation';
import { t } from '../../../../i18n';
import { nodeText } from '../nodeText';

function portRequirement(port: Pick<NodeGraphPort, 'metadata'>, single: string): string {
  return t('{required} · {connections}', {
    required: port.metadata?.required ? t('Required') : t('Optional'),
    connections: port.metadata?.repeated ? t('Multiple connections') : single,
  });
}

export function NodePortDetails({ port, compact = false }: { port: Pick<NodeGraphPort, 'label' | 'direction' | 'metadata'> & { type: string }; compact?: boolean }) {
  const info = describeNodePort(port), input = port.direction === 'input';
  if (compact) return <>
    <strong>{input ? t('In') : t('Out')} · {t(info.typeLabel)}</strong>
    <div className="node-port-compact-formats">{info.formatLabels.map(format => t(format)).join('; ')}</div>
    {input && <div className="node-port-detail-footer">{portRequirement(port, t('1 connection'))}</div>}
    {!input && port.metadata?.sourceArtifact && <div className="node-port-detail-footer">{port.metadata.stale ? t('Stale · rebake required') : port.metadata.available ? t('Saved data') : t('Not available yet')}</div>}
  </>;
  return <>
    <strong>{input ? t('Input') : t('Output')} · {nodeText(port.label)}</strong>
    <div className="node-port-detail-type">{t(info.typeLabel)}</div>
    <p>{t(info.description)}</p>
    <div className="node-port-detail-heading">{input ? t('Accepted formats') : t('Output formats')}</div>
    <ul>{info.formatLabels.map(format => <li key={format}>{t(format)}</li>)}</ul>
    {info.constraints?.map(text => <p key={text}>{t(text)}</p>)}
    <div className="node-port-detail-footer">{input
      ? portRequirement(port, t('One connection'))
      : t('Can feed multiple compatible inputs')}</div>
  </>;
}
