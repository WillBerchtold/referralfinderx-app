import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import BootScreen from './BootScreen'
import { PRIVACY_LINE } from '../auth/AuthShell'
import { SYSTEM_NAME, shownName } from '../lib/systemActor'
import { TICKET_CATEGORY_HINT } from '../lib/tickets'

// A deployment that sets VITE_APP_NAME: every screen reads the name from APP_NAME.
vi.mock('../lib/appName', () => ({ APP_NAME: 'Example Referrals', DEFAULT_APP_NAME: 'ReferralFinderX' }))

describe('a deployment with its own product name', () => {
  it('shows it on the loading screen', () => {
    render(<BootScreen />)
    expect(screen.getByText('Loading Example Referrals')).toBeTruthy()
  })

  it('shows it in the module-level wording', () => {
    expect(PRIVACY_LINE).toBe('No patient information is stored in Example Referrals.')
    expect(SYSTEM_NAME).toBe('Example Referrals (automatic)')
    // The API always sends the product's own name.
    expect(shownName('ReferralFinderX (automatic)')).toBe(SYSTEM_NAME)
    expect(TICKET_CATEGORY_HINT.question).toBe('How something in Example Referrals works, or whether it can.')
  })
})
