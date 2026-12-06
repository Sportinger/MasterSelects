import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import sharp from 'sharp'
import { EditorPage } from '../fixtures/editorPage'
import { warmGpu } from '../fixtures/frameCodeProject'
import type { BridgeClient } from '../fixtures/bridgeClient'

/**
 * Slot output (services/layerPlayback/slotOutput.ts): a composition marked "Use as Slot
 * Output" in the Media panel shows the live slot program where it is nested, and the
 * preview keeps the composition that nests it.
 *
 * Stage (1920×1080): yellow background, the slot output "Screens" nested at half size in
 * the middle. Screens: a blue resting picture. Slot: a red full-frame solid. With the
 * slot playing in the Slot Grid view, the preview shows the yellow stage with a red
 * screen; "Preview: Slot program" in the Slot Grid bar shows only the red program.
 *
 * Run: MASTERSELECTS_E2E_HEADLESS=1 MASTERSELECTS_E2E_PORT=<free port>
 *      npx playwright test tests/playwright/nested-compositions/slot-output.spec.ts
 */

interface Size { width: number; height: number }
interface Rect { x0: number; y0: number; x1: number; y1: number }
type Color = 'red' | 'yellow' | 'blue'
interface TimelineState { activeCompositionId: string | null; videoTracks: Array<{ id: string; clips: Array<{ id: string }> }> }

const HD: Size = { width: 1920, height: 1080 }
const SECONDS = 2
const MEDIA_STORE = '/src/stores/mediaStore/index.ts'
const LAYER_PLAYBACK = '/src/services/layerPlaybackManager.ts'
const SLOT_GRID_PANEL_STORE = '/src/stores/slotGridPanelStore.ts'

type MediaStoreModule = { useMediaStore: { getState(): {
  compositions: Array<{ id: string; slotOutput?: boolean }>
  updateSlotClipSettings(compId: string, duration: number, updates: Record<string, unknown>): void
  triggerLiveSlot(compId: string, layerIndex: number): void
  deactivateAllLayers(): void
} } }
type LayerPlaybackModule = { layerPlaybackManager: { activateLayer(layerIndex: number, compId: string): void; deactivateAll(): void } }
type SlotGridPanelModule = { useSlotGridPanelStore: { getState(): { modes: Record<string, string>; showSlotGrid(panelId: string): void } } }

async function readBoxes(page: Page): Promise<{ image: Size } & Record<Color, Rect | null>> {
  const png = await page.getByRole('region', { name: 'Preview' }).getByTestId('preview-canvas')
    .screenshot({ animations: 'allow', caret: 'initial', scale: 'css' })
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const boxes: Record<Color, Rect | null> = { red: null, yellow: null, blue: null }
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * info.channels
      const r = data[i], g = data[i + 1], b = data[i + 2]
      const key: Color | null = r > 180 && g < 90 && b < 90 ? 'red'
        : r > 180 && g > 180 && b < 90 ? 'yellow'
          : b > 180 && r < 90 && g < 90 ? 'blue' : null
      if (!key) continue
      const box = boxes[key]
      if (!box) boxes[key] = { x0: x, y0: y, x1: x + 1, y1: y + 1 }
      else { box.x0 = Math.min(box.x0, x); box.y0 = Math.min(box.y0, y); box.x1 = Math.max(box.x1, x + 1); box.y1 = Math.max(box.y1, y + 1) }
    }
  }
  return { image: { width: info.width, height: info.height }, ...boxes }
}

/** Waits until the preview shows a yellow full frame with `screen` in the centred half-size rectangle. */
async function expectStageWithScreen(page: Page, screen: Color, absent: Color): Promise<void> {
  let last = 'no read'
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    const boxes = await readBoxes(page)
    const k = boxes.image.width / HD.width
    const want = { x0: 480 * k, y0: 270 * k, x1: 1440 * k, y1: 810 * k }
    const got = boxes[screen]
    const off = got ? Math.max(Math.abs(got.x0 - want.x0), Math.abs(got.y0 - want.y0), Math.abs(got.x1 - want.x1), Math.abs(got.y1 - want.y1)) : Infinity
    const stage = boxes.yellow
    const stageFull = stage !== null && stage.x0 <= 2 && stage.y0 <= 2 && stage.x1 >= boxes.image.width - 2 && stage.y1 >= boxes.image.height - 2
    if (stageFull && off <= 3 && boxes[absent] === null) return
    last = JSON.stringify({ stageFull, [screen]: got, offPx: off, [absent]: boxes[absent] })
  }
  throw new Error(`The preview never showed the stage with a ${screen} screen: ${last}`)
}

/** Waits until the preview shows only the slot program: `color` over the whole frame. */
async function expectProgramOnly(page: Page, color: Color): Promise<void> {
  let last = 'no read'
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    const boxes = await readBoxes(page)
    const box = boxes[color]
    const full = box !== null && box.x0 <= 2 && box.y0 <= 2 && box.x1 >= boxes.image.width - 2 && box.y1 >= boxes.image.height - 2
    if (full && boxes.yellow === null) return
    last = JSON.stringify({ [color]: box, yellow: boxes.yellow })
  }
  throw new Error(`The preview never showed only the ${color} program: ${last}`)
}

async function createComposition(bridge: BridgeClient, name: string): Promise<string> {
  const created = await bridge.toolData<{ compositionId?: string; id?: string }>('createComposition',
    { name, width: HD.width, height: HD.height, frameRate: 25, duration: SECONDS, openAfterCreate: true })
  const id = created.compositionId ?? created.id
  if (!id) throw new Error(`createComposition returned no id: ${JSON.stringify(created).slice(0, 200)}`)
  const state = await bridge.toolData<TimelineState>('getTimelineState')
  if (state.activeCompositionId !== id) await bridge.toolData('openComposition', { compositionId: id })
  return id
}

async function videoTracks(bridge: BridgeClient, count: number): Promise<string[]> {
  let state = await bridge.toolData<TimelineState>('getTimelineState')
  for (let missing = count - state.videoTracks.length; missing > 0; missing--) await bridge.toolData('createTrack', { type: 'video' })
  state = await bridge.toolData<TimelineState>('getTimelineState')
  return state.videoTracks.slice(0, count).map(track => track.id)
}

async function solid(bridge: BridgeClient, trackId: string, color: string): Promise<void> {
  const result = await bridge.toolData<{ clipId?: string }>('createSolidClip', { trackId, start: 0, duration: SECONDS, color, name: color })
  if (!result.clipId) throw new Error('createSolidClip returned no clip id')
}

test.describe.configure({ mode: 'serial', timeout: 300_000 })

test.describe('slot output composition @module:nested-compositions', () => {
  test('the stage keeps showing in the Slot Grid view and its screen shows the playing slot', async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    if (!baseURL) throw new Error('Playwright baseURL must be configured')
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
    const page = await context.newPage()
    await warmGpu(page, baseURL)
    const editor = await EditorPage.bootstrap(page, { baseURL, tabId: randomUUID() })
    const bridge = editor.bridge

    const slotId = await createComposition(bridge, 'Slot red')
    await solid(bridge, (await videoTracks(bridge, 1))[0], '#ff0000')
    const screensId = await createComposition(bridge, 'Screens')
    await solid(bridge, (await videoTracks(bridge, 1))[0], '#0000ff')
    const stageId = await createComposition(bridge, 'Stage')
    const [screenTrack, backgroundTrack] = await videoTracks(bridge, 2)
    const nested = await bridge.toolData<{ clipId?: string; clip?: { id: string }; clips?: Array<{ id: string }> }>('addCompositionClip',
      { compositionId: screensId, trackId: screenTrack, startTime: 0 }, { timeoutMs: 60_000 })
    const screenClip = nested.clipId ?? nested.clip?.id ?? nested.clips?.[0]?.id
    if (!screenClip) throw new Error('addCompositionClip returned no clip id')
    await bridge.toolData('setTransform', { clipId: screenClip, scaleX: 0.5, scaleY: 0.5 })
    await solid(bridge, backgroundTrack, '#ffff00')
    await editor.waitForProjectIdle(60_000)
    await bridge.toolData('setPlayhead', { time: SECONDS / 2 })

    // The flag, set in the Media panel; the composition then carries the Slot badge.
    const screensItem = page.locator(`[data-item-id="${screensId}"]`).first()
    await screensItem.click({ button: 'right' })
    await page.getByRole('menuitemcheckbox', { name: /Use as Slot Output/ }).click()
    // The list view shows status badges in the name and the status column.
    await expect(screensItem.locator('.media-item-slot-output-badge').first()).toBeVisible()
    expect(await page.evaluate(async ({ MEDIA_STORE, screensId }) => {
      const { useMediaStore } = await import(/* @vite-ignore */ MEDIA_STORE) as MediaStoreModule
      return useMediaStore.getState().compositions.find((comp) => comp.id === screensId)?.slotOutput ?? null
    }, { MEDIA_STORE, screensId })).toBe(true)

    // No slot plays: the screen shows the slot output's own picture.
    await expectStageWithScreen(page, 'blue', 'red')

    // Switch the timeline panel to the Slot Grid.
    await page.evaluate(async ({ SLOT_GRID_PANEL_STORE }) => {
      const { useSlotGridPanelStore } = await import(/* @vite-ignore */ SLOT_GRID_PANEL_STORE) as SlotGridPanelModule
      const { modes, showSlotGrid } = useSlotGridPanelStore.getState()
      const panelId = Object.keys(modes).find((id) => modes[id] === 'timeline')
      if (!panelId) throw new Error(`no timeline panel: ${JSON.stringify(modes)}`)
      showSlotGrid(panelId)
    }, { SLOT_GRID_PANEL_STORE })
    const preview = page.getByRole('combobox', { name: 'Preview in the slot view' })
    await expect(preview).toBeVisible()
    await page.evaluate(async ({ MEDIA_STORE, LAYER_PLAYBACK, slotId, seconds }) => {
      const { useMediaStore } = await import(/* @vite-ignore */ MEDIA_STORE) as MediaStoreModule
      const { layerPlaybackManager } = await import(/* @vite-ignore */ LAYER_PLAYBACK) as LayerPlaybackModule
      useMediaStore.getState().updateSlotClipSettings(slotId, seconds, { transitionTime: 0 })
      layerPlaybackManager.activateLayer(0, slotId)
      useMediaStore.getState().triggerLiveSlot(slotId, 0)
    }, { MEDIA_STORE, LAYER_PLAYBACK, slotId, seconds: SECONDS })
    try {
      // The slot plays: the stage stays, its screen shows the program.
      await expectStageWithScreen(page, 'red', 'blue')
      await expect(preview).toHaveValue(stageId)
      // "Slot program" shows the flat program; picking the stage brings it back.
      await preview.selectOption({ label: 'Slot program' })
      await expectProgramOnly(page, 'red')
      await preview.selectOption(stageId)
      await expectStageWithScreen(page, 'red', 'blue')
      expect(await bridge.toolData<TimelineState>('getTimelineState').then((state) => state.activeCompositionId)).toBe(stageId)
    } finally {
      await page.evaluate(async ({ MEDIA_STORE, LAYER_PLAYBACK }) => {
        const { useMediaStore } = await import(/* @vite-ignore */ MEDIA_STORE) as MediaStoreModule
        const { layerPlaybackManager } = await import(/* @vite-ignore */ LAYER_PLAYBACK) as LayerPlaybackModule
        layerPlaybackManager.deactivateAll()
        useMediaStore.getState().deactivateAllLayers()
      }, { MEDIA_STORE, LAYER_PLAYBACK })
    }
  })
})
