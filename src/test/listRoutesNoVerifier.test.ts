import { describe, expect, it } from 'vitest'

/**
 * `GET /offices` and `/offices/groups` still ship `verified_by` names on every
 * row, so no list surface may print them -- "no column in `lib/columns.tsx`
 * and no grouped-row renderer reads `verified_by` or `closure.recorded_by`".
 *
 * A source test: every shipped file that calls `api.listOffices` or
 * `api.listOfficeGroups`, plus the columns module, is scanned. The office
 * panel is the one caller that also reads its own office's verifier; there
 * the list result is read for its length only.
 */

const files = import.meta.glob('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

const shipped = Object.entries(files).filter(([path]) => !/\.test\.tsx?$/.test(path) && !path.startsWith('/src/dev/'))

const LIST_CALL = /\bapi\.(listOffices|listOfficeGroups)\s*\(/
const NAME_READ = /\b(verified_by|recorded_by)\b/

/** The office panel reads its own single office's verifier (from `getOffice`
 *  and `verifyOffice`); its list calls only count rows. */
const SINGLE_OFFICE_READERS = new Set(['/src/pages/OfficeDetailPanel.tsx'])

describe('no list surface prints a verifier or a closure recorder', () => {
  const listSurfaces = shipped.filter(([path, source]) =>
    path !== '/src/lib/api.ts' && (LIST_CALL.test(source) || path === '/src/lib/columns.tsx'))

  it('finds the list surfaces', () => {
    const paths = listSurfaces.map(([p]) => p)
    expect(paths).toContain('/src/lib/columns.tsx')
    expect(paths).toContain('/src/pages/Search.tsx')
    expect(paths.length).toBeGreaterThanOrEqual(3)
  })

  it('reads neither name, nor its badge, from a list row', () => {
    const hits = listSurfaces
      .filter(([path]) => !SINGLE_OFFICE_READERS.has(path))
      .filter(([, source]) => NAME_READ.test(source))
      .map(([path]) => path)
    expect(hits).toEqual([])
  })

  it('the office panel reads a list page only for its length', () => {
    const source = files['/src/pages/OfficeDetailPanel.tsx']
    const rowsReads = source.match(/\bpage\.rows\b[.\w]*/g) ?? []
    expect(rowsReads.length).toBeGreaterThan(0)
    expect(rowsReads.every((r) => r === 'page.rows.length')).toBe(true)
    // Its verifier and recorder reads all come off the single office.
    const nameReads = source.match(/[\w.?]*\b(verified_by|recorded_by)\b/g) ?? []
    expect(nameReads.length).toBeGreaterThan(0)
    for (const read of nameReads) expect(read, read).toMatch(/^office\.(closure\??\.)?(verified_by|recorded_by)/)
  })
})
