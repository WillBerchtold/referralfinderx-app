import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { AuthContext, type AuthState } from '../auth/authContext'
import type { CurrentUser } from '../lib/types'
import SuggestNodeChange, {
  GroupRecordSuggest, PlaceRecordSuggest, PracticeRecordSuggest, SuggestGate,
} from './SuggestNodeChange'
import type { BulkScope } from './bulkScope'
import type { GroupPractice, GroupRecordData, PlaceRecordData } from '../lib/directory'

// The entry on a group, practice or place: offered
// to Basic and up, never to Lite, never outside the signed-in app. Every name
// is synthetic.

afterEach(cleanup)

vi.mock('../lib/api', () => ({
  api: {
    listInsurancePlans: vi.fn(() => Promise.resolve([])),
    listSpecialties: vi.fn(() => Promise.resolve([])),
    listSubspecialties: vi.fn(() => Promise.resolve([])),
    listLocations: vi.fn(() => Promise.resolve([])),
  },
  ApiError: class ApiError extends Error {},
}))
vi.mock('../ui/Toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))

const scope: BulkScope = {
  level: 'practice', name: 'Sample Practice', searched: 'Cardiology',
  matched: [
    { id: 1, name: 'Sample Practice', town: 'North Sample', specialty: 'Cardiology', specialties: ['Cardiology'], is_closed: false, known: {} },
    { id: 2, name: 'Sample Practice', town: 'South Sample', specialty: 'Cardiology', specialties: ['Cardiology'], is_closed: false, known: {} },
  ],
  all: null, total: null, loadAll: null,
}

function withRole(role: CurrentUser['role'] | null, count: number | null = 2) {
  const build = vi.fn(() => scope)
  const state = { profile: role ? ({ role } as CurrentUser) : null } as AuthState
  render(
    <AuthContext.Provider value={state}>
      <SuggestNodeChange count={count} build={build} />
    </AuthContext.Provider>,
  )
  return build
}

describe('SuggestNodeChange', () => {
  it('names the offices in plain words and builds the set only on the click', async () => {
    const build = withRole('staff')
    const button = screen.getByRole('button', { name: 'Suggest a change for these 2 offices' })
    expect(build).not.toHaveBeenCalled()
    fireEvent.click(button)
    expect(build).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('dialog', { name: 'Suggest a change' })).toBeInTheDocument()
  })

  it('says "this office" for one and "every office here" when the count waits for a read', () => {
    withRole('steward', 1)
    expect(screen.getByRole('button', { name: 'Suggest a change for this office' })).toBeInTheDocument()
    cleanup()
    withRole('owner', null)
    expect(screen.getByRole('button', { name: 'Suggest a change for every office here' })).toBeInTheDocument()
  })

  it('is not offered to Lite, nor outside the signed-in app', () => {
    withRole('lite')
    expect(screen.queryByRole('button')).toBeNull()
    cleanup()
    render(<SuggestNodeChange count={2} build={() => scope} />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('inside a list, every card follows the one answer the list read', () => {
    // A Basic user: the gate lets every card offer it...
    render(
      <AuthContext.Provider value={{ profile: { role: 'staff' } as CurrentUser } as AuthState}>
        <SuggestGate>
          <SuggestNodeChange count={2} build={() => scope} />
          <SuggestNodeChange count={1} build={() => scope} />
        </SuggestGate>
      </AuthContext.Provider>,
    )
    expect(screen.getAllByRole('button', { name: /Suggest a change for/ })).toHaveLength(2)
    cleanup()
    // ...and a Lite user's gate hides it on every card.
    render(
      <AuthContext.Provider value={{ profile: { role: 'lite' } as CurrentUser } as AuthState}>
        <SuggestGate>
          <SuggestNodeChange count={2} build={() => scope} />
          <SuggestNodeChange count={1} build={() => scope} />
        </SuggestGate>
      </AuthContext.Provider>,
    )
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('every record-level entry is the secondary pill: group, practice and place alike', () => {
    // No lone link-style action under a divider on the group record's
    // practice cards: all three look the same.
    const practice = { id: 5, name: 'Sample Practice', office_count: 2 } as GroupPractice
    const group = { id: 1, name: 'Sample Group', places: [], places_total: 0 } as unknown as GroupRecordData
    const place = { id: 9, name: 'Sample Building', town: 'North Sample', offices: [{ id: 1 }, { id: 2 }] } as unknown as PlaceRecordData
    render(
      <AuthContext.Provider value={{ profile: { role: 'staff' } as CurrentUser } as AuthState}>
        <GroupRecordSuggest data={group} />
        <PracticeRecordSuggest practice={practice} />
        <PlaceRecordSuggest data={place} />
      </AuthContext.Provider>,
    )
    const buttons = screen.getAllByRole('button', { name: /Suggest a change for/ })
    expect(buttons).toHaveLength(3)
    for (const b of buttons) expect(b).toHaveClass('btn', 'btn-secondary')
  })

  // Containment: "Suggest a change for these 128 offices" in a
  // narrow card wraps its label inside the pill (the .btn rule) instead of
  // running past the card; nothing on the button holds it to one line.
  it('the button look never holds its label to one line, so it stays inside its box', () => {
    const practice = { id: 5, name: 'Sample Practice', office_count: 128 } as GroupPractice
    render(
      <AuthContext.Provider value={{ profile: { role: 'staff' } as CurrentUser } as AuthState}>
        <PracticeRecordSuggest practice={practice} />
      </AuthContext.Provider>,
    )
    const b = screen.getByRole('button', { name: 'Suggest a change for these 128 offices' })
    expect(b).toHaveClass('btn')
    for (const oneLine of ['whitespace-nowrap', 'truncate', 'shrink-0', 'flex-none']) expect(b).not.toHaveClass(oneLine)
    const label = b.querySelector('span.numeric') as HTMLElement
    expect(label).toHaveTextContent('Suggest a change for these 128 offices')
    expect(label.className).not.toMatch(/nowrap|truncate/)
    // wrapped, its lines start beside the pencil, not centered away from it
    expect(label.className.split(/\s+/)).toContain('text-start')
  })

  it('short: the band shows "Suggest a change" alone; the accessible name still counts the offices', () => {
    // Beside "Group details" on a result's group band: the
    // count moves to screen-reader-only text, the name is unchanged, and the
    // band look takes the band link's own class (fs-13 / 650, one line).
    render(
      <AuthContext.Provider value={{ profile: { role: 'staff' } as CurrentUser } as AuthState}>
        <SuggestNodeChange short look="band" count={2} build={() => scope} />
        <SuggestNodeChange short look="band" count={1} build={() => scope} />
      </AuthContext.Provider>,
    )
    const many = screen.getByRole('button', { name: 'Suggest a change for these 2 offices' })
    const one = screen.getByRole('button', { name: 'Suggest a change for this office' })
    for (const b of [many, one]) {
      const hidden = b.querySelector('.sr-only')
      expect(hidden).not.toBeNull()
      // What a sighted person reads: the words outside the sr-only span.
      const visible = (b.textContent ?? '').replace(hidden?.textContent ?? '', '')
      expect(visible.trim()).toBe('Suggest a change')
      expect(b).toHaveClass('cr-g-link')
      expect(b).not.toHaveClass('btn')
    }
    expect(many.querySelector('.sr-only')).toHaveTextContent(/^for these 2 offices$/)
  })

  it('iconOnly: the band shows the pencil alone, with the same name, a title in the same words, and a 24px target', () => {
    // The band stays one line -- "Suggest a change" becomes
    // an icon button beside "Group details". Nothing visible but the glyph;
    // the accessible name is unchanged, and a mouse user gets the same words
    // as a tooltip. min-h-6 / min-w-6 = 1.5rem, the WCAG 2.5.8 floor.
    render(
      <AuthContext.Provider value={{ profile: { role: 'staff' } as CurrentUser } as AuthState}>
        <SuggestNodeChange iconOnly look="band" className="focus-inset" count={2} build={() => scope} />
        <SuggestNodeChange iconOnly look="band" count={1} build={() => scope} />
      </AuthContext.Provider>,
    )
    const many = screen.getByRole('button', { name: 'Suggest a change for these 2 offices' })
    const one = screen.getByRole('button', { name: 'Suggest a change for this office' })
    expect(many).toHaveAttribute('title', 'Suggest a change for these 2 offices')
    expect(one).toHaveAttribute('title', 'Suggest a change for this office')
    for (const b of [many, one]) {
      // Every word is screen-reader-only; the glyph is hidden from the name.
      const hidden = b.querySelector('.sr-only')
      expect(hidden).not.toBeNull()
      expect((b.textContent ?? '').replace(hidden?.textContent ?? '', '').trim()).toBe('')
      expect(b.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
      // The band link's own class (its glyph rule, colour and weight), centred
      // in a hit area of at least 24 x 24.
      expect(b).toHaveClass('cr-g-link', 'min-h-6', 'min-w-6', 'justify-center')
      expect(b).not.toHaveClass('btn')
    }
    expect(many).toHaveClass('focus-inset')
    // Its glyph keeps the band link's 13 size.
    expect(many.querySelector('svg')).toHaveClass('size-[0.8125rem]!')
  })

  it('without short, the visible text still names the offices (every other place it is used)', () => {
    withRole('staff')
    const button = screen.getByRole('button', { name: 'Suggest a change for these 2 offices' })
    expect(button.querySelector('.sr-only')).toBeNull()
    expect(button).toHaveTextContent('Suggest a change for these 2 offices')
  })
})
