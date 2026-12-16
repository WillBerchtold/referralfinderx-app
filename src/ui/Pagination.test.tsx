import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Pagination from './Pagination'

afterEach(cleanup)

const base = { offset: 0, pageSize: 25, onOffsetChange: vi.fn(), noun: 'offices' }

describe('Pagination', () => {
  it('says the range in words and pages with Previous and Next', () => {
    const { container } = render(<Pagination {...base} total={68} />)
    expect(container.querySelector('.of')).toHaveTextContent('1–25 of 68 offices')
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Next page' })).toBeEnabled()
  })

  it('with nothing to page through renders no empty leading span, and the controls keep the right edge', () => {
    const { container } = render(<Pagination {...base} total={0} />)
    const pager = container.firstElementChild as HTMLElement
    expect(pager.className).toContain('pager')
    // The controls are the only child: no empty box before them to add a gap or a wrapped line.
    expect(pager.children).toHaveLength(1)
    const controls = pager.firstElementChild as HTMLElement
    expect(controls.className).toContain('pg-ctl')
    expect(controls.className).toContain('ml-auto')
    expect(container.querySelector('.of')).toHaveTextContent('0 offices')
    expect(Array.from(pager.querySelectorAll('span')).filter((n) => n.childNodes.length === 0 && !n.className)).toEqual([])
  })

  it('puts the Rows list first when it is offered', () => {
    const { container } = render(<Pagination {...base} total={68} pageSizeOptions={[25, 50]} onPageSizeChange={() => {}} />)
    const pager = container.firstElementChild as HTMLElement
    expect(pager.children).toHaveLength(2)
    expect(pager.firstElementChild?.tagName).toBe('LABEL')
  })
})
