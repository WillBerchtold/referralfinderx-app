import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PageHeadingContext, type PageHeadingLevel } from '../../components/pageTitle'
import { CardName, RecordHead, RecordSection } from './RecordParts'

afterEach(cleanup)

function record(level: PageHeadingLevel | null) {
  const body = (
    <MemoryRouter>
      <RecordHead glyph="group" kicker="Group" title="Brindlecove Medical Partners" />
      <RecordSection title="Practices" count={2}>
        <CardName>Saltmere Cardiology</CardName>
      </RecordSection>
      <RecordSection title="Offered here" level={4}>
        <p>Nothing</p>
      </RecordSection>
    </MemoryRouter>
  )
  return render(level === null ? body : <PageHeadingContext.Provider value={level}>{body}</PageHeadingContext.Provider>)
}

describe('a group, place or person record follows the page-title contract', () => {
  it('on its own page the name is the one h1 and its parts step down from h2', () => {
    record(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Brindlecove Medical Partners')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Practices')
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Saltmere Cardiology')
  })

  it('under a page title (the Search drawer, or outside the shell) the name is an h2', () => {
    record(2)
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Brindlecove Medical Partners')
    expect(screen.getByRole('heading', { level: 3, name: /Practices/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 4, name: 'Saltmere Cardiology' })).toBeInTheDocument()
    cleanup()
    record(null)
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Brindlecove Medical Partners')
  })

  it('a section given its own level keeps it', () => {
    record(1)
    expect(screen.getByRole('heading', { level: 4, name: 'Offered here' })).toBeInTheDocument()
  })
})
