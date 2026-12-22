import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { RELEASE_NOTES, currentRelease, type Release, type ReleaseNotes } from '../lib/releaseNotes'
import ReleaseNotesCard from './ReleaseNotesCard'

/**
 * The release card:
 *   1. Headed by the version, with the release day.
 *   2. The major or minor release prints its sections; an empty one is absent.
 *   3. Each patch after it adds one dated line, oldest first, under "Since".
 *   4. No major or minor release in the notes: no card at all.
 * And the notes the app ships with.
 */

afterEach(cleanup)

const MINOR: Release = {
  version: '1.1.0',
  class: 'minor',
  date: '2026-11-03',
  summary: 'A month of small things.',
  sections: [
    { title: 'New', lines: ['First new thing.', 'Second new thing.'] },
    { title: 'Improved', lines: ['One better thing.'] },
    { title: 'Fixed', lines: [] },
  ],
}

function notes(releases: Release[]): ReleaseNotes {
  return { releases }
}

describe('the release card', () => {
  it('is headed by the version, with the day', () => {
    render(<ReleaseNotesCard notes={notes([MINOR])} />)
    const card = screen.getByRole('region', { name: 'What’s new in ReferralFinderX 1.1.0' })
    expect(within(card).getByText('1.1.0')).toBeInTheDocument()
    expect(within(card).getByText('3 Nov 2026').closest('time')?.getAttribute('datetime')).toBe('2026-11-03')
    expect(within(card).getByText('A month of small things.')).toBeInTheDocument()
  })

  it('prints only the sections that have lines, in their order', () => {
    render(<ReleaseNotesCard notes={notes([MINOR])} />)
    const card = screen.getByRole('region')
    const titles = within(card).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(titles).toEqual(['New', 'Improved'])
    expect(within(card).getByRole('list', { name: 'New' }).children).toHaveLength(2)
  })

  it('adds each later patch as one dated line, oldest first', () => {
    const later: Release[] = [
      { version: '1.1.2', class: 'patch', date: '2026-11-17', line: 'Second fix.' },
      { version: '1.1.1', class: 'patch', date: '2026-11-10', line: 'First fix.' },
    ]
    render(<ReleaseNotesCard notes={notes([...later, MINOR])} />)
    const since = screen.getByRole('list', { name: 'Since 1.1.0' })
    const items = within(since).getAllByRole('listitem').map((li) => li.textContent)
    expect(items).toEqual(['1.1.1 · 10 Nov 2026 First fix.', '1.1.2 · 17 Nov 2026 Second fix.'])
  })

  it('shows no patch from before the release', () => {
    const before: Release = { version: '1.0.6', class: 'patch', date: '2026-10-28', line: 'Older fix.' }
    render(<ReleaseNotesCard notes={notes([MINOR, before])} />)
    expect(screen.queryByText(/Older fix/)).toBeNull()
    expect(screen.queryByRole('list', { name: /Since/ })).toBeNull()
  })

  it('is absent when there is no major or minor release yet', () => {
    const { container } = render(
      <ReleaseNotesCard notes={notes([{ version: '1.0.7', class: 'patch', date: '2026-10-30', line: 'A fix.' }])} />,
    )
    expect(container).toBeEmptyDOMElement()
  })
})

describe('the shipped notes', () => {
  it('lead with a major or minor release that says what it brought', () => {
    const current = currentRelease(RELEASE_NOTES)
    expect(current).not.toBeNull()
    expect(current!.release.summary).toBeTruthy()
    expect(current!.release.sections?.length).toBeGreaterThan(0)
  })

  it('number every release in full and date it, newest first', () => {
    const { releases } = RELEASE_NOTES
    for (const r of releases) {
      expect(r.version).toMatch(/^\d+\.\d+\.\d+$/)
      expect(r.date, r.version).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      if (r.class === 'patch') expect(r.line, r.version).toBeTruthy()
    }
    const days = releases.map((r) => r.date)
    expect(days).toEqual([...days].sort().reverse())
  })

  it('never name the short brand or how the directory is built', () => {
    const text = JSON.stringify(RELEASE_NOTES.releases)
    expect(text).not.toMatch(/\bRFX\b|\bAI\b|harvest|scrap|crawl|Anthropic|Claude/i)
  })
})
