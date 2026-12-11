import type { NodeGraphPort } from '../../../../types/nodeGraph';
import { describeNodePort } from '../../../../services/nodeGraph/nodePortPresentation';
import { t } from '../../../../i18n';

export function NodePortDetails({ port, compact = false }: { port: Pick<NodeGraphPort, 'label' | 'direction' | 'metadata'> & { type: string }; compact?: boolean }) {
  const info = describeNodePort(port), input = port.direction === 'input';
  if (compact) return <>
    <strong>{input ? t('In') : t('Out')} · {info.typeLabel}</strong>
    <div className="node-port-compact-formats">{info.formatLabels.join('; ')}</div>
    {input && <div className="node-port-detail-footer">{port.metadata?.required ? 'Required' : 'Optional'} · {port.metadata?.repeated ? 'Multiple connections' : '1 connection'}</div>}
    {!input && port.metadata?.sourceArtifact && <div className="node-port-detail-footer">{port.metadata.stale ? t('Stale · rebake required') : port.metadata.available ? t('Saved data') : t('Not available yet')}</div>}
  </>;
  return <>
    <strong>{input ? t('Input') : t('Output')} · {port.label}</strong>
    <div className="node-port-detail-type">{info.typeLabel}</div>
    <p>{info.description}</p>
    <div className="node-port-detail-heading">{input ? t('Accepted formats') : t('Output formats')}</div>
    <ul>{info.formatLabels.map(format => <li key={format}>{format}</li>)}</ul>
    {info.constraints?.map(text => <p key={text}>{text}</p>)}
    <div className="node-port-detail-footer">{input
      ? `${port.metadata?.required ? 'Required' : 'Optional'} · ${port.metadata?.repeated ? 'Multiple connections' : 'One connection'}`
      : t('Can feed multiple compatible inputs')}</div>
  </>;
}
