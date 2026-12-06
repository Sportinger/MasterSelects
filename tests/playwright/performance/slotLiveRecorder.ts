import type { Page } from '@playwright/test'

/**
 * Frame-accurate preview recorder for the Slot Grid live benchmark.
 *
 * Per animation frame the page copies the preview canvas into a 48x27 2D canvas
 * and classifies it there (no screenshot round trip, so every displayed frame is
 * seen): each pixel is dark, grey or one hue class (red, yellow, green, blue,
 * magenta, other); the frame label is
 *   - `rgb-thirds` when the left/middle/right thirds are red/green/blue (nested comp),
 *   - `black` when less than 3 % of the pixels are lit,
 *   - the hue class that holds at least 80 % of the lit pixels (`red`, `green`, `blue`,
 *     `yellow`, `magenta`),
 *   - `mixed` otherwise (a blend, a half-drawn frame, two layers at once).
 * Pointer clicks are time-stamped in the same clock (capture-phase listener,
 * `event.timeStamp`), as are changes of the editor composition and the live layer
 * slots, so a run can be split into phases.
 */

export interface RecorderSample { t: number; label: string; lit: number; share: number }
export interface RecorderEvent { t: number; kind: string; detail?: string }
export interface RecorderDump { samples: RecorderSample[]; events: RecorderEvent[] }

export const RECORD_WIDTH = 48
export const RECORD_HEIGHT = 27

/** Installs the recorder once per page (idempotent); it idles until `startRecording`. */
export async function installRecorder(page: Page): Promise<void> {
  await page.evaluate(async ({ width, height }) => {
    type Host = { __slotRecorder?: unknown }
    const host = window as unknown as Host
    if (host.__slotRecorder) return
    const { useMediaStore } = await import(/* @vite-ignore */ String('/src/stores/mediaStore/index.ts')) as {
      useMediaStore: { getState(): { activeCompositionId: string | null; activeLayerSlots: Record<number, string | null> }; subscribe(listener: (next: { activeCompositionId: string | null; activeLayerSlots: Record<number, string | null> }, previous: { activeCompositionId: string | null; activeLayerSlots: Record<number, string | null> }) => void): () => void }
    }
    const copy = document.createElement('canvas')
    copy.width = width
    copy.height = height
    const context = copy.getContext('2d', { willReadFrequently: true })!
    const recorder = {
      running: false,
      samples: [] as Array<{ t: number; label: string; lit: number; share: number }>,
      events: [] as Array<{ t: number; kind: string; detail?: string }>,
    }
    host.__slotRecorder = recorder
    const findCanvas = () => document.querySelector('[aria-label="Preview"] [data-testid="preview-canvas"]') as HTMLCanvasElement | null
      ?? document.querySelector('[data-testid="preview-canvas"]') as HTMLCanvasElement | null
    const classes = ['dark', 'grey', 'red', 'yellow', 'green', 'blue', 'magenta', 'other'] as const
    const classify = (r: number, g: number, b: number): number => {
      const max = Math.max(r, g, b), min = Math.min(r, g, b)
      if (max < 45) return 0
      const saturation = (max - min) / max
      if (saturation < 0.35) return 1
      let hue: number
      if (max === r) hue = ((g - b) / (max - min)) * 60
      else if (max === g) hue = (2 + (b - r) / (max - min)) * 60
      else hue = (4 + (r - g) / (max - min)) * 60
      if (hue < 0) hue += 360
      if (hue < 20 || hue >= 335) return 2
      if (hue < 75) return 3
      if (hue < 170) return 4
      if (hue >= 190 && hue < 265) return 5
      if (hue >= 265) return 6
      return 7
    }
    const dominant = (counts: number[], total: number, minShare: number): string | null => {
      let best = -1, bestCount = 0
      for (let index = 2; index < counts.length; index++) if (counts[index] > bestCount) { best = index; bestCount = counts[index] }
      return best >= 0 && bestCount >= total * minShare ? classes[best] : null
    }
    const tick = (now: number) => {
      if (!recorder.running) return
      const preview = findCanvas()
      if (!preview || preview.width === 0 || preview.height === 0) {
        recorder.samples.push({ t: now, label: 'no-canvas', lit: 0, share: 0 })
      } else {
        context.clearRect(0, 0, width, height)
        context.drawImage(preview, 0, 0, width, height)
        const data = context.getImageData(0, 0, width, height).data
        const all = new Array(classes.length).fill(0)
        const thirds = [new Array(classes.length).fill(0), new Array(classes.length).fill(0), new Array(classes.length).fill(0)]
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const offset = (y * width + x) * 4
            const cls = classify(data[offset], data[offset + 1], data[offset + 2])
            all[cls]++
            thirds[Math.min(2, Math.floor((x * 3) / width))][cls]++
          }
        }
        const total = width * height
        const lit = total - all[0]
        const thirdTotal = total / 3
        const thirdLabels = thirds.map(counts => dominant(counts, thirdTotal, 0.3))
        let label: string
        if (thirdLabels[0] === 'red' && thirdLabels[1] === 'green' && thirdLabels[2] === 'blue') label = 'rgb-thirds'
        else if (lit < total * 0.03) label = 'black'
        else label = dominant(all, lit, 0.8) ?? 'mixed'
        const top = Math.max(...all.slice(2))
        recorder.samples.push({ t: now, label, lit: Math.round((lit / total) * 1000) / 1000, share: lit ? Math.round((top / lit) * 1000) / 1000 : 0 })
      }
      requestAnimationFrame(tick)
    }
    ;(recorder as unknown as { start(): void }).start = () => {
      if (recorder.running) return
      recorder.running = true
      requestAnimationFrame(tick)
    }
    document.addEventListener('click', event => {
      if (!recorder.running) return
      const target = event.target as HTMLElement | null
      const slot = target?.closest?.('.slot-grid-item') as HTMLElement | null
      const tab = target?.closest?.('[role="tab"]') as HTMLElement | null
      recorder.events.push({ t: event.timeStamp, kind: 'click', detail: slot?.dataset.compId ?? tab?.title ?? target?.tagName })
    }, { capture: true })
    useMediaStore.subscribe((next, previous) => {
      if (!recorder.running) return
      if (next.activeCompositionId !== previous.activeCompositionId) recorder.events.push({ t: performance.now(), kind: 'activeComposition', detail: next.activeCompositionId ?? 'null' })
      if (next.activeLayerSlots !== previous.activeLayerSlots) recorder.events.push({ t: performance.now(), kind: 'layerSlots', detail: JSON.stringify(next.activeLayerSlots) })
    })
  }, { width: RECORD_WIDTH, height: RECORD_HEIGHT })
}

/** Clears the log and starts sampling. */
export async function startRecording(page: Page): Promise<void> {
  await page.evaluate(() => {
    const recorder = (window as unknown as { __slotRecorder?: { samples: unknown[]; events: unknown[]; start(): void } }).__slotRecorder
    if (!recorder) throw new Error('slot recorder not installed')
    recorder.samples.length = 0
    recorder.events.length = 0
    recorder.start()
  })
}

/** Stops sampling and returns the log. */
export async function stopRecording(page: Page): Promise<RecorderDump> {
  return page.evaluate(() => {
    const recorder = (window as unknown as { __slotRecorder?: { running: boolean; samples: RecorderSample[]; events: RecorderEvent[] } }).__slotRecorder
    if (!recorder) throw new Error('slot recorder not installed')
    recorder.running = false
    return { samples: recorder.samples.slice(), events: recorder.events.slice() }
  })
}

/** The current label without a recording (one synchronous classification of the preview). */
export async function currentLabel(page: Page): Promise<string> {
  await startRecording(page)
  await page.waitForFunction(() => ((window as unknown as { __slotRecorder?: { samples: unknown[] } }).__slotRecorder?.samples.length ?? 0) >= 3)
  const dump = await stopRecording(page)
  return dump.samples.at(-1)?.label ?? 'none'
}

/** Waits (polling the running recorder) until `label` shows on `stable` consecutive samples, or the timeout. */
export async function waitForLabel(page: Page, label: string, { timeoutMs = 15_000, stable = 3 } = {}): Promise<boolean> {
  try {
    await page.waitForFunction(({ label, stable }) => {
      const samples = (window as unknown as { __slotRecorder?: { samples: Array<{ label: string }> } }).__slotRecorder?.samples ?? []
      if (samples.length < stable) return false
      return samples.slice(-stable).every(sample => sample.label === label)
    }, { label, stable }, { timeout: timeoutMs, polling: 50 })
    return true
  } catch {
    return false
  }
}

/** Waits until `ms` milliseconds of samples have been recorded after the last event. */
export async function recordFor(page: Page, ms: number): Promise<void> {
  await page.waitForFunction((ms) => {
    const recorder = (window as unknown as { __slotRecorder?: { samples: Array<{ t: number }> } }).__slotRecorder
    const first = recorder?.samples[0]?.t, last = recorder?.samples.at(-1)?.t
    return first !== undefined && last !== undefined && last - first >= ms
  }, ms, { timeout: ms + 30_000, polling: 100 })
}

export interface Judgement {
  /** ms from the trigger to the first sample of `stable` consecutive target samples; null when never seen. */
  firstFrameMs: number | null
  /** ms from the trigger to the editor composition change (store), when there was one. */
  activeCompositionMs: number | null
  /** ms from the trigger to the live layer slot change (store), when there was one. */
  layerSlotsMs: number | null
  /** Labels seen between trigger and first target frame, as runs with their start offset: "black@14ms x8 · mixed@900ms x2". */
  before: string
  /** Wrong labels after the first target frame (flicker back), compressed. */
  after: string
  /** Longest gap between two consecutive samples after the trigger (ms): a main-thread stall shows here. */
  longestFrameGapMs: number
  samples: number
}

export function judge(dump: RecorderDump, target: string, triggerT: number, { stable = 3 } = {}): Judgement {
  const after = dump.samples.filter(sample => sample.t >= triggerT)
  let firstIndex = -1
  for (let index = 0; index + stable <= after.length; index++) {
    if (after.slice(index, index + stable).every(sample => sample.label === target)) { firstIndex = index; break }
  }
  const firstFrameMs = firstIndex >= 0 ? round(after[firstIndex].t - triggerT) : null
  // Runs of equal labels with their start offset from the trigger: "black@14ms x8 · red@1101ms x40".
  const compress = (samples: RecorderSample[]) => {
    const runs: string[] = []
    let last = '', count = 0, startT = 0
    for (const sample of samples) {
      if (sample.label === last) { count++; continue }
      if (count) runs.push(`${last}@${Math.round(startT - triggerT)}ms x${count}`)
      last = sample.label; count = 1; startT = sample.t
    }
    if (count) runs.push(`${last}@${Math.round(startT - triggerT)}ms x${count}`)
    return runs.join(' · ')
  }
  const event = (kind: string) => dump.events.find(entry => entry.kind === kind && entry.t >= triggerT)
  let longestFrameGapMs = 0
  const window = [{ t: triggerT }, ...after]
  for (let index = 1; index < window.length; index++) longestFrameGapMs = Math.max(longestFrameGapMs, window[index].t - window[index - 1].t)
  return {
    firstFrameMs,
    activeCompositionMs: event('activeComposition') ? round(event('activeComposition')!.t - triggerT) : null,
    layerSlotsMs: event('layerSlots') ? round(event('layerSlots')!.t - triggerT) : null,
    before: compress(firstIndex >= 0 ? after.slice(0, firstIndex) : after),
    after: firstIndex >= 0 ? compress(after.slice(firstIndex).filter(sample => sample.label !== target)) : '',
    longestFrameGapMs: round(longestFrameGapMs),
    samples: after.length,
  }
}

export interface Stats { n: number; median: number | null; p95: number | null; min: number | null; max: number | null; misses: number }

export function stats(values: Array<number | null>): Stats {
  const present = values.filter((value): value is number => value !== null).sort((a, b) => a - b)
  const pick = (q: number) => present.length ? present[Math.min(present.length - 1, Math.ceil(q * present.length) - 1)] : null
  return {
    n: values.length,
    median: present.length ? round(present.length % 2 ? present[(present.length - 1) / 2] : (present[present.length / 2 - 1] + present[present.length / 2]) / 2) : null,
    p95: pick(0.95),
    min: present[0] ?? null,
    max: present.at(-1) ?? null,
    misses: values.length - present.length,
  }
}

function round(value: number): number { return Math.round(value * 10) / 10 }
