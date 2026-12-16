import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { OFFICE_FACTS_LIMIT, officeFactsQuery, useOfficeFacts } from './useOfficeFacts'

const listOffices = vi.fn()
vi.mock('./api', () => ({ api: { listOffices: (...args: unknown[]) => listOffices(...args) } }))

beforeEach(() => {
  listOffices.mockReset()
  listOffices.mockResolvedValue({ rows: [{ id: 7, ages_text: 'Adults 18 and over' }], total: 1 })
})

describe('officeFactsQuery', () => {
  it('keeps the filters, drops the tree paging and the table sort, and asks for the route maximum', () => {
    expect(officeFactsQuery({ specialty: 'Cardiology', spanish: true, limit: 50, offset: 100, sort: 'provider_name', direction: 'desc' }))
      .toEqual({ specialty: 'Cardiology', spanish: true, limit: OFFICE_FACTS_LIMIT })
    expect(OFFICE_FACTS_LIMIT).toBe(1000)
  })
})

describe('useOfficeFacts', () => {
  it('reads once and returns the offices by id', async () => {
    const { result } = renderHook(() => useOfficeFacts({ specialty: 'Cardiology' }))
    expect(result.current).toBeNull()
    await waitFor(() => expect(result.current?.get(7)?.ages_text).toBe('Adults 18 and over'))
    expect(listOffices).toHaveBeenCalledTimes(1)
  })

  it('reads nothing when disabled or without filters', async () => {
    renderHook(() => useOfficeFacts(undefined))
    renderHook(() => useOfficeFacts({ specialty: 'Cardiology' }, false))
    await new Promise((r) => setTimeout(r, 10))
    expect(listOffices).not.toHaveBeenCalled()
  })

  it('reads again only when the filters themselves change, not the page', async () => {
    const { rerender, result } = renderHook(({ f }) => useOfficeFacts(f), {
      initialProps: { f: { specialty: 'Cardiology', offset: 0, limit: 50 } as Parameters<typeof useOfficeFacts>[0] },
    })
    await waitFor(() => expect(result.current).not.toBeNull())
    rerender({ f: { specialty: 'Cardiology', offset: 50, limit: 50 } })
    rerender({ f: { specialty: 'Cardiology', spanish: true, offset: 0, limit: 50 } })
    await waitFor(() => expect(listOffices).toHaveBeenCalledTimes(2))
  })
})
