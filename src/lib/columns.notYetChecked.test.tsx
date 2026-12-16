import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import type { Office, OfficeGroup } from './types'

/**
 * An insurer line picked from the standard list
 * that has no answer for an office reads "Not yet checked" in the results
 * column and on a grouped row; every other missing or unknown answer keeps
 * "Not sure". No new status: the stored answers are untouched. Synthetic
 * names only.
 */

const { listInsurancePlans } = vi.hoisted(() => ({ listInsurancePlans: vi.fn() }))
vi.mock('./api', () => ({ api: { listInsurancePlans } }))

import { columnDef } from './columns'
import { rememberPlans, resetFromListPlansForTests } from './fromListPlans'

const FROM_LIST = 'Sample Health — Medicaid'
const TYPED = 'Old Typed Plan'

const office = (insurance: Office['insurance']) => ({ id: 1, insurance } as unknown as Office)
const cell = (plan: string, o: Office) => {
  const def = columnDef(`insurance:${plan}`)
  return render(<div data-testid="cell">{def.render(o)}</div>)
}

beforeEach(() => {
  resetFromListPlansForTests()
  listInsurancePlans.mockReset()
  listInsurancePlans.mockResolvedValue([
    { id: 1, name: FROM_LIST, sort_order: 1, from_list: true, hidden: false },
    { id: 2, name: TYPED, sort_order: 2, from_list: false, hidden: false },
  ])
})
afterEach(() => cleanup())

describe('results column', () => {
  it('a from-list line with no answer reads "Not yet checked" once the plans arrive', async () => {
    cell(FROM_LIST, office({}))
    expect(await screen.findByText('Not yet checked')).toBeInTheDocument()
    expect(screen.queryByText('Not sure')).toBeNull()
  })

  it('a typed plan with no answer keeps "Not sure"', async () => {
    cell(TYPED, office({}))
    await act(async () => { await Promise.resolve() })
    expect(screen.getByText('Not sure')).toBeInTheDocument()
    expect(screen.queryByText('Not yet checked')).toBeNull()
  })

  it('a from-list line answered unknown is "Not sure"; answered is its word', async () => {
    rememberPlans([{ name: FROM_LIST, from_list: true, hidden: false }])
    cell(FROM_LIST, office({ [FROM_LIST]: 'unknown' }))
    expect(screen.getByText('Not sure')).toBeInTheDocument()
    cleanup()
    cell(FROM_LIST, office({ [FROM_LIST]: 'accepted' }))
    expect(screen.getByText('Accepts')).toBeInTheDocument()
  })

  it('a hidden line is not counted as from the list', async () => {
    rememberPlans([{ name: FROM_LIST, from_list: true, hidden: true }])
    listInsurancePlans.mockResolvedValue([])
    cell(FROM_LIST, office({}))
    await act(async () => { await Promise.resolve() })
    expect(screen.getByText('Not sure')).toBeInTheDocument()
  })

  it('survives a plans read that fails (reads "Not sure")', async () => {
    listInsurancePlans.mockRejectedValue(new Error('offline'))
    cell(FROM_LIST, office({}))
    await act(async () => { await Promise.resolve() })
    expect(screen.getByText('Not sure')).toBeInTheDocument()
  })
})

describe('grouped row', () => {
  const group = (sites: Office['insurance'][], value: string) => ({
    insurance: { [FROM_LIST]: value },
    sites: sites.map((s, i) => ({ id: i + 1, insurance: s })),
  } as unknown as OfficeGroup)
  const groupCell = (g: OfficeGroup) => render(<div>{columnDef(`insurance:${FROM_LIST}`).renderGroup!(g)}</div>)

  it('no site has an answer for a from-list line: "Not yet checked"', () => {
    rememberPlans([{ name: FROM_LIST, from_list: true, hidden: false }])
    groupCell(group([{}, {}], 'unknown'))
    expect(screen.getByText('Not yet checked')).toBeInTheDocument()
  })

  it('one site answered unknown: the roll-up keeps its own word', () => {
    rememberPlans([{ name: FROM_LIST, from_list: true, hidden: false }])
    groupCell(group([{ [FROM_LIST]: 'unknown' }, {}], 'unknown'))
    expect(screen.queryByText('Not yet checked')).toBeNull()
  })
})
