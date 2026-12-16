import { describe, expect, it } from 'vitest'

/**
 * MapLibre and PMTiles load only with the map and never reach the main bundle. A source test, beside the
 * build's own check (`scripts/check-map-chunk.mjs`, run by `npm run build`, which reads the built chunks):
 *  - `maplibre-gl` and `pmtiles` are named only in `src/map/engine.ts`, and only inside `import()`;
 *  - `engine.ts`, `style.ts` and `MapPanel.tsx` are reached only through `import()`, from the map module.
 */

const files = import.meta.glob('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const shipped = Object.entries(files).filter(([path]) => !/\.test\.tsx?$/.test(path))

/** Every static import / re-export specifier in a source (`import x from 'y'`, `import 'y'`, `export … from 'y'`). */
function staticSpecifiers(source: string): string[] {
  const out: string[] = []
  for (const m of source.matchAll(/^\s*(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm)) {
    if (/^\s*(?:import|export)\s+type\s/.test(m[0])) continue
    out.push(m[1])
  }
  return out
}
const dynamicSpecifiers = (source: string) => [...source.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1])

describe('the map code stays out of the main bundle', () => {
  it('names maplibre-gl and pmtiles only in src/map/engine.ts, and only in import()', () => {
    const naming = shipped.filter(([, s]) => /['"](maplibre-gl|pmtiles)(\/[^'"]*)?['"]/.test(s.replace(/^\s*import\s+type\s.*$/gm, ''))).map(([p]) => p)
    expect(naming).toEqual(['/src/map/engine.ts'])
    const engine = files['/src/map/engine.ts']
    expect(staticSpecifiers(engine).filter((s) => /^(maplibre-gl|pmtiles)/.test(s))).toEqual([])
    expect(dynamicSpecifiers(engine).filter((s) => /^(maplibre-gl|pmtiles)/.test(s)).length).toBeGreaterThanOrEqual(2)
  })

  it('imports the map engine, its style and the panel statically only from inside the lazy panel', () => {
    for (const [path, source] of shipped) {
      for (const spec of staticSpecifiers(source)) {
        if (/(^|\/)(engine|style|MapPanel)$/.test(spec) && path.startsWith('/src/map/')) {
          expect(['/src/map/MapPanel.tsx', '/src/map/style.ts']).toContain(path)
        } else if (/map\/(engine|style|MapPanel)$/.test(spec)) {
          expect.fail(`${path} imports ${spec} statically`)
        }
      }
    }
  })

  it('reaches the panel only through import(), from the map stage', () => {
    const importers = shipped.filter(([, s]) => dynamicSpecifiers(s).some((d) => /(^|\/)MapPanel$/.test(d))).map(([p]) => p)
    expect(importers).toEqual(['/src/map/MapStage.tsx'])
  })
})
