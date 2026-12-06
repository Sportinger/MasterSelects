import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { test, type BrowserContext, type Page, type TestInfo } from '@playwright/test'
import { DEFAULT_REPO_ROOT, type BridgeClient } from '../fixtures/bridgeClient'
import { EditorPage } from '../fixtures/editorPage'
import { warmGpu } from '../fixtures/frameCodeProject'
import { buildSlotLiveProject, SIGNATURE, type SlotCompKey, type SlotLiveProject } from './slotLiveProject'
import {
  installRecorder, judge, recordFor, startRecording, stats, stopRecording, waitForLabel,
  type Judgement, type RecorderDump,
} from './slotLiveRecorder'
import { analyzeCpuProfile, type CpuProfile, type ProfileSummary } from './slotLiveProfile'

/**
 * Slot Grid live-performance benchmark (diagnostic, not a release gate).
 *
 * One show-shaped project per worker (slotLiveProject.ts: 3 noise comps of ten 4K
 * solids with analog-signal-lab + mask, a 3D comp with two GLB boxes and a camera,
 * a nested comp, an image control comp), then:
 *
 *  1. editor composition switch: real click on the composition tab -> first frame of
 *     the new composition in the preview canvas;
 *  2. slot trigger, default path (flags off): real click on a filled slot -> first frame;
 *  3. the same with `useLiveSlotTrigger`, and with `useLiveSlotTrigger + useWarmSlotDecks`
 *     (window.__ENGINE_FLAGS__), including whether the slot content renders at all;
 *  4. CPU profiles (CDP Profiler) of single switches, editor tab and default slot click,
 *     each with a self/total-time breakdown by function, file and area.
 *
 * Every frame of the preview is classified in the page (slotLiveRecorder.ts); times are
 * page clock (performance.now / event.timeStamp). The JSON summary is attached to the last
 * test and written to test-results/playwright/slot-live-latency.json.
 *
 * Run: MASTERSELECTS_E2E_HEADLESS=1 MASTERSELECTS_E2E_PORT=4391 npx playwright test
 *      tests/playwright/performance/slot-live-latency.spec.ts
 * Env: MASTERSELECTS_SLOT_BENCH_RUNS (default 5 per target type),
 *      MASTERSELECTS_SLOT_BENCH_TIMEOUT_MS (default 20000, wait for a target frame),
 *      MASTERSELECTS_SLOT_BENCH_LIVE_TIMEOUT_MS (default 6000 on the live paths),
 *      MASTERSELECTS_SLOT_BENCH_PROFILE=0 skips the CPU profile,
 *      MASTERSELECTS_SLOT_BENCH_TRANSITION (default 0 = cut; slot crossfade seconds).
 */

const RUNS = positiveInt(process.env.MASTERSELECTS_SLOT_BENCH_RUNS, 5)
const TARGET_TIMEOUT_MS = positiveInt(process.env.MASTERSELECTS_SLOT_BENCH_TIMEOUT_MS, 20_000)
const LIVE_TIMEOUT_MS = positiveInt(process.env.MASTERSELECTS_SLOT_BENCH_LIVE_TIMEOUT_MS, 6_000)
const PROFILE = process.env.MASTERSELECTS_SLOT_BENCH_PROFILE !== '0'
// Slot transition time on the live paths: 0 (cut) measures the trigger, not the crossfade.
const TRANSITION_SECONDS = Math.max(0, Number(process.env.MASTERSELECTS_SLOT_BENCH_TRANSITION ?? 0) || 0)
const OUT_DIR = path.join(DEFAULT_REPO_ROOT, 'test-results', 'playwright', 'slot-live-latency')
/** Time recorded after the target frame was confirmed (flicker-back check). */
const TAIL_MS = 600

type TypeKey = 'noise' | 'scene3d' | 'nested' | 'image'
const typeOf = (key: SlotCompKey): TypeKey => key.startsWith('noise') ? 'noise' : key === 'scene3d' ? 'scene3d' : key === 'nested' ? 'nested' : 'image'
const NOISE_ROTATION: SlotCompKey[] = ['noiseRed', 'noiseGreen', 'noiseBlue']
/** One round: noise -> 3D -> nested -> image control; consecutive targets always look different. */
const roundTargets = (round: number): SlotCompKey[] => [NOISE_ROTATION[round % 3], 'scene3d', 'nested', 'imageControl']

interface RunRecord { mode: string; round: number; from: SlotCompKey | null; to: SlotCompKey; target: string; judgement: Judgement; layerProbe?: LayerProbe; logMs?: number | null; steady?: SteadyStats | null }
/** Engine render rate while the triggered slot plays (bridge getStats, about 1 s after the first frame). */
interface SteadyStats { fps: number | null; targetFps: number | null; renderPassMs: number | null; previewRenderFps: number | null }
interface ModeResult { mode: string; flags: Record<string, boolean>; runs: RunRecord[]; byType: Record<string, ReturnType<typeof stats>>; byTypeWarm: Record<string, ReturnType<typeof stats>>; steadyFpsByType: Record<string, ReturnType<typeof stats>>; notes: string[] }
interface ProfiledSwitch extends ProfileSummary { path: 'editor' | 'slot'; from: SlotCompKey; to: SlotCompKey; firstFrameMs: number | null; activeCompositionMs: number | null; navigateLogMs: number | null; longestFrameGapMs: number; file: string }
interface LayerProbe { layerActive: boolean; clipSources: string[]; innerLayers: number | null }

interface Shared {
  context: BrowserContext
  page: Page
  editor: EditorPage
  bridge: BridgeClient
  project: SlotLiveProject
}

let shared: Shared | null = null
const summary: {
  startedAt: string
  revision: string | null
  host: Record<string, unknown>
  project?: Record<string, unknown>
  modes: Record<string, ModeResult>
  profiles?: ProfiledSwitch[]
  evidence: Record<string, string>
} = { startedAt: new Date().toISOString(), revision: null, host: {}, modes: {}, evidence: {} }

test.describe.configure({ mode: 'serial', timeout: 900_000 })

test.describe('slot grid live latency @module:performance-stress', () => {
  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    if (!baseURL) throw new Error('Playwright baseURL must be configured')
    await mkdir(OUT_DIR, { recursive: true })
    summary.revision = await gitRevision()
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
    const page = await context.newPage()
    await warmGpu(page, baseURL)
    const editor = await EditorPage.bootstrap(page, { baseURL, tabId: randomUUID() })
    const project = await buildSlotLiveProject(page, editor.bridge)
    await editor.waitForProjectIdle(60_000)
    await installRecorder(page)
    summary.host = await page.evaluate(async () => {
      const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ info?: Record<string, string> } | null> } }).gpu
      const adapter = gpu ? await gpu.requestAdapter() : null
      const flags = (window as unknown as { __ENGINE_FLAGS__?: Record<string, unknown> }).__ENGINE_FLAGS__ ?? {}
      return {
        userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency, devicePixelRatio: window.devicePixelRatio,
        adapter: adapter?.info ? { vendor: adapter.info.vendor, architecture: adapter.info.architecture, description: adapter.info.description } : null,
        slotFlagsPresent: { useLiveSlotTrigger: 'useLiveSlotTrigger' in flags, useWarmSlotDecks: 'useWarmSlotDecks' in flags },
      }
    })
    summary.host.headless = process.env.MASTERSELECTS_E2E_HEADLESS === '1'
    summary.project = { buildMs: project.buildMs, comps: Object.values(project.comps).map(comp => ({ key: comp.key, name: comp.name, slot: `A${comp.slotIndex + 1}`, clips: comp.clipCount })) }
    shared = { context, page, editor, bridge: editor.bridge, project }
  })

  test('1 editor composition switch (composition tab click)', async ({}, testInfo) => {
    const { page, project } = need()
    await setFlags(page, { useLiveSlotTrigger: false, useWarmSlotDecks: false })
    await resetLayers(page)
    await showTimeline(page)
    const result = newMode('editorSwitch', { useLiveSlotTrigger: false, useWarmSlotDecks: false })
    let current = await activeKey(page, project)
    for (let round = 0; round < RUNS; round++) {
      for (const to of roundTargets(round)) {
        const comp = project.comps[to]
        const tab = page.locator(`.dock-tab[role="tab"][title="${comp.name}"]`)
        await clearSwitchLog(page)
        const run = await measure(page, testInfo, `editor-${round}-${to}`, SIGNATURE[to], TARGET_TIMEOUT_MS, () => tab.click())
        result.runs.push({ mode: result.mode, round, from: current, to, target: SIGNATURE[to], judgement: run, logMs: await lastSwitchLogMs(page) })
        current = to
      }
    }
    finishMode(result)
    await attach(testInfo, 'editor-switch.json', result)
  })

  test('2 slot trigger, default path (flags off)', async ({}, testInfo) => {
    const { page } = need()
    const result = await runSlotMode(page, testInfo, 'slotDefault', { useLiveSlotTrigger: false, useWarmSlotDecks: false }, TARGET_TIMEOUT_MS)
    await attach(testInfo, 'slot-default.json', result)
  })

  test('3 slot trigger, useLiveSlotTrigger', async ({}, testInfo) => {
    const { page } = need()
    const result = await runSlotMode(page, testInfo, 'slotLive', { useLiveSlotTrigger: true, useWarmSlotDecks: false }, LIVE_TIMEOUT_MS)
    await attach(testInfo, 'slot-live.json', result)
  })

  test('4 slot trigger, useLiveSlotTrigger + useWarmSlotDecks', async ({}, testInfo) => {
    const { page } = need()
    const result = await runSlotMode(page, testInfo, 'slotLiveWarm', { useLiveSlotTrigger: true, useWarmSlotDecks: true }, LIVE_TIMEOUT_MS)
    await attach(testInfo, 'slot-live-warm.json', result)
  })

  test('5 CPU profiles of single switches (editor tab and default slot click)', async ({}, testInfo) => {
    test.skip(!PROFILE, 'MASTERSELECTS_SLOT_BENCH_PROFILE=0')
    const { context, page, project } = need()
    await setFlags(page, { useLiveSlotTrigger: false, useWarmSlotDecks: false })
    await resetLayers(page)
    const cdp = await context.newCDPSession(page)
    await cdp.send('Profiler.enable')
    await cdp.send('Profiler.setSamplingInterval', { interval: 250 })
    const profiles: ProfiledSwitch[] = []
    for (const path_ of ['editor', 'slot'] as const) {
      if (path_ === 'editor') await showTimeline(page)
      else await showSlotGrid(page)
      // Start from the image control so every profiled switch changes the picture.
      const start = path_ === 'editor'
        ? page.locator(`.dock-tab[role="tab"][title="${project.comps.imageControl.name}"]`)
        : page.locator(`.slot-grid-item[data-comp-id="${project.comps.imageControl.id}"]`)
      await measure(page, testInfo, `profile-${path_}-start`, SIGNATURE.imageControl, TARGET_TIMEOUT_MS, () => start.click(), 300)
      let from: SlotCompKey = 'imageControl'
      for (const to of ['noiseRed', 'scene3d', 'nested', 'imageControl'] as SlotCompKey[]) {
        const target = path_ === 'editor'
          ? page.locator(`.dock-tab[role="tab"][title="${project.comps[to].name}"]`)
          : page.locator(`.slot-grid-item[data-comp-id="${project.comps[to].id}"]`)
        await clearSwitchLog(page)
        await cdp.send('Profiler.start')
        const run = await measure(page, testInfo, `profile-${path_}-${to}`, SIGNATURE[to], TARGET_TIMEOUT_MS, () => target.click(), 0)
        const { profile } = await cdp.send('Profiler.stop') as { profile: CpuProfile }
        const file = path.join(OUT_DIR, `switch-${path_}-${from}-to-${to}.cpuprofile`)
        await writeFile(file, JSON.stringify(profile))
        profiles.push({ path: path_, from, to, firstFrameMs: run.firstFrameMs, activeCompositionMs: run.activeCompositionMs,
          navigateLogMs: await lastSwitchLogMs(page), longestFrameGapMs: run.longestFrameGapMs, file, ...analyzeCpuProfile(profile, 20) })
        from = to
      }
    }
    await cdp.detach()
    await resetLayers(page)
    await showTimeline(page)
    summary.profiles = profiles
    await attach(testInfo, 'switch-profiles.json', profiles)
  })

  test.afterAll(async ({}, testInfo) => {
    if (!shared) return
    for (const mode of Object.values(summary.modes)) {
      console.log(`[slot-bench] ${mode.mode}: ${Object.entries(mode.byType).map(([type, s]) => `${type} median ${s.median} p95 ${s.p95} min ${s.min} max ${s.max} misses ${s.misses}/${s.n}${mode.steadyFpsByType[type] ? ` fps ${mode.steadyFpsByType[type].median}` : ''}`).join(' | ')}`)
    }
    const file = path.join(OUT_DIR, 'slot-live-latency.json')
    await writeFile(file, JSON.stringify(summary, null, 2))
    console.log(`[slot-bench] summary: ${file}`)
    void testInfo
  })
})

function need(): Shared {
  if (!shared) throw new Error('The slot benchmark project was not built')
  return shared
}

function newMode(mode: string, flags: Record<string, boolean>): ModeResult {
  const result: ModeResult = { mode, flags, runs: [], byType: {}, byTypeWarm: {}, steadyFpsByType: {}, notes: [] }
  summary.modes[mode] = result
  return result
}

function finishMode(result: ModeResult): void {
  const types = [...new Set(result.runs.map(run => typeOf(run.to)))]
  for (const type of types) {
    const runs = result.runs.filter(run => typeOf(run.to) === type)
    result.byType[type] = stats(runs.map(run => run.judgement.firstFrameMs))
    // The first trigger of each type compiles shaders / loads models; the warm figure leaves it out.
    result.byTypeWarm[type] = stats(runs.slice(1).map(run => run.judgement.firstFrameMs))
    if (runs.some(run => run.steady)) result.steadyFpsByType[type] = stats(runs.map(run => run.steady?.fps ?? null))
  }
}

async function runSlotMode(page: Page, testInfo: TestInfo, mode: string, flags: { useLiveSlotTrigger: boolean; useWarmSlotDecks: boolean }, timeoutMs: number): Promise<ModeResult> {
  const { project } = need()
  await showTimeline(page)
  await setFlags(page, flags)
  await resetLayers(page)
  // Start every slot mode from the empty Main Comp in the editor, playback paused.
  await page.locator('.dock-tab[role="tab"][title="Main Comp"]').click()
  await waitForEditor(page, null)
  await showSlotGrid(page)
  await setSlotTransitions(page, project, TRANSITION_SECONDS)
  if (flags.useWarmSlotDecks) await rearmWarmDecks(page, project)
  const result = newMode(mode, flags)
  result.notes.push(`slot transition ${TRANSITION_SECONDS} s`)
  if (flags.useWarmSlotDecks) result.notes.push(`deck states before first trigger: ${JSON.stringify(await deckStates(page))}`)
  let current: SlotCompKey | null = null
  for (let round = 0; round < RUNS; round++) {
    for (const to of roundTargets(round)) {
      const comp = project.comps[to]
      const slot = page.locator(`.slot-grid-item[data-comp-id="${comp.id}"]`)
      const run = await measure(page, testInfo, `${mode}-${round}-${to}`, SIGNATURE[to], timeoutMs, () => slot.click())
      const layerProbe = flags.useLiveSlotTrigger ? await probeLayer(page, 0) : undefined
      const steady = await steadyStats(page)
      result.runs.push({ mode, round, from: current, to, target: SIGNATURE[to], judgement: run, layerProbe, steady })
      current = to
      if (run.firstFrameMs === null && round === 0) {
        const shot = path.join(OUT_DIR, `${mode}-${to}-miss.png`)
        await previewCanvas(page).screenshot({ path: shot }).catch(() => undefined)
        summary.evidence[`${mode}-${to}`] = shot
      }
    }
  }
  finishMode(result)
  for (const type of Object.keys(result.byType)) {
    const runs = result.runs.filter(run => typeOf(run.to) === type)
    const rendered = runs.filter(run => run.judgement.firstFrameMs !== null).length
    const seen = [...new Set(runs.map(run => run.judgement.before.split(' · ').map(part => part.replace(/@.*$/, '')).join('>')))].slice(0, 3)
    result.notes.push(`${type}: target frame seen in ${rendered}/${runs.length} triggers; labels seen: ${seen.join(' | ')}`)
    const probe = runs.find(run => run.layerProbe)?.layerProbe
    if (probe) result.notes.push(`${type}: layer A probe ${JSON.stringify(probe)}`)
  }
  await resetLayers(page)
  await setFlags(page, { useLiveSlotTrigger: false, useWarmSlotDecks: false })
  return result
}

/**
 * One trigger: start recording, wait until the previous picture is stable, act, then
 * wait for `target` on three consecutive frames (or the timeout) and record a tail.
 */
async function measure(page: Page, testInfo: TestInfo, name: string, target: string, timeoutMs: number, act: () => Promise<void>, tailMs = TAIL_MS): Promise<Judgement> {
  await startRecording(page)
  await recordFor(page, 250)
  const before = Date.now()
  await act()
  const seen = await waitForLabel(page, target, { timeoutMs, stable: 3 })
  if (seen && tailMs > 0) await page.waitForTimeout(tailMs)
  const dump: RecorderDump = await stopRecording(page)
  const click = dump.events.find(event => event.kind === 'click')
  const triggerT = click?.t ?? (dump.samples.at(-1)?.t ?? 0) - (Date.now() - before)
  const judgement = judge(dump, target, triggerT)
  testInfo.annotations.push({ type: 'slot-bench', description: `${name}: ${judgement.firstFrameMs ?? 'miss'} ms (${judgement.before || 'direct'})` })
  return judgement
}

async function steadyStats(page: Page): Promise<SteadyStats | null> {
  await page.waitForTimeout(400)
  try {
    const data = await need().bridge.toolData<{ fps?: number; targetFps?: number; timing?: { renderPass?: number }; playback?: { previewRenderFps?: number } }>('getStats', {}, { timeoutMs: 5_000 })
    return { fps: data.fps ?? null, targetFps: data.targetFps ?? null, renderPassMs: data.timing?.renderPass ?? null, previewRenderFps: data.playback?.previewRenderFps ?? null }
  } catch {
    return null
  }
}

async function setFlags(page: Page, flags: Record<string, boolean>): Promise<void> {
  await page.evaluate((flags) => {
    const target = (window as unknown as { __ENGINE_FLAGS__?: Record<string, unknown> }).__ENGINE_FLAGS__
    if (!target) throw new Error('window.__ENGINE_FLAGS__ is missing')
    Object.assign(target, flags)
  }, flags)
}

async function resetLayers(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { useMediaStore } = await import(/* @vite-ignore */ String('/src/stores/mediaStore/index.ts')) as { useMediaStore: { getState(): { deactivateAllLayers(): void } } }
    const { useTimelineStore } = await import(/* @vite-ignore */ String('/src/stores/timeline/index.ts')) as { useTimelineStore: { getState(): { pause(): void } } }
    useTimelineStore.getState().pause()
    useMediaStore.getState().deactivateAllLayers()
  })
}

/** Re-applies the slot assignments so the Slot Grid prepares warm decks for the flag just turned on. */
async function rearmWarmDecks(page: Page, project: SlotLiveProject): Promise<void> {
  await page.evaluate(async (assignments) => {
    const { useMediaStore } = await import(/* @vite-ignore */ String('/src/stores/mediaStore/index.ts')) as {
      useMediaStore: { getState(): { slotAssignments: Record<string, number> }; setState(patch: Record<string, unknown>): void }
    }
    useMediaStore.setState({ slotAssignments: { ...useMediaStore.getState().slotAssignments, ...Object.fromEntries(assignments) } })
  }, Object.values(project.comps).map(comp => [comp.id, comp.slotIndex] as [string, number]))
  // Give the decks time to warm (status per slot is reported in the notes).
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    const states = await deckStates(page)
    const values = Object.values(states)
    if (values.length >= Object.keys(project.comps).length && values.every(status => status !== 'warming' && status !== 'cold')) break
    await page.waitForTimeout(250)
  }
}

async function deckStates(page: Page): Promise<Record<string, string>> {
  return page.evaluate(async () => {
    const { useMediaStore } = await import(/* @vite-ignore */ String('/src/stores/mediaStore/index.ts')) as { useMediaStore: { getState(): { slotDeckStates?: Record<number, { status: string }> } } }
    return Object.fromEntries(Object.entries(useMediaStore.getState().slotDeckStates ?? {}).map(([slot, state]) => [slot, state.status]))
  })
}

/** What the live layer holds: its slot rig (status, clip count) and whether it draws a layer now. */
async function probeLayer(page: Page, layerIndex: number): Promise<LayerProbe> {
  return page.evaluate(async (layerIndex) => {
    const module = await import(/* @vite-ignore */ String('/src/services/layerPlaybackManager.ts')).catch(() => null) as null | {
      layerPlaybackManager?: {
        getLayerState?(index: number): { rig?: { status: string; sourceIds: Map<string, string> } | null } | undefined
        getLayerPlaybackInfo?(index: number): { shouldRender: boolean } | null
      }
    }
    const manager = module?.layerPlaybackManager
    const state = manager?.getLayerState?.(layerIndex)
    const rig = state?.rig
    return {
      layerActive: Boolean(state),
      clipSources: rig ? [`rig:${rig.status}:${rig.sourceIds.size} clips`] : [],
      innerLayers: manager?.getLayerPlaybackInfo?.(layerIndex)?.shouldRender ? 1 : 0,
    }
  }, layerIndex)
}

/** Every slot's crossfade time (Slot Clip settings). */
async function setSlotTransitions(page: Page, project: SlotLiveProject, seconds: number): Promise<void> {
  await page.evaluate(async ({ ids, seconds }) => {
    const { useMediaStore } = await import(/* @vite-ignore */ String('/src/stores/mediaStore/index.ts')) as {
      useMediaStore: { getState(): {
        compositions: Array<{ id: string; duration: number }>
        updateSlotClipSettings(compId: string, duration: number, updates: Record<string, unknown>): void
      } }
    }
    const media = useMediaStore.getState()
    for (const id of ids) {
      const comp = media.compositions.find(candidate => candidate.id === id)
      if (comp) media.updateSlotClipSettings(id, comp.duration, { transitionTime: seconds })
    }
  }, { ids: Object.values(project.comps).map(comp => comp.id), seconds })
}

async function showSlotGrid(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: 'Slot Grid View' })
  if (await toggle.isVisible().catch(() => false)) await toggle.click()
  await page.locator('.slot-grid-item[data-comp-id]').first().waitFor({ state: 'visible', timeout: 10_000 })
}

async function showTimeline(page: Page): Promise<void> {
  const back = page.getByRole('button', { name: 'Back to Timeline' })
  if (await back.isVisible().catch(() => false)) await back.click()
}

async function activeKey(page: Page, project: SlotLiveProject): Promise<SlotCompKey | null> {
  const id = await page.evaluate(async () => {
    const { useMediaStore } = await import(/* @vite-ignore */ String('/src/stores/mediaStore/index.ts')) as { useMediaStore: { getState(): { activeCompositionId: string | null } } }
    return useMediaStore.getState().activeCompositionId
  })
  return (Object.values(project.comps).find(comp => comp.id === id)?.key) ?? null
}

async function waitForEditor(page: Page, key: SlotCompKey | null): Promise<void> {
  const { project } = need()
  await page.waitForFunction(async (wanted) => {
    const { useMediaStore } = await import(/* @vite-ignore */ String('/src/stores/mediaStore/index.ts')) as { useMediaStore: { getState(): { activeCompositionId: string | null; compositions: Array<{ id: string; name: string }> } } }
    const state = useMediaStore.getState()
    const active = state.compositions.find(comp => comp.id === state.activeCompositionId)
    return wanted ? state.activeCompositionId === wanted : active?.name === 'Main Comp'
  }, key ? project.comps[key].id : null, { timeout: 30_000 })
}

/** The in-product duration of the last editor composition switch (CompositionNavigation log), when logged. */
async function clearSwitchLog(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { Logger } = await import(/* @vite-ignore */ String('/src/services/logger.ts')) as { Logger: { enable(modules: string): void; setLevel(level: string): void } }
    Logger.setLevel('INFO')
    Logger.enable('CompositionNavigation')
    ;(window as unknown as { __slotBenchLogMark?: number }).__slotBenchLogMark = Date.now()
  })
}

async function lastSwitchLogMs(page: Page): Promise<number | null> {
  return page.evaluate(async () => {
    const { Logger } = await import(/* @vite-ignore */ String('/src/services/logger.ts')) as { Logger: { search(keyword: string): Array<{ timestamp: string; data?: { durationMs?: number } }> } }
    const mark = (window as unknown as { __slotBenchLogMark?: number }).__slotBenchLogMark ?? 0
    const entries = Logger.search('Composition switched').filter(entry => Date.parse(entry.timestamp) >= mark - 5)
    return entries.at(-1)?.data?.durationMs ?? null
  })
}

function previewCanvas(page: Page) {
  return page.getByRole('region', { name: 'Preview' }).getByTestId('preview-canvas')
}

async function attach(testInfo: TestInfo, name: string, value: unknown): Promise<void> {
  await testInfo.attach(name, { body: Buffer.from(JSON.stringify(value, null, 2)), contentType: 'application/json' })
}

async function gitRevision(): Promise<string | null> {
  try {
    const { execFile } = await import('node:child_process')
    return await new Promise(resolve => execFile('git', ['-C', DEFAULT_REPO_ROOT, 'rev-parse', '--abbrev-ref', 'HEAD'], (error, branch) => {
      if (error) return resolve(null)
      execFile('git', ['-C', DEFAULT_REPO_ROOT, 'rev-parse', '--short', 'HEAD'], (error2, sha) => resolve(error2 ? branch.trim() : `${branch.trim()}@${sha.trim()}`))
    }))
  } catch {
    return null
  }
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}
