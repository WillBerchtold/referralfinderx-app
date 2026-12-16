import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import PersonSheet from './PersonSheet'
import type { PersonRef } from '../../lib/directory'

// The NPI copy reads like the phone's: a toast, never an icon swap.
const toast = vi.hoisted(() => vi.fn())
vi.mock('../../ui/Toast', () => ({ useToast: () => ({ toast }) }))

afterEach(() => {
  cleanup()
  toast.mockClear()
})

const marsh: PersonRef = {
  id: 6,
  display: 'Elena Marshvale, MD',
  credentials: 'MD',
  specialty: 'Hematology',
  specialties: [
    { name: 'Hematology', main: true },
    { name: 'Oncology', main: false },
  ],
  npi: '9000000004',
  carries_match: false,
}
const held: PersonRef = {
  id: 9, display: 'Harbor Holt, MD', credentials: 'MD', specialty: 'Cardiology', carries_match: false,
}

const show = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>)

describe('PersonSheet line', () => {
  it('two names read "Hematology · Oncology" with the title; the NPI ends the line with a copy button', () => {
    show(<ul><PersonSheet person={marsh} placeId={0} look="line" /></ul>)
    const line = document.querySelector('li[data-person="6"]')!
    const spec = line.querySelector('.cr-p-sp.spl')!
    expect(spec).toHaveAttribute('title', 'Hematology (main), Oncology')
    expect(spec.querySelector('.full')).toHaveTextContent('Hematology · Oncology')
    expect(line.querySelector('.cr-p-npi')).toHaveTextContent('NPI 9000000004')
    expect(screen.getByRole('button', { name: 'Copy NPI 9000000004' })).toBeInTheDocument()
  })

  it('the copy button copies the NPI and never opens the sheet', () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.assign(navigator, { clipboard: { writeText } })
    try {
      show(<ul><PersonSheet person={marsh} placeId={0} look="line" /></ul>)
      const line = document.querySelector('li[data-person="6"]')!
      fireEvent.click(screen.getByRole('button', { name: 'Copy NPI 9000000004' }))
      expect(writeText).toHaveBeenCalledWith('9000000004')
      expect(line.querySelector('[aria-expanded]')).toHaveAttribute('aria-expanded', 'false')
    } finally {
      delete (navigator as unknown as Record<string, unknown>).clipboard
    }
  })

  it('a copied NPI reads "NPI copied"; a refused one reads like the phone\u2019s failure', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.assign(navigator, { clipboard: { writeText } })
    try {
      show(<ul><PersonSheet person={marsh} placeId={0} look="line" /></ul>)
      const copy = screen.getByRole('button', { name: 'Copy NPI 9000000004' })
      expect(copy).toHaveAttribute('title', 'Copy NPI')
      fireEvent.click(copy)
      await Promise.resolve()
      expect(toast).toHaveBeenCalledWith({ intent: 'positive', title: 'NPI copied' })
      writeText.mockRejectedValueOnce(new Error('denied'))
      fireEvent.click(copy)
      await Promise.resolve()
      expect(toast).toHaveBeenCalledWith({
        intent: 'negative',
        title: 'Couldn\u2019t copy',
        body: 'Copying needs a secure connection.',
      })
    } finally {
      delete (navigator as unknown as Record<string, unknown>).clipboard
    }
  })

  it('no NPI: nothing extra, and the short span carries no count', () => {
    show(
      <ul>
        <PersonSheet
          person={{ ...marsh, npi: '', specialties: [{ name: 'Oncology', main: true }] }}
          placeId={0}
          look="line"
        />
      </ul>,
    )
    const line = document.querySelector('li[data-person="6"]')!
    expect(line.querySelector('.cr-p-npi')).toBeNull()
    expect(screen.queryByRole('button', { name: /Copy NPI/ })).toBeNull()
    expect(line.querySelector('.spl .full')).toHaveTextContent('Oncology')
    expect(line.querySelector('.spl .plus1')).toBeNull()
  })

  it('held (no keys): today\u2019s specialty text, no NPI, no extra classes', () => {
    show(<ul><PersonSheet person={held} placeId={0} look="line" /></ul>)
    const line = document.querySelector('li[data-person="9"]')!
    expect(line.querySelector('.cr-p-sp')).toHaveTextContent('Cardiology')
    expect(line.querySelector('.spl')).toBeNull()
    expect(line.querySelector('.cr-p-npi')).toBeNull()
    expect(line.getAttribute('class')).toBeNull()
  })
})

describe('PersonSheet card', () => {
  it('two names read "Hematology · Oncology"', () => {
    show(<PersonSheet person={marsh} placeId={0} look="card" />)
    const card = document.querySelector('[data-person="6"]')!
    expect(card.querySelector('.spl .full')).toHaveTextContent('Hematology · Oncology')
  })

  it('held (no keys): today\u2019s specialty paragraph', () => {
    show(<PersonSheet person={held} placeId={0} look="card" />)
    const card = document.querySelector('[data-person="9"]')!
    expect(card.querySelector('.spl')).toBeNull()
    expect(card.textContent).toContain('Cardiology')
  })
})
