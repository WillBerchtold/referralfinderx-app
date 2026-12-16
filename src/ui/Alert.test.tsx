import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import Alert from './Alert'

afterEach(cleanup)

describe('Alert, one line', () => {
  it('sets the title in bold and the body muted in one run of text, the action after it', () => {
    render(
      <Alert intent="negative" title="Your change didn’t send." actions={<button type="button" className="btn btn-secondary">Try again</button>}>
        Nothing was lost.
      </Alert>,
    )
    const notice = screen.getByRole('alert')
    const text = notice.querySelector('.notice-text') as HTMLElement
    expect(text.querySelector('b')).toHaveTextContent('Your change didn’t send.')
    expect(text.querySelector('span')).toHaveTextContent('Nothing was lost.')
    // The title and the body read as one sentence, and no block of its own stacks them.
    expect(text.textContent).toBe('Your change didn’t send. Nothing was lost.')
    expect(text.querySelector('p, div')).toBeNull()
    // The button is a sibling at the right of the words, not inside them.
    const acts = notice.querySelector('.notice-acts') as HTMLElement
    expect(acts.parentElement).toBe(notice)
    expect(text.compareDocumentPosition(acts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('without a title the body is the sentence', () => {
    render(<Alert intent="info">Ten saved filters is the most you can keep.</Alert>)
    const text = screen.getByRole('status').querySelector('.notice-text') as HTMLElement
    expect(text.querySelector('b')).toBeNull()
    expect(text).toHaveTextContent('Ten saved filters is the most you can keep.')
  })

  it('the line variant is the new-version notice (class `line`)', () => {
    render(<Alert line intent="info" title="A new version of ReferralFinderX is ready.">Your filters are kept.</Alert>)
    expect(screen.getByRole('status')).toHaveClass('notice', 'line')
  })

  it('is a plain notice without it', () => {
    render(<Alert intent="caution" title="Last checked 4 months ago." />)
    expect(screen.getByRole('status')).not.toHaveClass('line')
  })
})
