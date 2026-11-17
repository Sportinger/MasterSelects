import { describe, expect, it } from 'vitest';
import { applyRemoteColorGrade, extractRemoteColorGrade, remoteColorGradesEqual } from '../../src/types/colorGradeOwnership';
import { createDefaultColorCorrectionState, createColorNode, getActiveColorVersion, type ColorCorrectionState } from '../../src/types/colorCorrection';

function withNodes(names: Array<[string, 'clip' | undefined]>): ColorCorrectionState {
  const state = createDefaultColorCorrectionState();
  const version = getActiveColorVersion(state)!;
  const output = version.nodes.filter(node => node.type === 'output');
  const rest = version.nodes.filter(node => node.type !== 'output' && node.type !== 'primary');
  const added = names.map(([id, scope]) => ({ ...createColorNode('primary', id), name: id, ...(scope ? { scope } : {}) }));
  return { ...state, versions: [{ ...version, nodes: [...rest, ...added, ...output] }] };
}
const ids = (state: ColorCorrectionState) => getActiveColorVersion(state)!.nodes.filter(node => node.type === 'primary').map(node => node.id);

describe('clip-only nodes in a shared grade', () => {
  it('leaves clip-only nodes out of the shared grade', () => {
    const owner = withNodes([['shared', undefined], ['mine', 'clip']]);
    expect(ids(extractRemoteColorGrade(owner) as ColorCorrectionState)).toEqual(['shared']);
    // Adding or editing a clip-only node is no change to share.
    expect(remoteColorGradesEqual(extractRemoteColorGrade(owner), extractRemoteColorGrade(withNodes([['shared', undefined]])))).toBe(true);
  });

  it('keeps a peer clip-only node after the shared nodes when the shared grade changes', () => {
    const peer = withNodes([['shared', undefined], ['peer-own', 'clip']]);
    const owner = withNodes([['shared', undefined], ['new-shared', undefined]]);
    const next = applyRemoteColorGrade(peer, extractRemoteColorGrade(owner));
    expect(ids(next)).toEqual(['shared', 'new-shared', 'peer-own']);
    expect(getActiveColorVersion(next)!.nodes.at(-1)!.type).toBe('output');
  });

  it('keeps each clip on its own active version', () => {
    const owner = withNodes([['shared', undefined]]);
    const second = { ...getActiveColorVersion(owner)!, id: 'normal', name: 'Normal' };
    const ownerTwo = { ...owner, versions: [...owner.versions, second] };
    const peer = { ...ownerTwo, activeVersionId: 'normal' };
    expect(applyRemoteColorGrade(peer, extractRemoteColorGrade(ownerTwo)).activeVersionId).toBe('normal');
    expect(applyRemoteColorGrade(undefined, extractRemoteColorGrade(ownerTwo)).activeVersionId).toBe(ownerTwo.activeVersionId);
  });
});
