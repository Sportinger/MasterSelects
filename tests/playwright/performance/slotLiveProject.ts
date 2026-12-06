import type { Page } from '@playwright/test'
import type { BridgeClient } from '../fixtures/bridgeClient'
import sharp from 'sharp'
import { glbBoxModel } from '../fixtures/glbBoxModel'
import { ensureTestMedia } from '../fixtures/testMediaStore'

/**
 * The show-shaped test project for the Slot Grid live benchmark, built through the
 * Dev Bridge (arrangement only) plus two store calls the bridge has no tool for
 * (camera clip, slot assignment). Shape of the owner's show project:
 *
 * - three "noise" compositions (3840x2160, 25 fps), each ten full-frame solids with
 *   the `analog-signal-lab` effect, one mask each (rectangle/ellipse alternating) and
 *   opacity 0.6 so every layer contributes; each composition has one dominant hue
 *   (red, green, blue) a pixel probe can tell apart;
 * - one 3D composition: two GLB boxes (yellow, flat material) and a camera clip;
 * - one nested composition: the three noise compositions as composition clips, each
 *   squeezed into a vertical third (left red, middle green, right blue);
 * - one image control composition: a single full-frame magenta PNG, a source type the
 *   background (live) slot path supports, so live-path latency is measurable even where
 *   that path does not render solids, 3D or nested compositions.
 *
 * The compositions are assigned to Slot Grid row A (A1..A6), so they all trigger on
 * layer A and replace each other there.
 */

export const COMP_WIDTH = 3840
export const COMP_HEIGHT = 2160
export const COMP_FPS = 25
export const COMP_SECONDS = 8
export const SOLIDS_PER_NOISE_COMP = 10

export type SlotCompKey = 'noiseRed' | 'noiseGreen' | 'noiseBlue' | 'scene3d' | 'nested' | 'imageControl'

/** Signature the in-page classifier reports for each composition (see slotLiveRecorder.ts). */
export const SIGNATURE: Record<SlotCompKey, string> = {
  noiseRed: 'red',
  noiseGreen: 'green',
  noiseBlue: 'blue',
  scene3d: 'yellow',
  nested: 'rgb-thirds',
  imageControl: 'magenta',
}

export interface SlotLiveComp { key: SlotCompKey; id: string; name: string; slotIndex: number; clipCount: number }

export interface SlotLiveProject {
  comps: Record<SlotCompKey, SlotLiveComp>
  buildMs: number
  glb: string[]
}

const NOISE_COLORS: Record<'noiseRed' | 'noiseGreen' | 'noiseBlue', string[]> = {
  // Ten shades per hue, all clearly that hue.
  noiseRed: ['#e02020', '#c81818', '#f03030', '#d01010', '#b81c1c', '#e83a2a', '#c02010', '#f02818', '#d82424', '#a81414'],
  noiseGreen: ['#20d020', '#18b818', '#30e030', '#10c010', '#1cb01c', '#2ad83a', '#10b020', '#18e028', '#24c824', '#14a014'],
  noiseBlue: ['#2040e0', '#1838c8', '#3050f0', '#1030d0', '#1c34b8', '#2a48e8', '#1028c0', '#1840f0', '#2444d8', '#1424a8'],
}

const NAMES: Record<SlotCompKey, string> = {
  noiseRed: 'Noise Red',
  noiseGreen: 'Noise Green',
  noiseBlue: 'Noise Blue',
  scene3d: '3D Scene',
  nested: 'Nested Mix',
  imageControl: 'Image Control',
}

/** Slot Grid row A, columns 1..5 (slot index = row * 12 + column). */
export const SLOT_INDEX: Record<SlotCompKey, number> = { noiseRed: 0, noiseGreen: 1, noiseBlue: 2, scene3d: 3, nested: 4, imageControl: 5 }

interface TimelineState { activeCompositionId: string | null; videoTracks: Array<{ id: string; clips: Array<{ id: string; name?: string }> }> }
interface BatchResult { results?: Array<{ success: boolean; data?: Record<string, unknown>; error?: string }> }

export async function buildSlotLiveProject(page: Page, bridge: BridgeClient): Promise<SlotLiveProject> {
  const started = Date.now()
  const comps = {} as Record<SlotCompKey, SlotLiveComp>

  for (const key of ['noiseRed', 'noiseGreen', 'noiseBlue'] as const) {
    const id = await createComposition(bridge, NAMES[key])
    const tracks = await ensureVideoTracks(bridge, SOLIDS_PER_NOISE_COMP)
    const actions: Array<{ tool: string; args: Record<string, unknown> }> = []
    NOISE_COLORS[key].forEach((color, index) => {
      const solid = actions.length
      const ref = { $batchResult: { action: solid, path: 'clipId' } }
      actions.push({ tool: 'createSolidClip', args: { trackId: tracks[index], start: 0, duration: COMP_SECONDS, color, name: `${NAMES[key]} ${index + 1}` } })
      actions.push({ tool: 'addEffect', args: { clipId: ref, effectType: 'analog-signal-lab' } })
      actions.push({ tool: index % 2 === 0 ? 'addRectangleMask' : 'addEllipseMask', args: { clipId: ref } })
      actions.push({ tool: 'setTransform', args: { clipId: ref, opacity: 0.6 } })
    })
    const batch = await bridge.toolData<BatchResult>('executeBatch', { actions, staggerDelayMs: 0 }, { timeoutMs: 120_000, fetchTimeoutMs: 130_000 })
    const failed = (batch.results ?? []).filter(result => !result.success)
    if (failed.length) throw new Error(`${NAMES[key]}: ${failed.length} batch actions failed: ${failed.map(f => f.error).slice(0, 3).join(' | ')}`)
    comps[key] = { key, id, name: NAMES[key], slotIndex: SLOT_INDEX[key], clipCount: SOLIDS_PER_NOISE_COMP }
  }

  // 3D: two flat yellow GLB boxes and a camera clip.
  const models = await Promise.all([
    glbBoxModel({ color: [240, 220, 30], size: [2, 2, 2] }),
    glbBoxModel({ color: [250, 200, 20], size: [1.2, 3, 1.2] }),
  ])
  const scene3dId = await createComposition(bridge, NAMES.scene3d)
  const tracks3d = await ensureVideoTracks(bridge, 3)
  const modelClipIds: string[] = []
  for (const [index, model] of models.entries()) {
    const placed = await bridge.toolData<{ placedClips?: Array<{ clipId?: string }> }>('importLocalFiles',
      { paths: [model.path.replaceAll('\\', '/')], addToTimeline: true, trackId: tracks3d[index + 1], startTime: 0 }, { timeoutMs: 60_000 })
    const clipId = placed.placedClips?.[0]?.clipId
    if (!clipId) throw new Error(`GLB ${model.path} was not placed: ${JSON.stringify(placed).slice(0, 400)}`)
    modelClipIds.push(clipId)
  }
  await bridge.toolData('setTransform', { clipId: modelClipIds[0], x: -0.9 })
  await bridge.toolData('setTransform', { clipId: modelClipIds[1], x: 0.9 })
  const cameraClipId = await page.evaluate(async ({ trackId, seconds }) => {
    const { useTimelineStore } = await import(/* @vite-ignore */ String('/src/stores/timeline/index.ts')) as {
      useTimelineStore: { getState(): { addCameraClip(trackId: string, start: number, duration?: number, skipMediaItem?: boolean): string | null } }
    }
    return useTimelineStore.getState().addCameraClip(trackId, 0, seconds, true)
  }, { trackId: tracks3d[0], seconds: COMP_SECONDS })
  if (!cameraClipId) throw new Error('addCameraClip returned no clip id')
  comps.scene3d = { key: 'scene3d', id: scene3dId, name: NAMES.scene3d, slotIndex: SLOT_INDEX.scene3d, clipCount: 3 }

  // Nested: the noise compositions as composition clips in vertical thirds.
  const nestedId = await createComposition(bridge, NAMES.nested)
  const nestedTracks = await ensureVideoTracks(bridge, 3)
  const order = ['noiseRed', 'noiseGreen', 'noiseBlue'] as const
  for (const [index, key] of order.entries()) {
    const result = await bridge.toolData<{ clipId?: string; clip?: { id: string }; clips?: Array<{ id: string }> }>('addCompositionClip',
      { compositionId: comps[key].id, trackId: nestedTracks[index], startTime: 0 }, { timeoutMs: 60_000 })
    const clipId = result.clipId ?? result.clip?.id ?? result.clips?.[0]?.id
    if (!clipId) throw new Error(`addCompositionClip returned no clip id: ${JSON.stringify(result).slice(0, 300)}`)
    await bridge.toolData('setTransform', { clipId, x: (index - 1) * (COMP_WIDTH / 3), y: 0, scaleX: 1 / 3, scaleY: 1 })
  }
  comps.nested = { key: 'nested', id: nestedId, name: NAMES.nested, slotIndex: SLOT_INDEX.nested, clipCount: 3 }

  // Image control: one full-frame magenta PNG.
  const image = await ensureTestMedia(`slot-bench/magenta-${COMP_WIDTH}x${COMP_HEIGHT}-v1.png`, async target => {
    await sharp({ create: { width: COMP_WIDTH, height: COMP_HEIGHT, channels: 3, background: { r: 220, g: 40, b: 220 } } }).png().toFile(target)
  })
  const imageId = await createComposition(bridge, NAMES.imageControl)
  const [imageTrack] = await ensureVideoTracks(bridge, 1)
  const placedImage = await bridge.toolData<{ placedClips?: Array<{ clipId?: string }> }>('importLocalFiles',
    { paths: [image.path.replaceAll('\\', '/')], addToTimeline: true, trackId: imageTrack, startTime: 0 }, { timeoutMs: 60_000 })
  const imageClipId = placedImage.placedClips?.[0]?.clipId
  if (!imageClipId) throw new Error(`PNG was not placed: ${JSON.stringify(placedImage).slice(0, 400)}`)
  await bridge.tool('trimClip', { clipId: imageClipId, inPoint: 0, outPoint: COMP_SECONDS })
  comps.imageControl = { key: 'imageControl', id: imageId, name: NAMES.imageControl, slotIndex: SLOT_INDEX.imageControl, clipCount: 1 }

  // Slot assignment (no bridge tool): every composition onto row A.
  await page.evaluate(async (assignments) => {
    const { useMediaStore } = await import(/* @vite-ignore */ String('/src/stores/mediaStore/index.ts')) as {
      useMediaStore: { getState(): { moveSlot(compId: string, slot: number): void } }
    }
    for (const [compId, slot] of assignments) useMediaStore.getState().moveSlot(compId, slot)
  }, Object.values(comps).map(comp => [comp.id, comp.slotIndex] as [string, number]))

  return { comps, buildMs: Date.now() - started, glb: models.map(model => model.path) }
}

async function createComposition(bridge: BridgeClient, name: string): Promise<string> {
  const created = await bridge.toolData<{ compositionId?: string; id?: string }>('createComposition',
    { name, width: COMP_WIDTH, height: COMP_HEIGHT, frameRate: COMP_FPS, duration: COMP_SECONDS, openAfterCreate: true })
  const id = created.compositionId ?? created.id
  if (!id) throw new Error(`createComposition returned no id: ${JSON.stringify(created).slice(0, 300)}`)
  const state = await bridge.toolData<TimelineState>('getTimelineState')
  if (state.activeCompositionId !== id) await bridge.toolData('openComposition', { compositionId: id })
  return id
}

async function ensureVideoTracks(bridge: BridgeClient, count: number): Promise<string[]> {
  let state = await bridge.toolData<TimelineState>('getTimelineState')
  for (let missing = count - state.videoTracks.length; missing > 0; missing--) await bridge.toolData('createTrack', { type: 'video' })
  state = await bridge.toolData<TimelineState>('getTimelineState')
  if (state.videoTracks.some(track => track.clips.length > 0)) throw new Error('A new composition must start empty')
  return state.videoTracks.slice(0, count).map(track => track.id)
}
