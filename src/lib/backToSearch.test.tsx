import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { FROM_SEARCH, leavingFrame, useBackToSearch } from './backToSearch'

function Office() {
  return <Link to="/" onClick={useBackToSearch()}>Back to search</Link>
}
function SearchPage() {
  return <><p>search{useLocation().search}</p><Link to="/offices/5" state={FROM_SEARCH}>Open office</Link></>
}
const app = (...entries: string[]) => render(<MemoryRouter initialEntries={entries}>
  <Routes><Route path="/" element={<SearchPage />} /><Route path="/offices/5" element={<Office />} /></Routes>
</MemoryRouter>)

beforeEach(() => sessionStorage.clear())
afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/') })

describe('Back to search', () => {
  it('returns to the search as it was left', () => {
    app('/?specialty=Cardiology')
    fireEvent.click(screen.getByText('Open office'))
    fireEvent.click(screen.getByText('Back to search'))
    expect(screen.getByText('search?specialty=Cardiology')).toBeTruthy()
  })

  it('goes to the search when the office was opened another way', () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    app('/offices/5')
    fireEvent.click(screen.getByText('Back to search'))
    expect(screen.getByText('search')).toBeTruthy()
    expect(back).not.toHaveBeenCalled()
  })

  it('returns to the page that held the map, only for the office opened from it', () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    window.history.pushState(null, '', '/map/offices/5')
    leavingFrame('/map/offices/5')
    app('/offices/5')
    fireEvent.click(screen.getByText('Back to search'))
    expect(back).toHaveBeenCalledTimes(1)

    window.history.pushState(null, '', '/map/offices/6')
    fireEvent.click(screen.getByText('Back to search'))
    expect(back).toHaveBeenCalledTimes(1)
  })
})
