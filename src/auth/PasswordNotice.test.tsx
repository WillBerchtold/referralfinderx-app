import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, act } from '@testing-library/react'
import { ToastProvider } from '../ui/Toast'
import PasswordNotice from './PasswordNotice'
import { PASSWORD_CHANGED_NOT_TOLD, postPasswordNotice, takePasswordNotice } from './passwordChangeMessage'

afterEach(() => {
  cleanup()
  takePasswordNotice()
})

describe('the message outlives the Set-password card', () => {
  it('shows a message posted before it mounted, and one posted after', async () => {
    postPasswordNotice(PASSWORD_CHANGED_NOT_TOLD)
    render(
      <ToastProvider>
        <PasswordNotice />
      </ToastProvider>,
    )
    expect(await screen.findByText(PASSWORD_CHANGED_NOT_TOLD)).toBeTruthy()
    cleanup()
    render(
      <ToastProvider>
        <PasswordNotice />
      </ToastProvider>,
    )
    act(() => postPasswordNotice('Second.'))
    expect(await screen.findByText('Second.')).toBeTruthy()
  })
})
