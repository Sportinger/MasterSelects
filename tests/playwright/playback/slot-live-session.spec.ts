import { randomUUID } from 'node:crypto'
import { test, expect, type Page } from '@playwright/test'
import type { BridgeClient } from '../fixtures/bridgeClient'
import { EditorPage } from '../fixtures/editorPage'
import { warmGpu } from '../fixtures/frameCodeProject'
import { installRecorder, startRecording, stopRecording, waitForLabel, recordFor, currentLabel, judge } from '../performance/slotLiveRecorder'

/**
 * Slot Grid live session (docs/Features/Slot-Grid.md, "Live Session"), headless:
 * trigger a slot, crossfade to the next one, then drive a knob of the focused slot.
 *
 * Two compositions with one full-frame solid each (red, green) sit in slots A1 and A2.
 * The preview is classified per animation frame (slotLiveRecorder.ts). Checks:
 *  - a click on a prepared slot (red cuts in, transition 0) shows it within a few frames, no editor switch;
 *  - the switch to green crossfades over the slot's transition time (1 s): blended frames
 *    between red and green, about as long as the transition;
 *  - a knob learned while green is focused belongs to green (slot scope, pickup on);
 *    it fades green's solid out, stays silent while red is focused, and after green is
 *    focused again it takes over only once it reaches the current value (pickup);
 *  - the layer A fader learns a MIDI knob as well.
 */

const SECONDS = 8
const TRANSITION_SECONDS = 1

interface TimelineState { activeCompositionId: string | null; videoTracks: Array<{ id: string; clips: Array<{ id: string }> }> }

test.describe.configure({ mode: 'serial', timeout: 300_000 })

test.describe('slot grid live session @module:playback', () => {
  test('trigger, crossfade and the knob of the focused slot', async ({ browser, baseURL }) => {
    if (!baseURL) throw new Error('Playwright baseURL must be configured')
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
    const page = await context.newPage()
    await warmGpu(page, baseURL)
    const editor = await EditorPage.bootstrap(page, { baseURL, tabId: randomUUID() })
    const bridge = editor.bridge

    const red = await createSolidComposition(bridge, 'Live Red', '#e02020')
    const green = await createSolidComposition(bridge, 'Live Green', '#20d020')
    await page.evaluate(async ({ red, green, seconds, transition }) => {
      const { useMediaStore } = await import(/* @vite-ignore */ String('/src/stores/mediaStore/index.ts')) as {
        useMediaStore: { getState(): {
          moveSlot(compId: string, slot: number): void
          updateSlotClipSettings(compId: string, duration: number, updates: Record<string, unknown>): void
        } }
      }
      const media = useMediaStore.getState()
      media.moveSlot(red, 0)
      media.moveSlot(green, 1)
      media.updateSlotClipSettings(green, seconds, { transitionTime: transition })
      media.updateSlotClipSettings(red, seconds, { transitionTime: 0 })
    }, { red: red.compositionId, green: green.compositionId, seconds: SECONDS, transition: TRANSITION_SECONDS })
    await editor.waitForProjectIdle(60_000)
    await installRecorder(page)

    await page.getByRole('button', { name: 'Slot Grid View' }).click()
    const redSlot = page.locator(`.slot-grid-item[data-comp-id="${red.compositionId}"]`)
    const greenSlot = page.locator(`.slot-grid-item[data-comp-id="${green.compositionId}"]`)
    await redSlot.waitFor({ state: 'visible', timeout: 10_000 })
    await expect.poll(() => deckStatus(page, [0, 1]), { timeout: 20_000 }).toEqual(['warm', 'warm'])
    const editorComposition = await activeComposition(page)

    // Trigger red (cut).
    await startRecording(page)
    await redSlot.click()
    expect(await waitForLabel(page, 'red', { timeoutMs: 5_000 })).toBe(true)
    const redDump = await stopRecording(page)
    const redJudgement = judge(redDump, 'red', redDump.events.find(event => event.kind === 'click')!.t, { stable: 1 })
    test.info().annotations.push({ type: 'slot-live-session', description: `trigger red ${redJudgement.firstFrameMs} ms (${redJudgement.before})` })
    expect(redJudgement.firstFrameMs!).toBeLessThan(250)

    // Crossfade to green.
    await startRecording(page)
    await recordFor(page, 200)
    await greenSlot.click()
    expect(await waitForLabel(page, 'green', { timeoutMs: 5_000, stable: 3 })).toBe(true)
    const dump = await stopRecording(page)
    const click = dump.events.find(event => event.kind === 'click')!
    const after = dump.samples.filter(sample => sample.t >= click.t)
    const firstChange = after.find(sample => sample.label !== 'red')
    const firstGreen = after.find(sample => sample.label === 'green')
    const blended = after.filter(sample => sample.label === 'mixed' || sample.label === 'yellow')
    const fade = { firstChangeMs: firstChange ? firstChange.t - click.t : null, greenMs: firstGreen ? firstGreen.t - click.t : null, blendedFrames: blended.length }
    test.info().annotations.push({ type: 'slot-live-session', description: `crossfade ${JSON.stringify(fade)} (${judge(dump, 'green', click.t).before})` })
    // The fade eases in (smoothstep): the first ~20 % still read as red.
    expect(fade.firstChangeMs).not.toBeNull()
    expect(fade.firstChangeMs!).toBeLessThan(600)
    expect(blended.length).toBeGreaterThan(5)
    expect(fade.greenMs!).toBeGreaterThan(TRANSITION_SECONDS * 1000 * 0.5)
    expect(fade.greenMs!).toBeLessThan(TRANSITION_SECONDS * 1000 * 1.8)
    // No editor switch.
    expect(await activeComposition(page)).toBe(editorComposition)

    // Learn a knob while green is focused: it belongs to green.
    const binding = await learnKnob(page, { clipId: green.solidId, property: 'opacity', label: 'Opacity', min: 0, max: 1, currentValue: 1 }, 21)
    expect(binding).toMatchObject({ slotScope: green.compositionId, pickup: true })
    await sendCC(page, 21, 0)
    expect(await showsLabel(page, 'black', { timeoutMs: 3_000 })).toBe(true)

    // Red focused: the green knob stays silent.
    await redSlot.click()
    expect(await showsLabel(page, 'red', { timeoutMs: 5_000 })).toBe(true)
    await sendCC(page, 21, 127)
    await page.waitForTimeout(300)
    expect(await currentLabel(page)).toBe('red')
    expect(await liveValue(page, green.solidId, 'opacity')).toBe(0)

    // Green focused again: shows its knob value (0), the knob far away is ignored until it gets there.
    await greenSlot.click()
    expect(await showsLabel(page, 'black', { timeoutMs: 5_000 })).toBe(true)
    await sendCC(page, 21, 127)
    await page.waitForTimeout(300)
    expect(await currentLabel(page)).toBe('black')
    await sendCC(page, 21, 2)
    await sendCC(page, 21, 127)
    expect(await showsLabel(page, 'green', { timeoutMs: 3_000 })).toBe(true)

    // The layer A fader learns a knob too.
    const fader = await learnKnob(page, null, 7)
    expect(fader).toMatchObject({ property: 'layer.0.opacity' })
    expect(fader?.slotScope).toBeUndefined()
    await sendCC(page, 7, 0)
    expect(await showsLabel(page, 'black', { timeoutMs: 3_000 })).toBe(true)
    await sendCC(page, 7, 127)
    expect(await showsLabel(page, 'green', { timeoutMs: 3_000 })).toBe(true)

    await context.close()
  })
})

/** Records the preview until `label` shows on 3 consecutive frames, or the timeout. */
async function showsLabel(page: Page, label: string, options: { timeoutMs?: number } = {}): Promise<boolean> {
  await startRecording(page)
  try {
    return await waitForLabel(page, label, options)
  } finally {
    await stopRecording(page)
  }
}

async function createSolidComposition(bridge: BridgeClient, name: string, color: string): Promise<{ compositionId: string; solidId: string }> {
  const created = await bridge.toolData<{ compositionId?: string; id?: string }>('createComposition',
    { name, width: 1920, height: 1080, frameRate: 25, duration: SECONDS, openAfterCreate: true })
  const compositionId = created.compositionId ?? created.id
  if (!compositionId) throw new Error(`createComposition returned no id: ${JSON.stringify(created).slice(0, 300)}`)
  let state = await bridge.toolData<TimelineState>('getTimelineState')
  if (state.activeCompositionId !== compositionId) await bridge.toolData('openComposition', { compositionId })
  state = await bridge.toolData<TimelineState>('getTimelineState')
  if (state.videoTracks.length === 0) {
    await bridge.toolData('createTrack', { type: 'video' })
    state = await bridge.toolData<TimelineState>('getTimelineState')
  }
  const solid = await bridge.toolData<{ clipId?: string }>('createSolidClip', { trackId: state.videoTracks[0].id, start: 0, duration: SECONDS, color, name: `${name} solid` })
  if (!solid.clipId) throw new Error(`createSolidClip returned no clip id: ${JSON.stringify(solid).slice(0, 300)}`)
  return { compositionId, solidId: solid.clipId }
}

async function deckStatus(page: Page, slots: number[]): Promise<string[]> {
  return page.evaluate(async (slots) => {
    const { useMediaStore } = await import(/* @vite-ignore */ String('/src/stores/mediaStore/index.ts')) as { useMediaStore: { getState(): { slotDeckStates?: Record<number, { status: string }> } } }
    const states = useMediaStore.getState().slotDeckStates ?? {}
    return slots.map(slot => states[slot]?.status ?? 'none')
  }, slots)
}

async function activeComposition(page: Page): Promise<string | null> {
  return page.evaluate(async () => {
    const { useMediaStore } = await import(/* @vite-ignore */ String('/src/stores/mediaStore/index.ts')) as { useMediaStore: { getState(): { activeCompositionId: string | null } } }
    return useMediaStore.getState().activeCompositionId
  })
}

/** Arms MIDI Learn for a parameter (or the layer A fader when target is null) and sends the CC. */
async function learnKnob(page: Page, target: Record<string, unknown> | null, control: number): Promise<{ id: string; property: string; slotScope?: string; pickup?: boolean } | null> {
  return page.evaluate(async ({ target, control }) => {
    const mutations = await import(/* @vite-ignore */ String('/src/services/midi/midiBindingMutations.ts')) as { startLearningParameterMIDIBinding(target: Record<string, unknown>): void }
    const layers = await import(/* @vite-ignore */ String('/src/services/midi/midiSlotLayerTargets.ts')) as { createSlotLayerOpacityTarget(layer: number): Record<string, unknown> }
    const dispatcher = await import(/* @vite-ignore */ String('/src/services/midi/midiInputDispatcher.ts')) as { dispatchMIDIInputMessage(data: number[]): void }
    const { useMIDIStore } = await import(/* @vite-ignore */ String('/src/stores/midiStore.ts')) as { useMIDIStore: { getState(): { parameterBindings: Record<string, { id: string; clipId: string; property: string; slotScope?: string; pickup?: boolean }> } } }
    const learnTarget = target ?? layers.createSlotLayerOpacityTarget(0)
    mutations.startLearningParameterMIDIBinding(learnTarget)
    dispatcher.dispatchMIDIInputMessage([0xb0, control, 64])
    return Object.values(useMIDIStore.getState().parameterBindings)
      .find(binding => binding.clipId === learnTarget.clipId && binding.property === learnTarget.property) ?? null
  }, { target, control })
}

async function sendCC(page: Page, control: number, value: number): Promise<void> {
  await page.evaluate(async ({ control, value }) => {
    const dispatcher = await import(/* @vite-ignore */ String('/src/services/midi/midiInputDispatcher.ts')) as { dispatchMIDIInputMessage(data: number[]): void }
    dispatcher.dispatchMIDIInputMessage([0xb0, control, value])
  }, { control, value })
  // One damping/frame loop pass.
  await page.waitForTimeout(80)
}

async function liveValue(page: Page, clipId: string, property: string): Promise<number | undefined> {
  return page.evaluate(async ({ clipId, property }) => {
    const live = await import(/* @vite-ignore */ String('/src/services/midi/midiLiveValues.ts')) as { getMIDILiveValue(clipId: string, property: string, base: number): number | undefined }
    return live.getMIDILiveValue(clipId, property, 1)
  }, { clipId, property })
}
