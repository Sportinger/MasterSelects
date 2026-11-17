import { describe, expect, it } from 'vitest';
import { appendNodeToChain, chainReachesOutput, removeNodesFromChain } from '../../src/types/colorGraphChain';
import { createColorNode, createDefaultColorCorrectionState, getActiveColorVersion, getOrderedRuntimeNodes, type ColorGradeVersion } from '../../src/types/colorCorrection';
import { applyRemoteColorGrade, extractRemoteColorGrade } from '../../src/types/colorGradeOwnership';

const base = (): ColorGradeVersion => getActiveColorVersion(createDefaultColorCorrectionState())!;
const withNode = (version: ColorGradeVersion, id: string, scope?: 'clip'): ColorGradeVersion => {
  const output = version.nodes.filter(node => node.type === 'output');
  const node = { ...createColorNode('primary', id), name: id, ...(scope ? { scope } : {}) };
  return appendNodeToChain({ ...version, nodes: [...version.nodes.filter(n => n.type !== 'output'), node, ...output] }, id);
};
const rendered = (version: ColorGradeVersion) => getOrderedRuntimeNodes(version).map(node => node.id);

describe('color graph chain', () => {
  it('splices an added node in front of the output so it renders', () => {
    const version = withNode(base(), 'second');
    expect(rendered(version)).toEqual(['node_primary', 'second']);
    expect(chainReachesOutput(version)).toBe(true);
  });

  it('bridges the gap when a node leaves the chain', () => {
    const version = removeNodesFromChain(withNode(withNode(base(), 'b'), 'c'), new Set(['b']));
    expect(rendered(version)).toEqual(['node_primary', 'c']);
  });

  it('keeps the shared grade rendering when a node becomes clip-only, and the clip renders its own node last', () => {
    const owner = withNode(withNode(base(), 'mine', 'clip'), 'shared-after');
    const state = { ...createDefaultColorCorrectionState(), versions: [owner] };
    const shared = extractRemoteColorGrade(state);
    expect(rendered(shared.versions[0])).toEqual(['node_primary', 'shared-after']);
    const back = applyRemoteColorGrade(state, shared);
    expect(rendered(getActiveColorVersion(back)!)).toEqual(['node_primary', 'shared-after', 'mine']);
  });

  it('reconnects a chain whose output lost its feed', () => {
    const broken = { ...base(), edges: base().edges.filter(edge => edge.toNodeId !== 'node_output') };
    expect(rendered(broken)).toEqual([]);
    const fixed = appendNodeToChain({ ...broken, nodes: [...broken.nodes.slice(0, -1), createColorNode('primary', 'x'), broken.nodes.at(-1)!] }, 'x');
    expect(rendered(fixed)).toEqual(['node_primary', 'x']);
  });
});
