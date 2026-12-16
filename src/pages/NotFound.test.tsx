import { MemoryRouter } from 'react-router-dom'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import NotFound from './NotFound'

/**
 * The catch-all's real 404, replacing App.tsx's old silent
 * `<Navigate to="/">`. App.route.test.tsx proves it is what the catch-all
 * route renders; this proves what it says.
 */
describe('NotFound', () => {
  it('says the page cannot be found and offers one way back to Search', () => {
    render(
      <MemoryRouter>
        <NotFound />
      </MemoryRouter>,
    )

    expect(screen.getByText("We can't find that page.")).toBeInTheDocument()
    expect(screen.getByText('The link may be old or mistyped. Nothing was changed.')).toBeInTheDocument()
    const back = screen.getByRole('link', { name: 'Back to search' })
    expect(back).toHaveAttribute('href', '/')
  })
})
