import { describe, it, expect } from 'vitest'

/**
 * The frontend side of the API's check that every write route is
 * classified: every `.tsx` file that calls one
 * of the guarded write APIs must import `lib/phiGuard` itself, or hand the
 * text to a component that already does (`NoteList`).
 *
 * The ticket writes go through `lib/ticketsApi.ts` (`ticketsApi.file`, `.message`,
 * `.move`, `.sendToTriage`, `.resolve`), from `pages/tickets/AskOrReport.tsx`
 * and `pages/tickets/TicketDetail.tsx`, which guard every field themselves.
 *
 * This does not check that the guard is *used correctly* -- the per-form tests
 * do that -- only that nobody added a new call to one of these APIs and forgot
 * the guard (or the delegation) entirely. A new form calling one of these
 * without either fails this test, the same way a new API route in neither
 * `FREE_TEXT_WRITES` nor `NO_FREE_TEXT_WRITES` fails `route_audit`.
 */

// Every method whose call carries text the PHI guard's checks must see
// before it leaves the browser. `updateOffice` is listed by name so no
// caller slips through unguarded; the regex matches it wherever one
// appears.
const GUARDED_CALLS = [
  'addNote', 'updateNote', 'submitChangeRequest', 'proposeClosure', 'proposeReopen',
  'rejectChangeRequest', 'updateOffice',
  // lib/ticketsApi.ts: every free-text ticket write.
  'file', 'message', 'move', 'sendToTriage', 'resolve',
]

const CALL_PATTERN = new RegExp(`\\b(?:api|paApi|ticketsApi)\\.(?:${GUARDED_CALLS.join('|')})\\b`)
const IMPORTS_PHI_GUARD = /from ['"](?:\.\.\/)*lib\/phiGuard['"]/

/**
 * A file that calls a guarded API without importing `lib/phiGuard` itself is
 * fine only when it hands the text to one of these already-guarded shared
 * components instead -- or is a dev-only fixture, never shipped to users.
 */
const ALLOW_LIST: Record<string, string> = {
  'src/pages/settings/NotesTab.tsx': 'delegates to components/NoteList, which guards updateNote',
}

function isDevFixture(path: string): boolean {
  return path.includes('/src/dev/')
}

describe('every guarded-API call site imports the guard, or delegates to one that does', () => {
  const files = import.meta.glob('/src/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<
    string,
    string
  >

  const candidates = Object.entries(files).filter(
    ([path, source]) => !path.endsWith('.test.tsx') && CALL_PATTERN.test(source),
  )

  // A file this suite has never heard of failing silently would defeat the
  // point -- so it asserts there is at least something to check, the same way
  // the API's route walk asserts on a fixed route count rather than "some".
  it('finds at least the known free-text call sites', () => {
    const paths = candidates.map(([p]) => p)
    for (const expected of [
      'src/pages/OfficeDetailPanel.tsx', 'src/pages/OfficeWizard.tsx', 'src/pages/BulkEditDrawer.tsx',
      'src/pages/ReviewQueue.tsx', 'src/pages/catalog/ClosedOfficesTab.tsx',
      'src/pages/settings/NotesTab.tsx',
      'src/pages/tickets/AskOrReport.tsx', 'src/pages/tickets/TicketDetail.tsx',
    ]) {
      expect(paths.some((p) => p.endsWith(expected))).toBe(true)
    }
  })

  it.each(candidates.map(([path]) => [path] as const))('%s imports the guard or is allow-listed', (path) => {
    const source = files[path]
    const relative = path.replace(/^\/+/, '')

    if (IMPORTS_PHI_GUARD.test(source)) return
    if (isDevFixture(path)) return
    if (Object.keys(ALLOW_LIST).some((allowed) => relative.endsWith(allowed.replace('src/', '')))) return

    throw new Error(
      `${relative} calls a guarded API (${GUARDED_CALLS.filter((c) => new RegExp(`\\b(?:api|paApi|ticketsApi)\\.${c}\\b`).test(source)).join(', ')}) ` +
      "but does not import lib/phiGuard and is not on the allow-list. Either guard it directly " +
      '(refuse()/refusalFromError() before the call) or delegate to NoteList and add it ' +
      'to phiGuardCoverage.test.ts’s ALLOW_LIST with a one-line reason.',
    )
  })
})
