import type { getCategoriesWithEffects } from '../../../../effects';
import type { OperatorDefinition } from '../../../../types/operatorGraph';
import { collapseOperatorFamilies, groupOperatorMenu, menuFamilyKey, NODE_CATEGORIES, type NodeCategoryId } from '../../../../services/operators/operatorTaxonomy';
import { catalogText } from '../../../../services/nodeGraph/catalogText';
import { CONTROL_OPERATORS } from '../../../../services/parameterSources/controlOperators';
import type { NodeMenuEntry } from './NodeMenuTree';
import { t } from '../../../../i18n';
import { nodeText } from '../nodeText';

export interface GraphTarget {
  effectId: string; effectName: string; operators: readonly OperatorDefinition[]; onAdd: (operatorId: string) => void;
  /** Short graph name used to tell same-named nodes apart. */
  graphLabel?: string;
}

export interface NodeContextMenuSources {
  clipStages: {
    canAddVisual: boolean; canAddKeyframes: boolean;
    onAddAI: () => void; onAddKeyframes: () => void; onAddStage: (stage: 'transform' | 'mask' | 'color') => void;
  };
  effects: { groups: ReturnType<typeof getCategoriesWithEffects>; onAdd: (effectType: string) => void };
  /**
   * Graphs that can receive nodes, in priority order: the effect under the pointer
   * or selection first, then the clip's graphs by kind (existing or created on use).
   * The menu lists every node of every graph; each goes to the first graph accepting it.
   */
  graphs: { owners: readonly GraphTarget[] };
  controls?: { disabled: boolean; onAdd: (operatorId: string) => void };
  /** An empty, hand-sized effect space at the pointer; nodes are added into it later. */
  emptyEffect?: { disabled: boolean; onAdd: () => void };
}

// Titles are shown translated; keywords keep the English text too, so either language finds the entry.
const describe = (id: string, fallback?: string) => {
  const text = catalogText(id), description = text.description ?? fallback;
  const shown = description === undefined ? undefined : t(description);
  return { title: shown, keywords: `${description ?? ''} ${shown && shown !== description ? shown : ''} ${text.tags.join(' ')}` };
};

/** Clip-level nodes (stages, controls) sit in the same categories as graph nodes. */
const CLIP_STAGE_CATEGORY: Record<string, NodeCategoryId> = { ai: 'inputs', keyframes: 'values', transform: 'coordinates', mask: 'color', color: 'color' };
const TIME_CONTROLS = new Set(['control.noise', 'control.envelope', 'control.marker-trigger', 'control.ballistic', 'rig.gait-cycle',
  'rig.contact-trigger']);
const GEOMETRY_CONTROLS = new Set(['control.ik-two-bone', 'rig.limb-ik', 'rig.attach']);
const controlCategory = (id: string): NodeCategoryId => id.startsWith('math.') || id === 'control.remap' ? 'math'
  : GEOMETRY_CONTROLS.has(id) ? 'geometry' : TIME_CONTROLS.has(id) ? 'time' : 'values';

/** Nodes or node groups of the given graphs by category; clip-level items join their categories. */
function layerMenu(owners: readonly GraphTarget[], id: string, label: string, groups: boolean,
  clipItems: ReadonlyMap<NodeCategoryId, NodeMenuEntry[]> = new Map()): NodeMenuEntry {
  // One entry per family across all graphs; the first graph offering it receives the node.
  const routed = new Map<string, GraphTarget>();
  const operators: OperatorDefinition[] = [];
  for (const owner of owners) for (const operator of collapseOperatorFamilies(owner.operators.filter(candidate => Boolean(candidate.composition) === groups))) {
    const key = `${menuFamilyKey(operator)}|${operator.label}`;
    if (routed.has(key)) continue;
    routed.set(key, owner); routed.set(operator.id, owner); operators.push(operator);
  }
  const categories = groupOperatorMenu(operators, { advanced: true });
  const children = NODE_CATEGORIES.flatMap((category): NodeMenuEntry[] => {
    const local = clipItems.get(category.id) ?? [];
    const found = categories.find(group => group.id === category.id);
    // Same-named nodes of different graphs (e.g. Drag of splats and of a swarm) name their graph.
    const labelCount = new Map<string, number>();
    for (const operator of found?.entries ?? []) labelCount.set(operator.label, (labelCount.get(operator.label) ?? 0) + 1);
    const graphEntries: NodeMenuEntry[] = (found?.entries ?? []).map(operator => {
      const owner = routed.get(operator.id)!, text = describe(operator.id, operator.description);
      const name = nodeText(operator.label);
      const label = labelCount.get(operator.label)! > 1
        ? t('{name} ({graph})', { name, graph: owner.graphLabel ? t(owner.graphLabel) : owner.effectName }) : name;
      return { kind: 'item' as const, id: `${id}:${operator.id}`, label,
        title: t('{description}\nAdds to {target}.', { description: text.title ?? name, target: owner.effectName }),
        keywords: `${operator.id} ${operator.label} ${label} ${category.label} ${t(category.label)} ${owner.effectName} ${text.keywords}`, onSelect: () => owner.onAdd(operator.id) };
    });
    if (!local.length && !graphEntries.length) return [];
    return [{ kind: 'submenu', id: `${id}:${category.id}`, label: t(category.label), children: [...local, ...graphEntries] }];
  });
  return { kind: 'submenu', id, label, disabled: !children.length, children,
    title: children.length ? undefined : groups ? t('This clip cannot hold node groups') : t('This clip cannot hold nodes') };
}

/** Right-clicked cable: every node and node group of its graph, placed between the cable's ends. */
export function buildCableInsertEntries(graph: GraphTarget): NodeMenuEntry[] {
  return [layerMenu([graph], 'cable-nodes', t('Nodes'), false), layerMenu([graph], 'cable-node-groups', t('Node Groups'), true)]
    .filter(entry => entry.kind !== 'submenu' || !entry.disabled);
}

/**
 * Everything the workspace can add, in three menus: Nodes and Node Groups by
 * category, then Effects by look. Graph nodes go into the effect under the
 * pointer, or into a chosen effect graph of the clip.
 */
export function buildNodeContextMenuEntries(sources: NodeContextMenuSources): NodeMenuEntry[] {
  const { clipStages: stages, effects, graphs, controls, emptyEffect } = sources;
  const clipItems = new Map<NodeCategoryId, NodeMenuEntry[]>();
  const addClipItem = (category: NodeCategoryId, entry: NodeMenuEntry) => clipItems.set(category, [...(clipItems.get(category) ?? []), entry]);
  const stage = (id: string, label: string, disabled: boolean, onSelect: () => void) =>
    addClipItem(CLIP_STAGE_CATEGORY[id], { kind: 'item', id: `stage:${id}`, label, disabled, onSelect, ...describe(`builtin:${id}`) });
  stage('ai', t('AI'), false, stages.onAddAI);
  stage('keyframes', t('Keyframes'), !stages.canAddKeyframes, stages.onAddKeyframes);
  stage('transform', t('Transform'), !stages.canAddVisual, () => stages.onAddStage('transform'));
  stage('mask', t('Mask'), !stages.canAddVisual, () => stages.onAddStage('mask'));
  stage('color', t('Color Grade'), !stages.canAddVisual, () => stages.onAddStage('color'));
  if (controls) for (const operator of CONTROL_OPERATORS) {
    const text = describe(`control:${operator.id}`, operator.description);
    addClipItem(controlCategory(operator.id), { kind: 'item', id: `control:${operator.id}`, label: t('{name} (Control)', { name: nodeText(operator.label) }), title: text.title,
      disabled: controls.disabled, keywords: `control parameter source ${text.keywords}`, onSelect: () => controls.onAdd(operator.id) });
  }

  return [
    layerMenu(graphs.owners, 'nodes', t('Nodes'), false, clipItems),
    layerMenu(graphs.owners, 'node-groups', t('Node Groups'), true),
    { kind: 'submenu', id: 'effects', label: t('Effects'), children: effects.groups.map(group => ({
      kind: 'submenu' as const, id: `effects:${group.group}`, label: t(group.category),
      children: group.effects.map(effect => {
        const text = describe(`effect:${effect.id}`);
        return { kind: 'item' as const, id: `effect:${effect.id}`, label: t(effect.name), title: text.title,
          keywords: `${effect.id} ${effect.name} ${group.category} ${t(group.category)} ${text.keywords}`, onSelect: () => effects.onAdd(effect.id) };
      }),
    })) },
    ...(emptyEffect ? [{ kind: 'item' as const, id: 'empty-effect', label: t('Empty Effect'), disabled: emptyEffect.disabled,
      title: t('An empty effect space at the pointer. Resize it by its corner while it is empty, then add nodes into it.'),
      keywords: 'empty effect space frame group blank new container', onSelect: emptyEffect.onAdd }] : []),
  ];
}
