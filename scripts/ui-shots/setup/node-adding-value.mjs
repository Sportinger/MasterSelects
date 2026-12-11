// Docs picture setup for docs/Features/Node-Adding.md ("Show a value in the Effects tab"): an Empty Effect
// on the selected clip with one Value card, exposed to the Effects tab as "Strength", and the effect switched on.
export default async function (docShot) {
  const { useTimelineStore } = await docShot.importApp('/src/stores/timeline/index.ts');
  const { createEmptyEffect } = await docShot.importApp('/src/services/operators/imageNodeGraphEffect.ts');
  const { executeAITool } = await docShot.importApp('/src/services/aiTools/index.ts');
  const clipId = useTimelineStore.getState().clips.find(clip => clip.trackId?.length)?.id;
  const effectId = createEmptyEffect(clipId, { x: 0, y: 420 });
  const run = async (args) => {
    const result = await executeAITool('editOperatorGraph', { clipId, effectId, ...args }, 'devBridge');
    if (!result.success) throw new Error(`editOperatorGraph ${args.action}: ${result.error}`);
  };
  await run({ action: 'add', operatorId: 'values.number', nodeId: 'strength', params: { value: 0.6 } });
  await run({ action: 'expose', nodeId: 'strength', exposed: true, label: 'Strength' });
  useTimelineStore.getState().setClipEffectEnabled(clipId, effectId, true);
  return effectId;
}
