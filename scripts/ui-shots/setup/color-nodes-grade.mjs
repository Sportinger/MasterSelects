// Docs picture setup for docs/Features/Color-Nodes.md: a grade on the selected clip (or args.clipId).
// args.corrections: [{ name, exposure?, saturation?, temperature?, windowSize?: { width, height },
//   ellipse?: { x, y, width, height } }] wired Input → … → Output in order;
// args.row: spacing to line Input, the corrections and Output up in one row (graph pictures);
// args.unconnected: the name of one more correction that is added but left off the path to Output.
export default async function (docShot, args = {}) {
  const { useTimelineStore } = await docShot.importApp('/src/stores/timeline/index.ts');
  const { getActiveColorVersion, isColorGradeNode } = await docShot.importApp('/src/types/colorCorrection.ts');
  const store = () => useTimelineStore.getState();
  const clipId = args.clipId ?? store().selectedClipIds?.[0] ?? store().clips.find(clip => clip.trackId?.length)?.id;
  if (!clipId) throw new Error('color-nodes-grade: no clip');
  store().ensureColorCorrection(clipId);
  const version = () => getActiveColorVersion(store().clips.find(clip => clip.id === clipId).colorCorrection);
  const versionId = version().id;
  const corrections = args.corrections ?? [{ name: 'Camera match' }];
  const ids = [];
  for (const [index, correction] of corrections.entries()) {
    const nodeId = index === 0 ? version().nodes.find(isColorGradeNode).id : store().addColorNode(clipId, 'primary');
    if (correction.name) store().renameColorNode(clipId, nodeId, correction.name);
    const set = (key, value) => store().updateColorNodeParam(clipId, versionId, nodeId, key, value);
    if (correction.exposure !== undefined) set('exposure', correction.exposure);
    if (correction.saturation !== undefined) set('saturation', correction.saturation);
    if (correction.temperature !== undefined) set('temperature', correction.temperature);
    if (correction.windowSize) {
      // Size only, shape stays Whole: choosing Ellipse later starts from this size.
      set('windowWidth', correction.windowSize.width);
      set('windowHeight', correction.windowSize.height);
    }
    if (correction.ellipse) {
      set('windowShape', 1);
      set('windowX', correction.ellipse.x);
      set('windowY', correction.ellipse.y);
      set('windowWidth', correction.ellipse.width);
      set('windowHeight', correction.ellipse.height);
    }
    ids.push(nodeId);
  }
  if (args.unconnected) {
    const nodeId = store().addColorNode(clipId, 'primary');
    store().renameColorNode(clipId, nodeId, args.unconnected);
    // Take the new correction off the path again: drop its cables, then wire the last correction to Output.
    for (const edge of version().edges.filter(edge => edge.fromNodeId === nodeId || edge.toNodeId === nodeId)) {
      store().removeColorEdge(clipId, edge.id);
    }
    const output = version().nodes.find(node => node.type === 'output').id;
    store().connectColorNodes(clipId, ids.at(-1), output);
    if (!version().edges.some(edge => edge.fromNodeId === ids.at(-1) && edge.toNodeId === output)) {
      throw new Error('color-nodes-grade: could not wire the last correction to Output');
    }
  }
  if (args.row) {
    // Input, the corrections in order and Output side by side, so the picture reads left to right.
    const nodes = version().nodes;
    const row = [nodes.find(node => node.type === 'input').id, ...ids, nodes.find(node => node.type === 'output').id];
    row.forEach((nodeId, index) => store().moveColorNode(clipId, nodeId, { x: index * args.row, y: 80 }));
  }
  store().selectColorNode(clipId, ids.at(-1));
  return clipId;
}
