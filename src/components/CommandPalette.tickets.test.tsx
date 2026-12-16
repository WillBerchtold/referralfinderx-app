import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CommandPalette from './CommandPalette'
import { NAV } from './navEntries'
import type { Office } from '../lib/types'

/**
 * The command palette's ticket rows: "Tickets", "Ask or report", "#42", and for Masters "Master triage" and
 * "Teams". A ticket number opens that ticket through router state, never
 * through the address; a number is not sent to the provider search.
 */

afterEach(() => cleanup())

function Where() {
  const loc = useLocation()
  return <p data-testid="where">{`${loc.pathname}${loc.search}`}</p>
}

function renderPalette(tickets: { master: boolean; ask?: () => void; openNumber: (n: number) => void }) {
  const searchProviders = vi.fn((_q: string): Promise<Office[]> => Promise.resolve([]))
  const onClose = vi.fn()
  render(
    <MemoryRouter initialEntries={['/']}>
      <CommandPalette open onClose={onClose} destinations={NAV} searchProviders={searchProviders} tickets={tickets} />
      <Routes><Route path="*" element={<Where />} /></Routes>
    </MemoryRouter>,
  )
  return { searchProviders, onClose }
}

const actions = () => within(screen.getByRole('listbox', { name: 'Results' })).getAllByRole('option').map((o) => o.textContent ?? '')

describe('CommandPalette: tickets', () => {
  it('offers Go to Tickets and Ask or report to everyone', () => {
    const ask = vi.fn()
    renderPalette({ master: false, ask, openNumber: vi.fn() })
    expect(actions()).toContain('Go to Tickets')
    expect(actions()).toContain('Ask or report')
    expect(actions().some((a) => a.includes('Master triage'))).toBe(false)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'report' } })
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    expect(ask).toHaveBeenCalled()
  })

  it('offers Master triage and Teams to a Master', () => {
    renderPalette({ master: true, ask: vi.fn(), openNumber: vi.fn() })
    expect(actions()).toContain('Master triage')
    expect(actions()).toContain('Teams')
    fireEvent.click(screen.getByRole('option', { name: 'Master triage' }))
    expect(screen.getByTestId('where')).toHaveTextContent('/tickets?view=triage')
  })

  it('"#42" opens ticket 42 first, and is never sent to the provider search', async () => {
    const openNumber = vi.fn()
    const { searchProviders } = renderPalette({ master: false, ask: vi.fn(), openNumber })
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '#42' } })
    await new Promise((r) => setTimeout(r, 250))
    expect(actions()[0]).toBe('Open ticket #42')
    expect(searchProviders).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    expect(openNumber).toHaveBeenCalledWith(42)
  })

  it('offers no Ask or report when the shell gives it none, but still opens a number', async () => {
    const openNumber = vi.fn()
    renderPalette({ master: true, openNumber })
    expect(actions()).toContain('Go to Tickets')
    expect(actions()).toContain('Master triage')
    expect(actions()).not.toContain('Ask or report')
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'report' } })
    expect(screen.queryByRole('option', { name: 'Ask or report' })).toBeNull()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '#7' } })
    await new Promise((r) => setTimeout(r, 250))
    expect(actions()[0]).toBe('Open ticket #7')
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    expect(openNumber).toHaveBeenCalledWith(7)
  })
})
