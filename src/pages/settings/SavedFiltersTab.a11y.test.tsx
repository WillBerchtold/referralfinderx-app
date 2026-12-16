import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../ui/Toast'
import SavedFiltersTab from './SavedFiltersTab'

vi.mock('../../lib/api', () => ({
  api: { listSavedFilters: () => Promise.resolve([]) },
  ApiError: class ApiError extends Error {},
}))

afterEach(cleanup)

/* WCAG 1.4.1: the "Search" link inside the sentence must not be told from
   the words around it by color alone (1.04:1 against them). Underlined, as the app's other links inside a
   sentence are (TownField's "Tell us in Ask or report"). */
describe('SavedFiltersTab, the link inside the sentence', () => {
  it('is underlined, not only coloured', () => {
    render(<MemoryRouter><ToastProvider><SavedFiltersTab /></ToastProvider></MemoryRouter>)
    const link = screen.getByRole('link', { name: 'Search' })
    expect(link.className.split(/\s+/)).toContain('underline')
  })
})
