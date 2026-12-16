import { StrictMode, useEffect, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import BootScreen from './BootScreen'
import FirstBootClaim from './FirstBootClaim'
import { resetFirstBootForTests } from './bootClock'

/**
 * Only a BootScreen in the page's first React render counts its wait
 * from the start of the page. A BootScreen that comes after another screen -- a prompt and
 * a choice, a route change -- counts from its own mount, so it never opens with the "slow
 * server" lines already shown.
 */

const NOW = Date.UTC(2026, 9, 12, 0, 0, 0)
const WAKING = /The first visit of the day takes longer/
const STUCK = /reload the page/

function pageBeganAgo(ms: number) {
  Object.defineProperty(performance, 'timeOrigin', { value: NOW - ms, configurable: true })
}

const handle: { choose: () => void } = { choose: () => {} }
/** A first screen that is not a BootScreen, then a choice that sets loading, which shows
 *  a BootScreen. The app root is `FirstBootClaim`. */
function Root({ strict = false }: { strict?: boolean }) {
  const [stayed, setStayed] = useState(false)
  useEffect(() => { handle.choose = () => setStayed(true) }, [])
  const tree = (
    <>
      <FirstBootClaim />
      {stayed ? <BootScreen label="Signing you in" /> : <p>Choose how to continue</p>}
    </>
  )
  return strict ? <StrictMode>{tree}</StrictMode> : tree
}

describe('a loading screen after another screen', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    resetFirstBootForTests()
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    Reflect.deleteProperty(performance, 'timeOrigin')
  })

  for (const strict of [false, true]) {
    it(`Stay after reading the prompt for 50 s starts blank (strict ${strict})`, () => {
      pageBeganAgo(1_500) // the page was quick: React was up at 1.5 s
      const { container } = render(<Root strict={strict} />)
      act(() => { vi.advanceTimersByTime(50_000) }) // the person reads the prompt
      act(() => { handle.choose() })
      expect(screen.queryByText(WAKING)).toBeNull()
      expect(screen.queryByText(STUCK)).toBeNull()
      expect(container.querySelector('.boot__help')?.textContent).toBe('')
      act(() => { vi.advanceTimersByTime(5_000) })
      expect(screen.getByText(WAKING)).toBeInTheDocument()
      act(() => { vi.advanceTimersByTime(41_000) }) // 46 s since the mount
      expect(screen.getByText(STUCK)).toBeInTheDocument()
    })
  }

  it('a BootScreen in the page\'s first render still counts from the start of the page (slow first load)', () => {
    pageBeganAgo(30_000) // the bundle took 30 s to arrive
    const { container } = render(<><FirstBootClaim /><BootScreen /></>)
    expect(container.querySelector('.boot__help')?.textContent).toContain('Still not loading?')
    expect(screen.getByText(WAKING)).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(16_000) }) // 46 s since the page began
    expect(screen.getByText(STUCK)).toBeInTheDocument()
  })

  it('the first-render BootScreen keeps the page clock through the handover to a second one', () => {
    pageBeganAgo(30_000)
    function Handover() {
      const [next, setNext] = useState(false)
      useEffect(() => { handle.choose = () => setNext(true) }, [])
      return <><FirstBootClaim />{next ? <BootScreen key="b" label="Signing you in" /> : <BootScreen key="a" />}</>
    }
    const { container } = render(<Handover />)
    expect(container.querySelector('.boot__help')?.textContent).toContain('Still not loading?')
    act(() => { handle.choose() }) // a later BootScreen: own mount, blank again
    expect(container.querySelector('.boot__help')?.textContent).toBe('')
  })
})
