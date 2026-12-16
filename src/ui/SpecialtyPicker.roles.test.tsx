import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import SpecialtyPicker from './SpecialtyPicker'
import { AskOrReportContext } from '../lib/tickets'

// The picker's ask for a name off the list follows the viewer's level
// (Advanced and Master send a request; Lite and Basic are sent to Ask or report), a subspecialty request says it is
// one, and nothing says "No matches" before the look-up has answered.

afterEach(cleanup)

if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = () => {}
}

const { role, suggest, requestAddition } = vi.hoisted(() => ({
  role: { current: 'staff' as string },
  suggest: vi.fn(),
  requestAddition: vi.fn(),
}))

vi.mock('../lib/api', () => ({ api: { suggestVocabulary: suggest, requestAddition } }))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ profile: { role: role.current } }) }))

const OPTIONS = [{ value: 'Neurology', count: 2 }, { value: 'Cardiology', count: 3 }]

function Harness({ mode = 'specialties' as 'specialties' | 'tags', open = vi.fn() }) {
  const [value, setValue] = useState<string[]>([])
  return (
    <AskOrReportContext.Provider value={{ open }}>
      <SpecialtyPicker mode={mode} value={value} onChange={setValue} options={OPTIONS} ariaLabel="Specialties" />
    </AskOrReportContext.Provider>
  )
}

const typeInto = (input: HTMLElement, text: string) => {
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: text } })
}

beforeEach(() => {
  suggest.mockReset()
  suggest.mockResolvedValue([])
  requestAddition.mockReset()
  requestAddition.mockResolvedValue({})
})

describe.each(['lite', 'staff'])('below Advanced (%s)', (r) => {
  it.each(['specialties', 'tags'] as const)('a name off the list (%s) is pointed to Ask or report, never sent', async (mode) => {
    role.current = r
    const open = vi.fn()
    render(<Harness mode={mode} open={open} />)
    typeInto(screen.getByRole('combobox'), 'Lymphedema clinic')
    expect(await screen.findByText(/No matches for/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ask us to add it/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tell us in Ask or report' }))
    expect(open).toHaveBeenCalledWith({ category: 'data_problem' })
    expect(requestAddition).not.toHaveBeenCalled()
  })
})

describe.each(['steward', 'owner'])('Advanced and Master (%s)', (r) => {
  it('a specialty off the list is sent as typed', async () => {
    role.current = r
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'Lymphedema clinic')
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    // The list's button opens the request line with its note; the line's button sends.
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    // The request also carries the technical details note.
    await waitFor(() => expect(requestAddition).toHaveBeenCalledWith({ kind: 'specialty', text: 'Lymphedema clinic', tech_details: expect.any(Object) }))
  })

  it('a subspecialty off the list is sent as kind specialty, its text marked Subspecialty', async () => {
    role.current = r
    render(<Harness mode="tags" />)
    typeInto(screen.getByRole('combobox'), 'Lymphedema clinic')
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    // The list's button opens the request line with its note; the line's button sends.
    fireEvent.click(await screen.findByRole('button', { name: 'Ask us to add it' }))
    await waitFor(() =>
      // The request also carries the technical details note.
      expect(requestAddition).toHaveBeenCalledWith({ kind: 'specialty', text: 'Tag: Lymphedema clinic', tech_details: expect.any(Object) }))
  })
})

describe('the look-up has not answered yet', () => {
  it('never says No matches, and offers no ask, until suggest answers', async () => {
    role.current = 'steward'
    let answer!: (rows: unknown[]) => void
    suggest.mockImplementation(() => new Promise((res) => { answer = res }))
    render(<Harness />)
    typeInto(screen.getByRole('combobox'), 'Lymphedema clinic')
    await waitFor(() => expect(suggest).toHaveBeenCalled())
    expect(screen.queryByText(/No matches for/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ask us to add it' })).toBeNull()
    answer([])
    expect(await screen.findByText(/No matches for/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ask us to add it' })).toBeInTheDocument()
  })
})
