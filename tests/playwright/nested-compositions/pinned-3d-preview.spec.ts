import { randomUUID } from 'node:crypto'
import { expect, test, type Locator, type Page } from '@playwright/test'
import sharp from 'sharp'
import { EditorPage } from '../fixtures/editorPage'
import { warmGpu } from '../fixtures/frameCodeProject'
import type { BridgeClient } from '../fixtures/bridgeClient'

/**
 * A preview pinned to a 3D composition beside the preview of the composition open in the editor
 * (services/pinnedScene). The stage (1920×1080) has a camera, a light, a cube and two screens that
 * show the strip (3840×800). Pinned while the strip is open, it must look as it does when it is
 * open itself, and its screens must follow edits in the open strip.
 *
 * Run: MASTERSELECTS_E2E_HEADLESS=1 MASTERSELECTS_E2E_PORT=<free port>
 *      npx playwright test tests/playwright/nested-compositions/pinned-3d-preview.spec.ts
 */

const SECONDS = 4
const TIMELINE_STORE = '/src/stores/timeline/index.ts'
const DOCK_STORE = '/src/stores/dockStore/index.ts'
const SAMPLE = { width: 160, height: 90 }

interface TimelineState { activeCompositionId: string | null; videoTracks: Array<{ id: string }> }
type TimelineModule = { useTimelineStore: { getState(): {
  addCameraClip(trackId: string, start: number, duration: number, skip: boolean): string | null
  addLightClip(trackId: string, start: number, duration: number, skip: boolean): string | null
  addMeshClip(trackId: string, start: number, mesh: string, duration: number, skip: boolean): string | null
  toggle3D(clipId: string): void
  updateClipTransform(clipId: string, transform: Record<string, unknown>): void
} } }
type DockModule = { useDockStore: { getState(): { addPreviewPanel(compositionId: string | null): void } } }

async function createComposition(bridge: BridgeClient, name: string, width: number, height: number, tracks: number) {
  const created = await bridge.toolData<{ compositionId?: string; id?: string }>('createComposition',
    { name, width, height, frameRate: 25, duration: SECONDS, openAfterCreate: true })
  const id = created.compositionId ?? created.id
  if (!id) throw new Error('createComposition returned no id')
  let state = await bridge.toolData<TimelineState>('getTimelineState')
  if (state.activeCompositionId !== id) await bridge.toolData('openComposition', { compositionId: id })
  state = await bridge.toolData<TimelineState>('getTimelineState')
  for (let missing = tracks - state.videoTracks.length; missing > 0; missing--) await bridge.toolData('createTrack', { type: 'video' })
  state = await bridge.toolData<TimelineState>('getTimelineState')
  return { id, tracks: state.videoTracks.slice(0, tracks).map((track) => track.id) }
}

async function sample(canvas: Locator, path?: string): Promise<{ data: Buffer; aspect: number }> {
  const png = await canvas.screenshot({ animations: 'allow', caret: 'initial', scale: 'css', ...(path ? { path } : {}) })
  const meta = await sharp(png).metadata()
  const data = await sharp(png).removeAlpha().resize(SAMPLE.width, SAMPLE.height, { fit: 'fill' }).raw().toBuffer()
  return { data, aspect: meta.width / meta.height }
}

function meanDifference(a: Buffer, b: Buffer): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i])
  return sum / a.length
}

const countPixels = (data: Buffer, test: (r: number, g: number, b: number) => boolean): number => {
  let count = 0
  for (let i = 0; i < data.length; i += 3) if (test(data[i], data[i + 1], data[i + 2])) count++
  return count
}
const isRed = (r: number, g: number, b: number) => r > 150 && g < 90 && b < 90
const isBlue = (r: number, g: number, b: number) => b > 150 && r < 90 && g < 90
const isGrey = (r: number, g: number, b: number) => r > 40 && Math.abs(r - g) < 25 && Math.abs(r - b) < 25

async function build3DStage(page: Page, tracks: string[], screens: string[]): Promise<void> {
  await page.evaluate(async ({ TIMELINE_STORE, tracks, screens, seconds }) => {
    const { useTimelineStore } = await import(/* @vite-ignore */ TIMELINE_STORE) as TimelineModule
    const store = useTimelineStore.getState()
    const camera = store.addCameraClip(tracks[0], 0, seconds, true)
    const light = store.addLightClip(tracks[1], 0, seconds, true)
    const cube = store.addMeshClip(tracks[2], 0, 'cube', seconds, true)
    if (!camera || !light || !cube) throw new Error('3D clips missing')
    store.updateClipTransform(camera, { position: { x: 0.4, y: -0.3, z: 1.2 }, rotation: { x: 0, y: 18, z: 0 } })
    store.updateClipTransform(light, { position: { x: 1, y: -1, z: 2 } })
    store.updateClipTransform(cube, { position: { x: 0, y: 0.3, z: 0.2 }, rotation: { x: 20, y: 30, z: 0 }, scale: { x: 0.5, y: 0.5, z: 0.5 } })
    screens.forEach((clipId, index) => {
      store.toggle3D(clipId)
      store.updateClipTransform(clipId, { position: { x: index ? 0.5 : -0.5, y: -0.4, z: 0 }, scale: { x: 0.2, y: 0.2 } })
    })
  }, { TIMELINE_STORE, tracks, screens, seconds: SECONDS })
}

test.describe('pinned 3D preview @module:nested-compositions', () => {
  test('a pinned 3D stage looks like the open one and follows the open composition', async ({ browser, baseURL }, testInfo) => {
    test.setTimeout(600_000)
    if (!baseURL) throw new Error('Playwright baseURL must be configured')
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
    const page = await context.newPage()
    await warmGpu(page, baseURL)
    const editor = await EditorPage.bootstrap(page, { baseURL, tabId: randomUUID() })
    const { bridge } = editor

    const strip = await createComposition(bridge, 'Strip', 3840, 800, 1)
    const stripSolid = await bridge.toolData<{ clipId: string }>('createSolidClip',
      { trackId: strip.tracks[0], start: 0, duration: SECONDS, color: '#ff0000', name: 'strip' })
    const stage = await createComposition(bridge, 'Stage', 1920, 1080, 5)
    const screens: string[] = []
    for (const trackId of stage.tracks.slice(3)) {
      const nested = await bridge.toolData<{ clipId?: string; clip?: { id: string }; clips?: Array<{ id: string }> }>('addCompositionClip',
        { compositionId: strip.id, trackId, startTime: 0 }, { timeoutMs: 60_000 })
      screens.push((nested.clipId ?? nested.clip?.id ?? nested.clips?.[0]?.id)!)
    }
    await build3DStage(page, stage.tracks, screens)
    await editor.waitForProjectIdle(60_000)
    await bridge.toolData('setPlayhead', { time: 1 })

    const canvases = page.getByTestId('preview-canvas')
    let open = await sample(canvases.first())
    await expect.poll(async () => {
      open = await sample(canvases.first(), testInfo.outputPath('stage-open.png'))
      return countPixels(open.data, isRed) > 200 && countPixels(open.data, isGrey) > 100
    }, { timeout: 60_000 }).toBe(true)

    await bridge.toolData('openComposition', { compositionId: strip.id })
    await bridge.toolData('setPlayhead', { time: 1 })
    await page.evaluate(async ({ DOCK_STORE, stageId }) => {
      const { useDockStore } = await import(/* @vite-ignore */ DOCK_STORE) as DockModule
      useDockStore.getState().addPreviewPanel(stageId)
    }, { DOCK_STORE, stageId: stage.id })
    await expect(canvases).toHaveCount(2)

    // The strip canvas is wide, the pinned stage canvas 16:9.
    const boxes = await Promise.all([0, 1].map((index) => canvases.nth(index).boundingBox()))
    const pinnedIndex = boxes.findIndex((box) => box !== null && Math.abs(box.width / box.height - 16 / 9) < 0.05)
    expect(pinnedIndex, JSON.stringify(boxes)).toBeGreaterThanOrEqual(0)
    const pinned = canvases.nth(pinnedIndex)
    const active = canvases.nth(1 - pinnedIndex)
    await expect.poll(async () => meanDifference(open.data, (await sample(pinned, testInfo.outputPath('stage-pinned.png'))).data),
      { timeout: 60_000 }).toBeLessThan(6)
    const strips = await sample(active, testInfo.outputPath('strip-active.png'))
    expect(countPixels(strips.data, isRed)).toBeGreaterThan(SAMPLE.width * SAMPLE.height * 0.9)

    // An edit in the open strip shows on the pinned stage's screens.
    await page.evaluate(async ({ TIMELINE_STORE, clipId }) => {
      const { useTimelineStore } = await import(/* @vite-ignore */ TIMELINE_STORE) as { useTimelineStore: { getState(): { updateSolidColor(id: string, color: string): void } } }
      useTimelineStore.getState().updateSolidColor(clipId, '#0000ff')
    }, { TIMELINE_STORE, clipId: stripSolid.clipId })
    await expect.poll(async () => {
      const edited = await sample(pinned, testInfo.outputPath('stage-pinned-edited.png'))
      return { blue: countPixels(edited.data, isBlue) > 200, red: countPixels(edited.data, isRed) }
    }, { timeout: 20_000 }).toEqual({ blue: true, red: 0 })
    await context.close()
  })
})
