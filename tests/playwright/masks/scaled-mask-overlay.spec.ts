import { Buffer } from 'node:buffer'
import { writeFile } from 'node:fs/promises'
import type { TestInfo } from '@playwright/test'
import { test, expect } from '../fixtures/test'
import { MaskDriver } from '../drivers/MaskDriver'
import { PreviewDriver } from '../drivers/PreviewDriver'
import { analyzeMaskRetention, type NormalizedRoi } from '../assertions/maskFrameAssertions'

interface CapturedFrame { width: number; height: number; dataUrl: string }

const MASK_NAME = 'Rectangle Mask'

test.describe.configure({ timeout: 240_000 })

/**
 * The mask outline drawn in the preview must sit where the mask cuts the picture, also on a clip
 * that is scaled and moved (2026-11-16: on a scaled, shifted camera clip the outline sat far from
 * the mask that actually rendered).
 */
test(
  'mask outline follows a scaled and moved clip @module:masks',
  async ({ bridge, editorPage, page, referenceProject }, testInfo) => {
    const masks = new MaskDriver(page)
    const preview = new PreviewDriver(page)
    const project = await referenceProject.createMaskReferenceProject()
    await editorPage.waitForProjectIdle(30_000)
    await preview.expectReady()
    const clipId = project.clips.foregroundClipId
    const capture = () => bridge.toolData<CapturedFrame>('captureFrame', {
      time: project.sampleTime, mode: 'auto', settleMs: 350,
    }, { timeoutMs: 20_000, fetchTimeoutMs: 25_000 })

    await bridge.toolData('setTrackVisibility', { trackId: project.tracks.foregroundTrackId, visible: false })
    const base = await capture()
    await bridge.toolData('setTrackVisibility', { trackId: project.tracks.foregroundTrackId, visible: true })
    // Scaled up and moved up: position and scale both enter the outline projection.
    await bridge.toolData('setTransform', { clipId, scaleX: 1.25, scaleY: 1.25, y: -90 })
    await bridge.toolData('updateMask', { clipId, maskId: project.mask.id, enabled: false })
    const unmasked = await capture()
    await bridge.toolData('updateMask', { clipId, maskId: project.mask.id, enabled: true })
    const masked = await capture()
    await Promise.all([saveFrame(testInfo, 'scaled-base', base), saveFrame(testInfo, 'scaled-unmasked', unmasked), saveFrame(testInfo, 'scaled-masked', masked)])

    await masks.open()
    await masks.expectRectangleOverlay()
    const box = await masks.activeMaskBodyBox()
    const canvas = await preview.canvas.boundingBox()
    if (!canvas) throw new Error('Preview canvas has no bounding box.')
    await saveScreenshot(testInfo, page, 'scaled-mask-outline')
    const outline: NormalizedRoi = {
      x: (box.x - canvas.x) / canvas.width,
      y: (box.y - canvas.y) / canvas.height,
      width: box.width / canvas.width,
      height: box.height / canvas.height,
    }
    await testInfo.attach('outline.json', { body: Buffer.from(JSON.stringify({ box, canvas, outline }, null, 2)), contentType: 'application/json' })

    // Inside the outline (shrunk by a fifth) the clip shows; a band just below it is cut away.
    const inner: NormalizedRoi = {
      x: outline.x + outline.width * 0.2, y: outline.y + outline.height * 0.2,
      width: outline.width * 0.6, height: outline.height * 0.6,
    }
    const below: NormalizedRoi = {
      x: outline.x + outline.width * 0.2, y: Math.min(0.97, outline.y + outline.height + 0.03),
      width: outline.width * 0.6, height: 0.03,
    }
    const evidence = await analyzeMaskRetention(page, { base: base.dataUrl, unmasked: unmasked.dataUrl, candidate: masked.dataUrl }, { inner, outer: below })
    await testInfo.attach('retention.json', { body: Buffer.from(JSON.stringify(evidence, null, 2)), contentType: 'application/json' })
    expect(evidence.inner.validPixels).toBeGreaterThan(1_000)
    expect(evidence.outer.validPixels).toBeGreaterThan(200)
    expect(evidence.inner.medianRetention).toBeGreaterThan(0.78)
    expect(evidence.outer.medianRetention).toBeLessThan(0.22)
  },
)

async function saveFrame(testInfo: TestInfo, name: string, frame: { dataUrl: string }): Promise<void> {
  const match = /^data:image\/png;base64,(.+)$/s.exec(frame.dataUrl)
  if (!match) throw new Error(`${name} is not a PNG data URL.`)
  const path = testInfo.outputPath(`${name}.png`)
  await writeFile(path, Buffer.from(match[1], 'base64'))
  await testInfo.attach(`${name}.png`, { path, contentType: 'image/png' })
}

async function saveScreenshot(testInfo: TestInfo, page: import('@playwright/test').Page, name: string): Promise<void> {
  const path = testInfo.outputPath(`${name}.png`)
  await page.screenshot({ path, animations: 'disabled' })
  await testInfo.attach(`${name}.png`, { path, contentType: 'image/png' })
}
