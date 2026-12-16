import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import MfaEnrollForm from './MfaEnrollForm'

// The enrolment effect (src/auth/MfaEnrollForm.tsx) is guarded to run its
// body exactly once on mount, but the async work it starts can still be in
// flight when the caller re-renders with a new `onEnrolled`. This exercises
// the "already verified" branch, which resolves only after a re-render swaps
// in a second `onEnrolled`, and asserts the effect calls the *latest* one --
// the behaviour the `onEnrolledRef` fix (in place of a raw dependency-array
// entry, which would just re-fire the guarded effect for no effect) exists
// to preserve.
vi.mock('../lib/supabase', () => {
  let resolveList: (v: unknown) => void = () => {}
  const listFactorsPromise = new Promise((resolve) => {
    resolveList = resolve
  })
  return {
    supabase: {
      auth: {
        refreshSession: vi.fn().mockResolvedValue({}),
        mfa: {
          listFactors: vi.fn(() => listFactorsPromise),
          unenroll: vi.fn().mockResolvedValue({}),
          enroll: vi.fn(),
        },
      },
      __resolveList: (v: unknown) => resolveList(v),
    },
  }
})

const onEnrolledA = vi.fn()
const onEnrolledB = vi.fn()

function Harness() {
  const [first, setFirst] = useState(true)
  return (
    <div>
      <button onClick={() => setFirst(false)}>swap</button>
      <MfaEnrollForm onEnrolled={first ? onEnrolledA : onEnrolledB} />
    </div>
  )
}

describe('MfaEnrollForm enrolment effect', () => {
  it('calls the latest onEnrolled, not the one captured when the effect ran', async () => {
    const { supabase } = await import('../lib/supabase') as unknown as {
      supabase: { __resolveList: (v: unknown) => void }
    }

    render(<Harness />)

    // Re-render with a new onEnrolled *before* the in-flight listFactors call
    // resolves -- this is the case a naive dependency-array fix cannot help
    // with, since the guarded effect body never runs again.
    screen.getByText('swap').click()

    // Now let the pending listFactors call resolve with an already-verified
    // factor, which drives the effect down the onEnrolled(-only) branch.
    supabase.__resolveList({
      data: { all: [{ id: 'f1', status: 'verified' }] },
      error: null,
    })

    await waitFor(() => {
      expect(onEnrolledB).toHaveBeenCalledTimes(1)
      expect(onEnrolledA).not.toHaveBeenCalled()
    })
  })
})
