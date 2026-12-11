import { useMemo, useState } from 'react';
import { listNodeCatalog } from '../../../../services/operators/operatorCatalog';
import { signalFormatLabel } from '../../../../services/operators/portContracts';
import { NODE_CATEGORIES } from '../../../../services/operators/operatorTaxonomy';
import { EFFECT_GROUPS } from '../../../../effects/effectCatalogGroups';
import { useSettingsStore } from '../../../../stores/settingsStore';
import { NodePortDetails } from '../canvas/NodePortDetails';
import { ResolveInspectorSection, ResolveInspectorRow } from '../../properties/resolveInspector/ResolveInspectorPrimitives';
import { InspectorSelect } from '../../../inspector/InspectorSelect';
import './NodeCatalog.css';
import { msg, plural, t } from '../../../../i18n';
import { nodeText } from '../nodeText';

// Domain names are data (entry.domains); they are shown through t().
const DOMAINS = [msg('Image'), msg('3D'), msg('Curves'), msg('Splat'), msg('Audio'), msg('Flock'), msg('Clip effects')];
const CATEGORY_ORDER: readonly string[] = [...NODE_CATEGORIES.map(category => category.label), ...EFFECT_GROUPS.map(group => group.label)];
const rank = (category: string) => { const index = CATEGORY_ORDER.indexOf(category); return index < 0 ? CATEGORY_ORDER.length : index; };

/** Default value, range and whether the parameter can be keyframed. */
function parameterSummary(p: { default: unknown; min?: number; max?: number; animatable?: boolean }): string {
  const value = `${String(p.default)}${p.min !== undefined || p.max !== undefined ? ` · ${p.min ?? '−∞'}–${p.max ?? '∞'}` : ''}`;
  return p.animatable ? t('{value} · keyframes', { value }) : value;
}

export function NodeCatalog({ width }: { width: number }) {
  const entries = useMemo(() => listNodeCatalog(), []);
  const advanced = useSettingsStore(state => state.nodeAdvancedCatalog);
  const setAdvanced = useSettingsStore(state => state.setNodeAdvancedCatalog);
  const [query, setQuery] = useState(''), [domain, setDomain] = useState('');
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = entries.filter(e => e.visibility !== 'internal'
    && (!domain || e.domains.includes(domain))
    && terms.every(term => `${e.id} ${e.label} ${nodeText(e.label)} ${e.description} ${t(e.description)} ${e.category} ${t(e.category)} ${e.tags.join(' ')} ${[...e.inputs, ...e.outputs].map(p => `${p.type} ${p.contract?.formats.map(signalFormatLabel).join(' ')}`).join(' ')}`.toLowerCase().includes(term)));
  const sections = [...new Set(filtered.map(entry => entry.category))].toSorted((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return <aside className="node-workspace-inspector node-catalog" style={{ width, minWidth: width }} aria-label={t('Node catalog')}>
    <div className="node-workspace-inspector-header"><h3>{t('Node catalog')}</h3><p>{t('Nodes, node groups and effects by graph and category.')}</p></div>
    <input type="search" className="operator-group-name" aria-label={t('Search node catalog')} placeholder={t('Search names, uses or signal types…')} value={query} onChange={e => setQuery(e.target.value)} />
    <InspectorSelect ariaLabel={t('Node catalog graph')} value={domain} options={[{ value: '', label: t('All graphs') }, ...DOMAINS.map(value => ({ value, label: t(value) }))]} onChange={setDomain} />
    <label className="node-catalog-advanced">
      <input type="checkbox" checked={advanced} onChange={event => setAdvanced(event.target.checked)} />
      {t('Technical details')}
    </label>
    <p className="face-cable-hint" role="status">{plural(filtered.length, '{count} entries', '{count} entries')}</p>
    {sections.map(section => <div key={section} className="node-catalog-section">
      <h4 className="node-catalog-section-title">{t(section)}</h4>
      {filtered.filter(entry => entry.category === section).map(entry => <ResolveInspectorSection key={entry.id} title={nodeText(entry.label)} defaultOpen={false}>
        <p className="face-cable-hint">{t(entry.description)}</p>
        <p className="face-cable-hint">{t('Graphs: {graphs}', { graphs: entry.domains.map(name => t(name)).join(', ') })}</p>
        <code>{entry.id}</code>
        {advanced && <>
          <ResolveInspectorRow label={t('Family')}><span>{entry.family}</span></ResolveInspectorRow>
          <ResolveInspectorRow label={t('Execution')}><span>{entry.backend} · {entry.fusion}</span></ResolveInspectorRow>
          <ResolveInspectorRow label={t('State')}><span>{entry.state} · {entry.invalidation}</span></ResolveInspectorRow>
          <ResolveInspectorRow label={t('Consumers')}><span>{entry.users.length > 0 ? entry.users.join(', ') : t('unknown')}</span></ResolveInspectorRow>
        </>}
        {entry.sharedOperator && <p className="face-cable-hint">{t('Shared: {name}', { name: entry.sharedOperator })}</p>}
        {(['input', 'output'] as const).flatMap(direction => (direction === 'input' ? entry.inputs : entry.outputs).map(p =>
          <div key={`${direction}:${p.id}`} className="node-catalog-port"><NodePortDetails port={{ ...p, direction, metadata: { contract: p.contract, required: p.required, repeated: p.repeated } }} /></div>))}
        {entry.parameters.map(p => <ResolveInspectorRow key={`param:${p.id}`} label={t(p.label)}><span>{parameterSummary(p)}</span></ResolveInspectorRow>)}
      </ResolveInspectorSection>)}
    </div>)}
  </aside>;
}
