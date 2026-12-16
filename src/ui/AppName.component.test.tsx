import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import BootScreen from './BootScreen'
import { PRIVACY_LINE } from '../auth/AuthShell'
import { ENGINE_NAME } from '../lib/systemActor'
import { TICKET_CATEGORY_HINT } from '../lib/tickets'

// A deployment that sets VITE_APP_NAME: every screen reads the name from APP_NAME.
vi.mock('../lib/appName', () => ({ APP_NAME: 'Example Referrals' }))

describe('a deployment with its own product name', () => {
  it('shows it on the loading screen', () => {
    render(<BootScreen />)
    expect(screen.getByText('Loading Example Referrals')).toBeTruthy()
  })

  it('shows it in the module-level wording', () => {
    expect(PRIVACY_LINE).toBe('No patient information is stored in Example Referrals.')
    expect(ENGINE_NAME).toBe('Example Referrals data hygiene engine')
    expect(TICKET_CATEGORY_HINT.question).toBe('How something in Example Referrals works, or whether it can.')
  })
})
