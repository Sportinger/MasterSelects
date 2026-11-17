/**
 * Effects of label-colored adjustment layers: like their grade (synchronizeLabelGroupGrade), the
 * effect stack of an adjustment layer is shared by all adjustment layers with the same label color
 * on the same track. Editing, adding, removing, bypassing or reordering an effect on one of them
 * applies to the whole group; per-clip extras belong on another track (2026-11-16, Roman).
 */
export interface LabelGroupEffectClipLike {
  id: string;
  trackId: string;
  labelColor?: string;
  source?: { type?: string } | null;
  effects: readonly unknown[];
}

export function isLabelGroupAdjustmentClip(clip: LabelGroupEffectClipLike | undefined): clip is LabelGroupEffectClipLike {
  return Boolean(clip && clip.labelColor && clip.labelColor !== 'none' && clip.source?.type === 'motion-adjustment');
}

export function synchronizeLabelGroupEffects<T extends LabelGroupEffectClipLike>(clips: T[], clipId: string): T[] {
  const target = clips.find(clip => clip.id === clipId);
  if (!isLabelGroupAdjustmentClip(target)) return clips;
  const signature = JSON.stringify(target.effects);
  let changed = false;
  const next = clips.map(clip => {
    if (clip.id === clipId || clip.trackId !== target.trackId || clip.labelColor !== target.labelColor
      || clip.source?.type !== 'motion-adjustment' || JSON.stringify(clip.effects) === signature) return clip;
    changed = true;
    return { ...clip, effects: structuredClone(target.effects) as T['effects'] };
  });
  return changed ? next : clips;
}

/** Number of other adjustment layers that share `clipId`'s grade and effects. */
export function countLabelGroupPeers(clips: readonly LabelGroupEffectClipLike[], clipId: string): number {
  const target = clips.find(clip => clip.id === clipId);
  if (!isLabelGroupAdjustmentClip(target)) return 0;
  return clips.filter(clip => clip.id !== clipId && clip.trackId === target.trackId
    && clip.labelColor === target.labelColor && clip.source?.type === 'motion-adjustment').length;
}

/**
 * Switching an adjustment layer to another label color switches its look, like a multicam angle for
 * color: it adopts the grade and effect stack of an existing layer with that color on its track.
 * A color nobody on the track uses yet keeps the layer's own look, which then defines the group.
 */
export function adoptLabelGroupLook<T extends LabelGroupEffectClipLike & { colorCorrection?: unknown }>(
  clips: T[],
  clipId: string,
  copyGrade: (target: T['colorCorrection'], source: NonNullable<T['colorCorrection']>) => T['colorCorrection'],
): T[] {
  const target = clips.find(clip => clip.id === clipId);
  if (!isLabelGroupAdjustmentClip(target)) return clips;
  const peer = clips.find(clip => clip.id !== clipId && clip.trackId === target.trackId
    && clip.labelColor === target.labelColor && clip.source?.type === 'motion-adjustment');
  if (!peer) return clips;
  return clips.map(clip => clip.id !== clipId ? clip : {
    ...clip,
    effects: structuredClone(peer.effects) as T['effects'],
    colorCorrection: peer.colorCorrection ? copyGrade(clip.colorCorrection, peer.colorCorrection as NonNullable<T['colorCorrection']>) : clip.colorCorrection,
  });
}
