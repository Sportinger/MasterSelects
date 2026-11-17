import type { ColorEdge, ColorGradeVersion } from './colorCorrection';

/**
 * Serial-chain edits of a color graph. The renderer only grades nodes on a path from the input to the
 * output, so a node that is added, shared or held back per clip must be spliced into that path;
 * otherwise it is silently ignored (or, when the output loses its last edge, the whole grade drops).
 * Key edges (`key-*` ports) are side inputs and never part of the chain.
 */

const isKeyEdge = (edge: ColorEdge) => edge.fromPort.startsWith('key-') || edge.toPort.startsWith('key-');

function outputId(version: ColorGradeVersion): string | undefined {
  return version.nodes.find(node => node.id === version.outputNodeId)?.id
    ?? version.nodes.find(node => node.type === 'output')?.id;
}

function edge(fromNodeId: string, toNodeId: string): ColorEdge {
  return { id: `edge_${fromNodeId}_${toNodeId}`, fromNodeId, fromPort: 'out', toNodeId, toPort: 'in' };
}

/** The last node of the main chain that starts at the input (the input itself when nothing follows). */
function chainTail(version: ColorGradeVersion, skip: ReadonlySet<string>): string | undefined {
  const input = version.nodes.find(node => node.type === 'input')?.id;
  const output = outputId(version);
  if (!input) return undefined;
  let current = input;
  const seen = new Set<string>([input]);
  for (;;) {
    const next = version.edges.find(candidate => !isKeyEdge(candidate) && candidate.fromNodeId === current
      && candidate.toNodeId !== output && !skip.has(candidate.toNodeId) && !seen.has(candidate.toNodeId));
    if (!next) return current;
    current = next.toNodeId;
    seen.add(current);
  }
}

/** Splices `nodeId` in front of the output: whatever fed the output now feeds the node. */
export function appendNodeToChain(version: ColorGradeVersion, nodeId: string): ColorGradeVersion {
  const output = outputId(version);
  if (!output || nodeId === output) return version;
  const edges = version.edges.filter(candidate => isKeyEdge(candidate) || (candidate.fromNodeId !== nodeId && candidate.toNodeId !== nodeId));
  const intoOutput = edges.filter(candidate => !isKeyEdge(candidate) && candidate.toNodeId === output);
  const feeders = intoOutput.length > 0
    ? intoOutput.map(candidate => candidate.fromNodeId)
    : [chainTail({ ...version, edges }, new Set([nodeId]))].filter((id): id is string => Boolean(id));
  return {
    ...version,
    edges: [
      ...edges.filter(candidate => !intoOutput.includes(candidate)),
      ...feeders.map(from => edge(from, nodeId)),
      edge(nodeId, output),
    ],
  };
}

/** Takes nodes out of the chain and bridges the gap, so the remaining nodes stay connected. */
export function removeNodesFromChain(version: ColorGradeVersion, nodeIds: ReadonlySet<string>): ColorGradeVersion {
  if (nodeIds.size === 0) return version;
  let edges = version.edges;
  for (const nodeId of nodeIds) {
    const into = edges.filter(candidate => !isKeyEdge(candidate) && candidate.toNodeId === nodeId).map(candidate => candidate.fromNodeId);
    const outOf = edges.filter(candidate => !isKeyEdge(candidate) && candidate.fromNodeId === nodeId);
    edges = edges.filter(candidate => candidate.fromNodeId !== nodeId && candidate.toNodeId !== nodeId);
    for (const from of into) for (const out of outOf) {
      if (!edges.some(candidate => candidate.fromNodeId === from && candidate.toNodeId === out.toNodeId && candidate.toPort === out.toPort)) {
        edges = [...edges, { ...edge(from, out.toNodeId), toPort: out.toPort }];
      }
    }
  }
  return { ...version, nodes: version.nodes.filter(node => !nodeIds.has(node.id)), edges };
}

/** True when the output is reached from the input along the main chain. */
export function chainReachesOutput(version: ColorGradeVersion): boolean {
  const output = outputId(version);
  const tail = chainTail(version, new Set());
  return Boolean(output && tail && version.edges.some(candidate => !isKeyEdge(candidate) && candidate.fromNodeId === tail && candidate.toNodeId === output));
}
