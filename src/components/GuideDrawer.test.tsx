import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { HowDoILinks, type HowDoIAid } from './HowDoI'
import { GuideDrawerContext, type OpenGuide } from './guideDrawerContext'

/**
 * Inside the shell a plain click on "How do I…?" opens the aid
 * in the guide panel and does not navigate; a modifier click keeps the
 * browser's meaning (the link keeps its real address); with no host (the
 * gallery, a page test) the link navigates as it always did. The call sites
 * are proved against the real shell in GuideDrawer.callsites.test.tsx.
 */

afterEach(() => cleanup())

const ONE: HowDoIAid[] = [{ id: 'searching', title: 'Searching the directory', to: '/docs/searching' }]
const TWO: HowDoIAid[] = [...ONE, { id: 'exporting', title: 'Exporting results', to: '/docs/exporting' }]

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}

function renderLinks(aids: HowDoIAid[], openGuide: OpenGuide | null) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <GuideDrawerContext.Provider value={openGuide}>
        <Routes>
          <Route path="*" element={<><HowDoILinks aids={aids} /><Where /></>} />
        </Routes>
      </GuideDrawerContext.Provider>
    </MemoryRouter>,
  )
}

describe('HowDoILinks with the guide panel', () => {
  it('a plain click opens the aid in place, handing over the link for focus, and keeps the route', () => {
    const open = vi.fn()
    renderLinks(ONE, open)
    const link = screen.getByRole('link', { name: /How do I/ })
    expect(link).toHaveAttribute('href', '/docs/searching')
    fireEvent.click(link)
    expect(open).toHaveBeenCalledWith('searching', link)
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/)
  })

  it('an aid picked from the list opens in place and focus will return to "How do I…?"', () => {
    const open = vi.fn()
    renderLinks(TWO, open)
    const button = screen.getByRole('button', { name: /How do I/ })
    fireEvent.click(button)
    fireEvent.click(screen.getByRole('link', { name: 'Exporting results' }))
    expect(open).toHaveBeenCalledWith('exporting', button)
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/)
  })

  it('a Cmd, Ctrl or Shift click is left to the browser', () => {
    const open = vi.fn()
    renderLinks(ONE, open)
    const link = screen.getByRole('link', { name: /How do I/ })
    for (const mod of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }]) fireEvent.click(link, mod)
    expect(open).not.toHaveBeenCalled()
  })

  it('with no host the link navigates to the reader, as before', () => {
    renderLinks(ONE, null)
    fireEvent.click(screen.getByRole('link', { name: /How do I/ }))
    expect(screen.getByTestId('where')).toHaveTextContent('/docs/searching')
  })
})
