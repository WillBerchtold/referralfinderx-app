import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import NameBox from './NameBox'
import { NAME_CELL, NAME_FIELDS } from './fields'

/** Every character measures 7 px, so a width decides which text fits. */
let fire: ((width: number) => void) | null = null

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    cb: ResizeObserverCallback
    constructor(cb: ResizeObserverCallback) { this.cb = cb }
    observe() {
      fire = (width) => this.cb([{ contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver)
    }
    disconnect() { fire = null }
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    { font: '', measureText: (t: string) => ({ width: t.length * 7 }) } as unknown as CanvasRenderingContext2D,
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('NameBox', () => {
  it('shows the Search by label beside the box at every width', () => {
    render(<NameBox value="" onChange={() => {}} field="provider_name" onField={() => {}} />)
    act(() => fire?.(120))
    const label = screen.getByRole('button', { name: 'Search by: Name' })
    expect(label).toHaveTextContent('Name')
    expect(label.querySelector('.sr-only')).toBeNull()
  })

  it('is the intake form\'s first cell: its label on top, "Type a name" in the box, the field\'s sentence as its name', () => {
    render(<NameBox value="" onChange={() => {}} field="provider_name" onField={() => {}} />)
    expect(screen.getByText('Office or doctor')).toBeInTheDocument()
    const box = screen.getByRole('searchbox', { name: 'Find an office, practice or doctor by name' })
    act(() => fire?.(400))
    expect(box).toHaveAttribute('placeholder', 'Type a name')
    act(() => fire?.(20))
    expect(box).toHaveAttribute('placeholder', 'Type a name')
  })

  it('follows Search by, and takes the longest shorter words that fit when the whole won\'t', () => {
    render(<NameBox value="" onChange={() => {}} field="person" onField={() => {}} />)
    expect(screen.getByText('Doctor')).toBeInTheDocument()
    const box = screen.getByRole('searchbox', { name: 'Find a doctor by name or NPI' })
    act(() => fire?.(400))
    expect(box).toHaveAttribute('placeholder', 'Type a name or NPI')
    act(() => fire?.(100))
    expect(box).toHaveAttribute('placeholder', 'Name or NPI')
    // Narrower than even the shortest: the shortest, never an empty box.
    act(() => fire?.(20))
    expect(box).toHaveAttribute('placeholder', 'Name or NPI')
  })

  it('no cell\'s label or last words repeat its field chooser label', () => {
    for (const f of NAME_FIELDS) {
      const c = NAME_CELL[f.value]
      const last = c.shorter[c.shorter.length - 1] ?? c.placeholder
      expect(last.toLowerCase()).not.toBe(f.label.toLowerCase())
      expect(c.label.toLowerCase()).not.toBe(f.label.toLowerCase())
    }
  })

  it('no last placeholder repeats its field chooser label', () => {
    for (const f of NAME_FIELDS) {
      const last = f.shorter[f.shorter.length - 1] ?? f.placeholder
      expect(last.toLowerCase()).not.toBe(f.label.toLowerCase())
    }
  })
})
