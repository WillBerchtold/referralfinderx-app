import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import SectionHeader from './SectionHeader'
import type { AgeSection } from './sections'

// Lane AG: the one section heading both result views share.

afterEach(cleanup)

const section: AgeSection = { key: 'Ages not recorded, call to check', label: 'Ages not recorded, call to check', tone: 'unknown', rank: 5 }

describe('SectionHeader', () => {
  it('reads the kicker, the words as a level-2 heading, and the count with its noun', () => {
    render(<SectionHeader section={section} count={12} noun={['office', 'offices']} index={2} total={3} id="s2" />)
    const heading = screen.getByRole('heading', { level: 2, name: 'Ages not recorded, call to check' })
    expect(heading).toHaveAttribute('id', 's2')
    const header = heading.closest('[data-age-tier]') as HTMLElement
    expect(header).toHaveAttribute('data-tone', 'unknown')
    expect(header).toHaveTextContent('Section 2 of 3')
    expect(header).toHaveTextContent('· 12 offices')
    // More room above every section after the first.
    expect(header).toHaveClass('pt-8')
  })

  it('uses the singular noun for one, and the first section sits close to the result line', () => {
    render(<SectionHeader section={section} count={1} noun={['result', 'results']} index={1} total={1} id="s1" />)
    const header = document.querySelector('[data-age-tier]') as HTMLElement
    expect(header).toHaveTextContent('· 1 result')
    expect(header).not.toHaveTextContent('results')
    expect(header).toHaveClass('pt-1')
    // The dot is decoration: the words carry the meaning.
    expect(header.querySelector('[aria-hidden="true"].rounded-full')).not.toBeNull()
  })

})
