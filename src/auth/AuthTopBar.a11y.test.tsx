import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AuthTopBar } from './AuthShell'

afterEach(cleanup)

/* The card landing draws the top bar outside its <main>, so as a <div> the
   name would sit in no landmark (axe region). As a
   <header> it is the page's banner. */
describe('AuthTopBar', () => {
  it('is the page banner when it stands outside main', () => {
    render(<AuthTopBar always />)
    expect(screen.getByRole('banner')).toHaveTextContent('ReferralFinderX')
  })
})
