import type { Plugin } from 'vite'

/** Rollup's warning for an export passed on by a module that also depends on the exporting one, in another chunk. */
const CROSS_CHUNK_REEXPORT = 'CYCLIC_CROSS_CHUNK_REEXPORT'

/** Groups of chunks that import each other statically, directly or through others. */
export function findChunkCycles(imports: ReadonlyMap<string, readonly string[]>): string[][] {
  const reach = new Map<string, Set<string>>()
  for (const start of imports.keys()) {
    const seen = new Set<string>(), queue = [...imports.get(start)!]
    while (queue.length) {
      const name = queue.pop()!
      if (seen.has(name)) continue
      seen.add(name)
      queue.push(...imports.get(name) ?? [])
    }
    reach.set(start, seen)
  }
  const cycles: string[][] = [], grouped = new Set<string>()
  for (const [name, seen] of reach) {
    if (grouped.has(name) || !seen.has(name)) continue
    const cycle = [...seen].filter(other => reach.get(other)?.has(name)).toSorted()
    for (const other of cycle) grouped.add(other)
    cycles.push(cycle)
  }
  return cycles
}

/**
 * Stops the build when chunks depend on each other in a circle. Their code can then run before the code it
 * needs ("Cannot access 'x' before initialization"), and which build breaks changes with unrelated imports.
 * Import from the module that defines the export instead of one that passes it on. A circle inside one
 * chunk is not visible here; `npm run test:build-boot` starts the build for that.
 */
export function chunkCycleGuard(): Plugin {
  const reexports = new Set<string>()
  return {
    name: 'chunk-cycle-guard',
    apply: 'build',
    onLog(_level, log) {
      if (log.code === CROSS_CHUNK_REEXPORT) reexports.add(log.message)
    },
    generateBundle(_options, bundle) {
      const imports = new Map(Object.values(bundle).flatMap(item => item.type === 'chunk' ? [[item.fileName, item.imports] as const] : []))
      const problems = [...reexports, ...findChunkCycles(imports).map(cycle => `These chunks import each other: ${cycle.join(', ')}`)]
      reexports.clear()
      if (problems.length) this.error(`Circular dependency between chunks; import from the defining module directly.\n- ${problems.join('\n- ')}`)
    },
  }
}
