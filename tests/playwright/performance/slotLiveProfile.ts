/**
 * Self/total-time breakdown of a CDP `Profiler` CPU profile (main thread of the editor page),
 * grouped by function, by source file and by coarse area (repository staging, clip restore,
 * render engine, React, GC...). Used by the slot benchmark to say where an editor
 * composition switch spends its time.
 */

export interface CpuProfileNode {
  id: number
  callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number }
  hitCount?: number
  children?: number[]
}

export interface CpuProfile { nodes: CpuProfileNode[]; startTime: number; endTime: number; samples?: number[]; timeDeltas?: number[] }

export interface ProfileRow { name: string; selfMs: number; totalMs: number; callers?: string[] }
export interface ProfileSummary {
  durationMs: number
  busyMs: number
  idleMs: number
  topSelf: ProfileRow[]
  topTotal: ProfileRow[]
  byFile: Array<{ file: string; selfMs: number }>
  byArea: Array<{ area: string; selfMs: number }>
}

const SYNTHETIC = new Set(['(root)', '(program)', '(idle)', '(garbage collector)'])

/** Coarse areas by source path; first match wins. */
const AREAS: Array<[RegExp, string]> = [
  [/src\/services\/project\/repository\//, 'project repository (staging, journals, publication)'],
  [/src\/services\/project\//, 'project load/save'],
  [/src\/stores\/timeline\/serialization\//, 'timeline clip restore (serialization)'],
  [/src\/stores\/timeline\//, 'timeline store'],
  [/src\/stores\/mediaStore\//, 'media store'],
  [/src\/services\/compositionRenderer|src\/services\/layerBuilder\/|src\/services\/render\//, 'layer building / composition renderer'],
  [/src\/engine\/(three|scene|model|gaussian)|three\b|three_/i, '3D engine (three.js, scene)'],
  [/src\/engine\//, 'WebGPU engine (compositor, effects, textures)'],
  [/src\/effects\//, 'effects'],
  [/src\/services\/mediaRuntime\/|src\/services\/timeline\//, 'media runtime / timeline services'],
  [/src\/components\/timeline\//, 'React: timeline components'],
  [/src\/components\/panels\//, 'React: panels'],
  [/src\/components\//, 'React: other components'],
  [/react-dom|scheduler|react\.js|react_jsx/, 'React runtime (reconcile/commit)'],
  [/zustand|immer/, 'zustand/immer'],
  [/src\/services\//, 'other services'],
  [/src\//, 'other app code'],
  [/node_modules/, 'other dependencies'],
]

export function analyzeCpuProfile(profile: CpuProfile, top = 30): ProfileSummary {
  const byId = new Map(profile.nodes.map(node => [node.id, node]))
  const parent = new Map<number, number>()
  for (const node of profile.nodes) for (const child of node.children ?? []) parent.set(child, node.id)
  const selfUs = new Map<number, number>()
  const samples = profile.samples ?? []
  const deltas = profile.timeDeltas ?? []
  for (let index = 0; index < samples.length; index++) {
    // A sample's time is the gap to the next sample (the last one gets the previous gap).
    const dt = deltas[index + 1] ?? deltas[index] ?? 0
    selfUs.set(samples[index], (selfUs.get(samples[index]) ?? 0) + Math.max(0, dt))
  }
  const key = (node: CpuProfileNode) => {
    const { functionName, url, lineNumber } = node.callFrame
    const name = functionName || '(anonymous)'
    return url ? `${name} ${shortUrl(url)}:${lineNumber + 1}` : name
  }
  // Total per node (self + descendants), computed bottom-up.
  const totalUs = new Map<number, number>()
  const order: number[] = []
  const root = profile.nodes.find(node => !parent.has(node.id))
  const stack = root ? [root.id] : []
  while (stack.length) {
    const id = stack.pop()!
    order.push(id)
    for (const child of byId.get(id)?.children ?? []) stack.push(child)
  }
  for (const id of order.reverse()) {
    const node = byId.get(id)!
    totalUs.set(id, (selfUs.get(id) ?? 0) + (node.children ?? []).reduce((sum, child) => sum + (totalUs.get(child) ?? 0), 0))
  }
  // Self time of each function split by its nearest app-code caller (natives such as getImageData
  // or fillRect only make sense with the function that called them).
  const callersByKey = new Map<string, Map<string, number>>()
  const callerOf = (id: number): string | null => {
    let ancestor = parent.get(id)
    while (ancestor !== undefined) {
      const node = byId.get(ancestor)!
      if (node.callFrame.url && !SYNTHETIC.has(node.callFrame.functionName)) return key(node)
      ancestor = parent.get(ancestor)
    }
    return null
  }
  const selfByKey = new Map<string, number>(), totalByKey = new Map<string, number>(), selfByFile = new Map<string, number>(), selfByArea = new Map<string, number>()
  for (const node of profile.nodes) {
    const k = key(node)
    const self = selfUs.get(node.id) ?? 0
    selfByKey.set(k, (selfByKey.get(k) ?? 0) + self)
    if (self) {
      const caller = callerOf(node.id)
      if (caller) {
        const callers = callersByKey.get(k) ?? new Map<string, number>()
        callers.set(caller, (callers.get(caller) ?? 0) + self)
        callersByKey.set(k, callers)
      }
      const file = node.callFrame.url ? shortUrl(node.callFrame.url) : node.callFrame.functionName || '(native)'
      selfByFile.set(file, (selfByFile.get(file) ?? 0) + self)
      selfByArea.set(areaOf(node), (selfByArea.get(areaOf(node)) ?? 0) + self)
    }
    // Recursion: count a function's total only at its outermost frame.
    let ancestor = parent.get(node.id), recursive = false
    while (ancestor !== undefined) {
      if (key(byId.get(ancestor)!) === k) { recursive = true; break }
      ancestor = parent.get(ancestor)
    }
    if (!recursive) totalByKey.set(k, (totalByKey.get(k) ?? 0) + (totalUs.get(node.id) ?? 0))
  }
  const ms = (us: number) => Math.round(us / 100) / 10
  const idleUs = profile.nodes.filter(node => node.callFrame.functionName === '(idle)').reduce((sum, node) => sum + (selfUs.get(node.id) ?? 0), 0)
  const durationUs = profile.endTime - profile.startTime
  const rows = (map: Map<string, number>) => [...map.entries()].filter(([name]) => !SYNTHETIC.has(name)).sort((a, b) => b[1] - a[1])
  return {
    durationMs: ms(durationUs),
    busyMs: ms(durationUs - idleUs),
    idleMs: ms(idleUs),
    topSelf: rows(selfByKey).slice(0, top).map(([name, self]) => ({ name, selfMs: ms(self), totalMs: ms(totalByKey.get(name) ?? 0),
      callers: [...(callersByKey.get(name) ?? new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([caller, us]) => `${caller} (${ms(us)} ms)`) })),
    topTotal: rows(totalByKey).slice(0, top).map(([name, total]) => ({ name, selfMs: ms(selfByKey.get(name) ?? 0), totalMs: ms(total) })),
    byFile: [...selfByFile.entries()].sort((a, b) => b[1] - a[1]).slice(0, top).map(([file, self]) => ({ file, selfMs: ms(self) })),
    byArea: [...selfByArea.entries()].sort((a, b) => b[1] - a[1]).map(([area, self]) => ({ area, selfMs: ms(self) })),
  }
}

function areaOf(node: CpuProfileNode): string {
  const { url, functionName } = node.callFrame
  if (!url) return functionName === '(garbage collector)' ? 'GC' : functionName === '(idle)' ? 'idle' : functionName === '(program)' ? 'native (program)' : `native: ${functionName || 'anonymous'}`
  for (const [pattern, area] of AREAS) if (pattern.test(url)) return area
  return 'other'
}

function shortUrl(url: string): string {
  try {
    const parsed = new URL(url)
    return parsed.pathname.replace(/^\/node_modules\/\.vite\/deps\//, 'deps/').replace(/^\//, '')
  } catch {
    return url
  }
}
