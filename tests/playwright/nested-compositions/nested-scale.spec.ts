import { randomUUID } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { expect, test, type Page } from '@playwright/test'
import sharp from 'sharp'
import { EditorPage } from '../fixtures/editorPage'
import { warmGpu } from '../fixtures/frameCodeProject'
import type { BridgeClient } from '../fixtures/bridgeClient'
import { ExportDriver } from '../drivers/ExportDriver'
import { decodeVideoArtifactFrames } from '../assertions/videoArtifactFrameAssertions'

/**
 * Geometry of nested compositions: the inner composition covers the rectangle its
 * transform and the native-pixel rule give (layer scale 1 = one source pixel per
 * composition pixel, src/utils/sourcePixelScale.ts), in every path that draws it.
 *
 * Each case is three compositions: an inner one (red full-frame solid, yellow marker
 * solid in its top-left quarter), a middle one (blue full-frame solid under the inner
 * composition clip, which is offset and scaled to half its fit), and an outer one with
 * the middle composition clip fitted. The preview is read as pixels (canvas
 * screenshot) and the exports are decoded; the red, yellow and blue bounding boxes
 * must match the rectangles computed from the parameters.
 *
 * Live slots and warm decks play the middle composition as the program picture: it
 * fits the program frame (services/layerPlayback/slotRigRender.ts).
 *
 * Defect found 2026-12-06 (NESTED_SLOT_NATIVE_SCALE), fixed: a live slot whose
 * composition was larger than the program frame drew at native pixels, a 3840×2160
 * slot in a 1920×1080 program twice as large, so its inner compositions looked twice
 * as wide (and the Slot Grid latency bench could not see its "Nested" composition).
 *
 * Run: MASTERSELECTS_E2E_HEADLESS=1 MASTERSELECTS_E2E_PORT=<free port>
 *      npx playwright test tests/playwright/nested-compositions/nested-scale.spec.ts
 */

interface Size { width: number; height: number }
interface Rect { x0: number; y0: number; x1: number; y1: number }
interface Boxes { image: Size; red: Rect | null; yellow: Rect | null; blue: Rect | null }
interface TimelineState { activeCompositionId: string | null; videoTracks: Array<{ id: string; clips: Array<{ id: string }> }> }

interface GeometryCase { key: string; outer: Size; middle: Size; inner: Size }
interface BuiltCase extends GeometryCase { outerId: string; middleId: string; innerScale: number; innerOffset: { x: number; y: number }; middleScale: number }

const HD: Size = { width: 1920, height: 1080 }
const UHD: Size = { width: 3840, height: 2160 }
const SECONDS = 2

const CASES: GeometryCase[] = [
  { key: '4k-in-4k-in-1080', outer: HD, middle: UHD, inner: UHD },
  { key: '1080-in-4k-in-1080', outer: HD, middle: UHD, inner: HD },
  { key: '4k-in-4k-in-4k', outer: UHD, middle: UHD, inner: UHD },
  { key: '1080-in-1080-in-4k', outer: UHD, middle: HD, inner: HD },
  // Non-16:9 and odd sizes: a 4:5 outer, a square middle, an odd inner.
  { key: 'odd', outer: { width: 1080, height: 1350 }, middle: { width: 2000, height: 2000 }, inner: { width: 1001, height: 777 } },
]

/** Slot geometry: the middle composition of a case as a live slot in a program frame. */
const SLOT_CASES: Array<{ key: string; caseKey: string; program: Size }> = [
  { key: '4k-slot-in-1080-program', caseKey: '4k-in-4k-in-1080', program: HD },
  { key: '4k-slot-in-4k-program', caseKey: '4k-in-4k-in-4k', program: UHD },
  { key: '1080-slot-in-4k-program', caseKey: '1080-in-1080-in-4k', program: UHD },
  { key: 'square-slot-in-1080-program', caseKey: 'odd', program: HD },
]

const fit = (src: Size, dst: Size) => Math.min(dst.width / src.width, dst.height / src.height)

/**
 * Expected rectangles in frame pixels for the middle composition drawn centred at
 * `middleScale` (native pixels) in a frame of `frame` size.
 */
function expectedRects(c: BuiltCase, frame: Size, middleScale: number): { blue: Rect; red: Rect; yellow: Rect } {
  const mw = c.middle.width * middleScale, mh = c.middle.height * middleScale
  const blue = { x0: (frame.width - mw) / 2, y0: (frame.height - mh) / 2, x1: (frame.width + mw) / 2, y1: (frame.height + mh) / 2 }
  // Inner rect in middle pixels, then into the frame.
  const iw = c.inner.width * c.innerScale, ih = c.inner.height * c.innerScale
  const icx = c.middle.width / 2 + c.innerOffset.x, icy = c.middle.height / 2 + c.innerOffset.y
  const red = {
    x0: blue.x0 + (icx - iw / 2) * middleScale, y0: blue.y0 + (icy - ih / 2) * middleScale,
    x1: blue.x0 + (icx + iw / 2) * middleScale, y1: blue.y0 + (icy + ih / 2) * middleScale,
  }
  // Marker: the inner composition's top-left quarter.
  const yellow = { x0: red.x0, y0: red.y0, x1: red.x0 + (red.x1 - red.x0) / 4, y1: red.y0 + (red.y1 - red.y0) / 4 }
  return { blue, red, yellow }
}

async function readBoxes(png: Buffer): Promise<Boxes> {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const boxes: Record<'red' | 'yellow' | 'blue', Rect | null> = { red: null, yellow: null, blue: null }
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * info.channels
      const r = data[i], g = data[i + 1], b = data[i + 2]
      const key = r > 180 && g < 90 && b < 90 ? 'red'
        : r > 180 && g > 180 && b < 90 ? 'yellow'
          : b > 180 && r < 90 && g < 90 ? 'blue' : null
      if (!key) continue
      const box = boxes[key]
      // Pixel centres span [x, x + 1): the box is in pixel-edge coordinates.
      if (!box) boxes[key] = { x0: x, y0: y, x1: x + 1, y1: y + 1 }
      else { box.x0 = Math.min(box.x0, x); box.y0 = Math.min(box.y0, y); box.x1 = Math.max(box.x1, x + 1); box.y1 = Math.max(box.y1, y + 1) }
    }
  }
  return { image: { width: info.width, height: info.height }, ...boxes }
}

/** Mismatch description of measured boxes against expectations in frame pixels, or null. */
function compare(boxes: Boxes, frame: Size, expected: ReturnType<typeof expectedRects>, tolerancePx: number): string | null {
  const k = boxes.image.width / frame.width
  if (Math.abs(boxes.image.height / frame.height - k) > 0.02 * k) {
    return `image ${boxes.image.width}x${boxes.image.height} does not have the frame aspect ${frame.width}x${frame.height}`
  }
  const problems: string[] = []
  for (const key of ['blue', 'red', 'yellow'] as const) {
    const want = expected[key], got = boxes[key]
    const scaled = { x0: want.x0 * k, y0: want.y0 * k, x1: want.x1 * k, y1: want.y1 * k }
    const fmt = (r: Rect) => `[${r.x0.toFixed(1)},${r.y0.toFixed(1)} – ${r.x1.toFixed(1)},${r.y1.toFixed(1)}]`
    if (!got) { problems.push(`${key}: missing, expected ${fmt(scaled)}`); continue }
    const off = Math.max(Math.abs(got.x0 - scaled.x0), Math.abs(got.y0 - scaled.y0), Math.abs(got.x1 - scaled.x1), Math.abs(got.y1 - scaled.y1))
    if (off > tolerancePx) problems.push(`${key}: ${fmt(got)} expected ${fmt(scaled)} (off ${off.toFixed(1)} px)`)
  }
  return problems.length ? problems.join('; ') : null
}

function previewCanvas(page: Page) {
  return page.getByRole('region', { name: 'Preview' }).getByTestId('preview-canvas')
}

async function previewBoxes(page: Page): Promise<Boxes> {
  return readBoxes(await previewCanvas(page).screenshot({ animations: 'allow', caret: 'initial', scale: 'css' }))
}

/**
 * Reads the preview until it shows the expected geometry on two consecutive reads.
 * Tolerance: 1.5 canvas pixels plus half a composition pixel at canvas scale.
 */
async function expectPreviewGeometry(page: Page, frame: Size, expected: ReturnType<typeof expectedRects>, label: string, diagnose?: () => Promise<string>): Promise<void> {
  let last = 'no read'
  let streak = 0
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    const boxes = await previewBoxes(page)
    const tolerance = 1.5 + 0.5 * boxes.image.width / frame.width
    const problem = compare(boxes, frame, expected, tolerance)
    if (!problem) { if (++streak >= 2) return } else { streak = 0; last = problem }
  }
  throw new Error(`${label}: the preview never showed the expected geometry: ${last}${diagnose ? ` | ${await diagnose()}` : ''}`)
}

async function createComposition(bridge: BridgeClient, name: string, size: Size): Promise<string> {
  const created = await bridge.toolData<{ compositionId?: string; id?: string }>('createComposition',
    { name, width: size.width, height: size.height, frameRate: 25, duration: SECONDS, openAfterCreate: true })
  const id = created.compositionId ?? created.id
  if (!id) throw new Error(`createComposition returned no id: ${JSON.stringify(created).slice(0, 200)}`)
  await openComposition(bridge, id)
  return id
}

async function openComposition(bridge: BridgeClient, id: string): Promise<void> {
  const state = await bridge.toolData<TimelineState>('getTimelineState')
  if (state.activeCompositionId !== id) await bridge.toolData('openComposition', { compositionId: id })
}

async function videoTracks(bridge: BridgeClient, count: number): Promise<string[]> {
  let state = await bridge.toolData<TimelineState>('getTimelineState')
  for (let missing = count - state.videoTracks.length; missing > 0; missing--) await bridge.toolData('createTrack', { type: 'video' })
  state = await bridge.toolData<TimelineState>('getTimelineState')
  if (state.videoTracks.some(track => track.clips.length > 0)) throw new Error('A new composition must start empty')
  return state.videoTracks.slice(0, count).map(track => track.id)
}

async function solid(bridge: BridgeClient, trackId: string, color: string, size?: Size): Promise<string> {
  const result = await bridge.toolData<{ clipId?: string }>('createSolidClip',
    { trackId, start: 0, duration: SECONDS, color, name: color, ...(size ? { width: size.width, height: size.height } : {}) })
  if (!result.clipId) throw new Error('createSolidClip returned no clip id')
  return result.clipId
}

async function compositionClip(bridge: BridgeClient, compositionId: string, trackId: string): Promise<string> {
  const result = await bridge.toolData<{ clipId?: string; clip?: { id: string }; clips?: Array<{ id: string }> }>('addCompositionClip',
    { compositionId, trackId, startTime: 0 }, { timeoutMs: 60_000 })
  const id = result.clipId ?? result.clip?.id ?? result.clips?.[0]?.id
  if (!id) throw new Error(`addCompositionClip returned no clip id: ${JSON.stringify(result).slice(0, 200)}`)
  return id
}

async function buildCase(bridge: BridgeClient, c: GeometryCase): Promise<BuiltCase> {
  const innerId = await createComposition(bridge, `${c.key} inner`, c.inner)
  const [markerTrack, fillTrack] = await videoTracks(bridge, 2)
  const marker = await solid(bridge, markerTrack, '#ffff00', { width: Math.round(c.inner.width / 4), height: Math.round(c.inner.height / 4) })
  // The marker solid has an own size of a quarter of the inner composition; move it into the top-left quarter.
  await bridge.toolData('setTransform', { clipId: marker, x: -(c.inner.width - Math.round(c.inner.width / 4)) / 2, y: -(c.inner.height - Math.round(c.inner.height / 4)) / 2 })
  await solid(bridge, fillTrack, '#ff0000')

  const middleId = await createComposition(bridge, `${c.key} middle`, c.middle)
  const [innerTrack, backgroundTrack] = await videoTracks(bridge, 2)
  const innerClip = await compositionClip(bridge, innerId, innerTrack)
  const innerScale = 0.5 * fit(c.inner, c.middle)
  const innerOffset = { x: c.middle.width / 8, y: -c.middle.height / 8 }
  await bridge.toolData('setTransform', { clipId: innerClip, x: innerOffset.x, y: innerOffset.y, scaleX: innerScale, scaleY: innerScale })
  await solid(bridge, backgroundTrack, '#0000ff')

  const outerId = await createComposition(bridge, `${c.key} outer`, c.outer)
  const [outerTrack] = await videoTracks(bridge, 1)
  const middleClip = await compositionClip(bridge, middleId, outerTrack)
  const middleScale = fit(c.middle, c.outer)
  await bridge.toolData('setTransform', { clipId: middleClip, scaleX: middleScale, scaleY: middleScale })
  return { ...c, outerId, middleId, innerScale, innerOffset, middleScale }
}

type MediaStoreModule = { useMediaStore: { getState(): {
  updateSlotClipSettings(compId: string, duration: number, updates: Record<string, unknown>): void
  moveSlot(compId: string, slot: number): void
  triggerLiveSlot(compId: string, layerIndex: number): void
  deactivateAllLayers(): void
  slotDeckStates?: Record<number, { status: string }>
} } }
type TimelineStoreModule = { useTimelineStore: { getState(): { pause(): void } } }
type LayerPlaybackModule = { layerPlaybackManager: {
  activateLayer(layerIndex: number, compId: string): void
  deactivateAll(): void
  getLayerState(layerIndex: number): { compositionId: string; resourceOwnership?: string; rig?: { status: string; lastError?: unknown } | null } | undefined
  getLayerPlaybackInfo(layerIndex: number): { shouldRender: boolean; playbackState: string; currentTime: number } | null
} }
const MEDIA_STORE = '/src/stores/mediaStore/index.ts'
const TIMELINE_STORE = '/src/stores/timeline/index.ts'
const LAYER_PLAYBACK = '/src/services/layerPlaybackManager.ts'

async function stopSlots(page: Page): Promise<void> {
  await page.evaluate(async ({ MEDIA_STORE, TIMELINE_STORE, LAYER_PLAYBACK }) => {
    const { useMediaStore } = await import(/* @vite-ignore */ MEDIA_STORE) as MediaStoreModule
    const { useTimelineStore } = await import(/* @vite-ignore */ TIMELINE_STORE) as TimelineStoreModule
    const { layerPlaybackManager } = await import(/* @vite-ignore */ LAYER_PLAYBACK) as LayerPlaybackModule
    layerPlaybackManager.deactivateAll()
    useMediaStore.getState().deactivateAllLayers()
    useTimelineStore.getState().pause()
  }, { MEDIA_STORE, TIMELINE_STORE, LAYER_PLAYBACK })
}

/** What live layer A holds now, for a failure message. */
async function slotDiagnostics(page: Page): Promise<string> {
  return page.evaluate(async ({ MEDIA_STORE, LAYER_PLAYBACK }) => {
    const { useMediaStore } = await import(/* @vite-ignore */ MEDIA_STORE) as MediaStoreModule
    const { layerPlaybackManager } = await import(/* @vite-ignore */ LAYER_PLAYBACK) as LayerPlaybackModule
    const state = layerPlaybackManager.getLayerState(0)
    const media = useMediaStore.getState() as unknown as { activeCompositionId: string | null; activeLayerSlots: Record<string, string> }
    return JSON.stringify({
      activeCompositionId: media.activeCompositionId,
      activeLayerSlots: media.activeLayerSlots,
      layerA: state ? { compositionId: state.compositionId, ownership: state.resourceOwnership, rig: state.rig ? { status: state.rig.status, error: String(state.rig.lastError ?? '') } : null } : null,
      playback: layerPlaybackManager.getLayerPlaybackInfo(0),
    })
  }, { MEDIA_STORE, LAYER_PLAYBACK }).catch(error => `diagnostics failed: ${error}`)
}

/** A cut (0 s) instead of the default crossfade, so the slot's picture is final at once. */
async function cutTransition(page: Page, compositionId: string): Promise<void> {
  await page.evaluate(async ({ MEDIA_STORE, compositionId, seconds }) => {
    const { useMediaStore } = await import(/* @vite-ignore */ MEDIA_STORE) as MediaStoreModule
    useMediaStore.getState().updateSlotClipSettings(compositionId, seconds, { transitionTime: 0 })
  }, { MEDIA_STORE, compositionId, seconds: SECONDS })
}

/** Plays a composition on live layer A, as a Slot Grid click with live triggering does. */
async function triggerLiveSlot(page: Page, compositionId: string): Promise<void> {
  await page.evaluate(async ({ MEDIA_STORE, LAYER_PLAYBACK, compositionId }) => {
    const { useMediaStore } = await import(/* @vite-ignore */ MEDIA_STORE) as MediaStoreModule
    const { layerPlaybackManager } = await import(/* @vite-ignore */ LAYER_PLAYBACK) as LayerPlaybackModule
    layerPlaybackManager.activateLayer(0, compositionId)
    useMediaStore.getState().triggerLiveSlot(compositionId, 0)
  }, { MEDIA_STORE, LAYER_PLAYBACK, compositionId })
}

interface Shared { page: Page; editor: EditorPage; bridge: BridgeClient; cases: Map<string, BuiltCase>; programs: Map<string, string> }
let shared: Shared | null = null
const need = (): Shared => { if (!shared) throw new Error('The nested scale project was not built'); return shared }
const builtCase = (key: string): BuiltCase => { const c = need().cases.get(key); if (!c) throw new Error(`case ${key} missing`); return c }

test.describe.configure({ mode: 'serial', timeout: 300_000 })

test.describe('nested composition geometry @module:nested-compositions', () => {
  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    if (!baseURL) throw new Error('Playwright baseURL must be configured')
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true })
    const page = await context.newPage()
    await warmGpu(page, baseURL)
    const editor = await EditorPage.bootstrap(page, { baseURL, tabId: randomUUID() })
    const cases = new Map<string, BuiltCase>()
    for (const c of CASES) cases.set(c.key, await buildCase(editor.bridge, c))
    const programs = new Map<string, string>()
    for (const size of [HD, UHD]) programs.set(`${size.width}x${size.height}`, await createComposition(editor.bridge, `program ${size.width}x${size.height}`, size))
    await editor.waitForProjectIdle(60_000)
    shared = { page, editor, bridge: editor.bridge, cases, programs }
  })

  for (const c of CASES) {
    test(`editor preview, paused: ${c.key}`, async () => {
      const { page, bridge } = need()
      const built = builtCase(c.key)
      await stopSlots(page)
      await openComposition(bridge, built.outerId)
      await bridge.toolData('setPlayhead', { time: SECONDS / 2 })
      await expectPreviewGeometry(page, c.outer, expectedRects(built, c.outer, built.middleScale), c.key)
    })
  }

  for (const key of ['4k-in-4k-in-1080', 'odd']) {
    test(`editor preview, playing: ${key}`, async () => {
      const { page, bridge } = need()
      const built = builtCase(key)
      await stopSlots(page)
      await openComposition(bridge, built.outerId)
      await bridge.toolData('setPlayhead', { time: 0 })
      await bridge.toolData('play', {})
      try {
        await expectPreviewGeometry(page, built.outer, expectedRects(built, built.outer, built.middleScale), `${key} playing`)
      } finally {
        await bridge.toolData('pause', {})
      }
    })
  }

  for (const key of ['4k-in-4k-in-1080', 'odd']) {
    test(`export: ${key}`, async ({}, testInfo) => {
      const { page, bridge } = need()
      const built = builtCase(key)
      await stopSlots(page)
      await openComposition(bridge, built.outerId)
      const exporter = new ExportDriver(page)
      await exporter.open()
      await exporter.selectFastWebCodecs()
      await exporter.useCompositionSettings()
      await exporter.useFullTimeline()
      await exporter.setFilename(`nested-scale-${key}`)
      const artifact = testInfo.outputPath(`nested-scale-${key}.mp4`)
      await exporter.exportTo(artifact, 180_000)
      const [frame] = await decodeVideoArtifactFrames(page, artifact, [SECONDS / 2], 25)
      expect(frame.width).toBe(built.outer.width)
      expect(frame.height).toBe(built.outer.height)
      const boxes = await readBoxes(Buffer.from(frame.dataUrl.split(',')[1], 'base64'))
      // 4:2:0 chroma blurs colour edges by about two pixels.
      expect(compare(boxes, built.outer, expectedRects(built, built.outer, built.middleScale), 4)).toBeNull()
    })
  }

  for (const slot of SLOT_CASES) {
    test(`live slot: ${slot.key}`, async () => {
      const { page, bridge, programs } = need()
      const built = builtCase(slot.caseKey)
      await stopSlots(page)
      await openComposition(bridge, programs.get(`${slot.program.width}x${slot.program.height}`)!)
      await cutTransition(page, built.middleId)
      await triggerLiveSlot(page, built.middleId)
      try {
        await expectPreviewGeometry(page, slot.program, expectedRects(built, slot.program, fit(built.middle, slot.program)), slot.key, () => slotDiagnostics(page))
      } finally {
        await stopSlots(page)
      }
    })
  }

  test('warm deck slot from the Slot Grid: 4k slot in 1080 program', async () => {
    const { page, bridge, programs } = need()
    const built = builtCase('4k-in-4k-in-1080')
    await stopSlots(page)
    await openComposition(bridge, programs.get('1920x1080')!)
    await cutTransition(page, built.middleId)
    await page.evaluate(async ({ MEDIA_STORE, compositionId }) => {
      const { useMediaStore } = await import(/* @vite-ignore */ MEDIA_STORE) as MediaStoreModule
      useMediaStore.getState().moveSlot(compositionId, 0)
    }, { MEDIA_STORE, compositionId: built.middleId })
    const toggle = page.getByRole('button', { name: 'Slot Grid View' })
    if (await toggle.isVisible().catch(() => false)) await toggle.click()
    const slotItem = page.locator(`.slot-grid-item[data-comp-id="${built.middleId}"]`)
    await slotItem.waitFor({ state: 'visible', timeout: 10_000 })
    await expect.poll(() => page.evaluate(async (MEDIA_STORE) => {
      const { useMediaStore } = await import(/* @vite-ignore */ MEDIA_STORE) as MediaStoreModule
      return useMediaStore.getState().slotDeckStates?.[0]?.status ?? null
    }, MEDIA_STORE),
      { timeout: 20_000, message: 'slot A1 never became a warm deck' }).toBe('warm')
    await slotItem.click()
    try {
      await expect.poll(() => page.evaluate(async (LAYER_PLAYBACK) => {
        const { layerPlaybackManager } = await import(/* @vite-ignore */ LAYER_PLAYBACK) as LayerPlaybackModule
        return layerPlaybackManager.getLayerState(0)?.resourceOwnership ?? null
      }, LAYER_PLAYBACK),
        { timeout: 10_000, message: 'the slot did not play from its warm deck' }).toBe('slot-deck')
      await expectPreviewGeometry(page, HD, expectedRects(built, HD, fit(built.middle, HD)), 'warm deck', () => slotDiagnostics(page))
    } finally {
      await stopSlots(page)
      const back = page.getByRole('button', { name: 'Back to Timeline' })
      if (await back.isVisible().catch(() => false)) await back.click()
    }
  })
})
