import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AuthContext, type AuthState } from '../../auth/authContext'
import { TagPill } from './TreeParts'

function draw(profile: AuthState['profile'], ui: React.ReactElement) {
  return render(
    <AuthContext.Provider value={{ profile } as AuthState}>
      {ui}
    </AuthContext.Provider>,
  )
}

const TAG = { id: 1, name: 'Allergy Skin Testing', abbreviation: '', display: '', type: 'test' } as const

// The type word on hover (title) and for
// screen readers (sr-only ", {Type}") — only while showsTagTypes holds
// (release1). Otherwise the pill renders without them.
describe('TagPill', () => {
  it('titles with the type word and reads it after the name', () => {
    draw({ release1: true } as AuthState['profile'], <TagPill tag={{ ...TAG }} />)
    const pill = screen.getByTitle('Test')
    expect(pill).toHaveTextContent('Allergy Skin Testing')
    expect(pill.querySelector('.sr-only')).toHaveTextContent(', Test')
  })

  it('lets an explicit title win', () => {
    draw({ release1: true } as AuthState['profile'], <TagPill tag={{ ...TAG }} title="Custom" />)
    expect(screen.getByTitle('Custom')).toBeInTheDocument()
  })

  it('renders held (no release1) with no title and no spoken type word', () => {
    const { container } = draw(null, <TagPill tag={{ ...TAG }} />)
    const pill = container.querySelector('.tag')!
    expect(pill).not.toHaveAttribute('title')
    expect(pill.querySelector('.sr-only')).toBeNull()
    expect(pill).toHaveTextContent('Allergy Skin Testing')
  })

  it('reads nothing and titles nothing when the type is unknown', () => {
    const { container } = draw(
      { release1: true } as AuthState['profile'],
      <TagPill tag={{ id: 1, name: 'Mystery', abbreviation: '', display: '', type: 'bogus' as never }} />,
    )
    const pill = container.querySelector('.tag')!
    expect(pill).toHaveClass('k-sub')
    expect(pill).not.toHaveAttribute('title')
    expect(pill.querySelector('.sr-only')).toBeNull()
  })
})
