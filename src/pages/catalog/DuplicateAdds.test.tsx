import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

/**
 * A duplicate add answers 200 with the existing row and
 * a new one 201. The catalog tabs say "Already in your list" (neutral, not an
 * error) on 200, keep the existing "added" toast on 201, and the list shows
 * the one entry either way. Every value here is synthetic.
 */

const toast = vi.fn()
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast }) }))

const mocks = vi.hoisted(() => ({
  listInsurancePlans: vi.fn(),
  listCustomColumns: vi.fn(),
  addCustomColumn: vi.fn(),
}))
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>()
  return { api: mocks, ApiError: actual.ApiError }
})

import CustomColumnsTab from './CustomColumnsTab'

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset()
  toast.mockReset()
})
afterEach(() => cleanup())

const ALREADY = expect.objectContaining({ title: 'Already in your list', intent: 'neutral' })

describe('CustomColumnsTab', () => {
  const col = { id: 3, name: 'Field A' }

  it('201: the existing "Field added" toast', async () => {
    mocks.listCustomColumns.mockResolvedValue([col])
    mocks.addCustomColumn.mockResolvedValue({ item: col, created: true })
    render(<MemoryRouter><CustomColumnsTab /></MemoryRouter>)
    await screen.findByText('Field A')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Field A' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ intent: 'positive', title: 'Field added' }))
  })

  it('200: "Already in your list", neutral, one row', async () => {
    mocks.listCustomColumns.mockResolvedValue([col])
    mocks.addCustomColumn.mockResolvedValue({ item: col, created: false })
    render(<MemoryRouter><CustomColumnsTab /></MemoryRouter>)
    await screen.findByText('Field A')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Field A' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith(ALREADY))
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Field added' }))
    await waitFor(() => expect(mocks.listCustomColumns).toHaveBeenCalledTimes(2))
    expect(await screen.findAllByText('Field A')).toHaveLength(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
