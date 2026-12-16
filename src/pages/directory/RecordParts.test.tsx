import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { MemoryRouter } from 'react-router-dom'
import { RecordChipLink, SiteLink, SpecialtyLine } from './RecordParts'

const list = [
  { name: 'Hematology', main: true },
  { name: 'Oncology', main: false },
]

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth
})

describe('SpecialtyLine cut', () => {
  it('without ResizeObserver (jsdom): no data-cut, both spans for the fixed-width fallback', () => {
    vi.stubGlobal('ResizeObserver', undefined)
    render(<SpecialtyLine list={list} />)
    const line = document.querySelector('.spl')!
    expect(line.hasAttribute('data-cut')).toBe(false)
    expect(line.hasAttribute('data-live')).toBe(false)
    expect(line.querySelector('.full')).toHaveTextContent('Hematology · Oncology')
    expect(line.querySelector('.short')).not.toBeNull()
  })

  describe('with ResizeObserver (Range-measured text width)', () => {
    let cut: ResizeObserverCallback = () => {}
    const observe = vi.fn()
    const stubObserver = () => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(c: ResizeObserverCallback) {
            cut = c
          }

          observe = observe

          unobserve() {}

          disconnect() {}
        },
      )
    }
    const stubRange = (width: number) => {
      Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
        configurable: true,
        value: () => ({ width }),
      })
    }
    const setWidth = (line: HTMLElement, width: number) =>
      Object.defineProperty(line, 'clientWidth', { configurable: true, value: width })
    const fire = (line: HTMLElement, width: number) => {
      setWidth(line, width)
      cut([{ target: line } as unknown as ResizeObserverEntry], null as unknown as ResizeObserver)
    }
    afterEach(() => {
      delete (Range.prototype as unknown as Record<string, unknown>).getBoundingClientRect
    })

    it('narrow at load: the text (133) does not fit 100, so data-cut is set (short form) at once', () => {
      stubObserver()
      stubRange(133)
      // clientWidth is read at mount: give every element the narrow width.
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 100 })
      render(<SpecialtyLine list={list} />)
      const line = document.querySelector('.spl') as HTMLElement
      expect(observe).toHaveBeenCalled()
      expect(line.hasAttribute('data-live')).toBe(true)
      expect(line.hasAttribute('data-cut')).toBe(true)
      fire(line, 120)
      expect(line.hasAttribute('data-cut')).toBe(true)
      fire(line, 160)
      expect(line.hasAttribute('data-cut')).toBe(false)
    })

    it('wide box but the text fits: no data-cut, and it cuts only once the box shrinks below the text', () => {
      stubObserver()
      stubRange(133)
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 400 })
      render(<SpecialtyLine list={list} />)
      const line = document.querySelector('.spl') as HTMLElement
      expect(line.hasAttribute('data-cut')).toBe(false)
      fire(line, 160)
      expect(line.hasAttribute('data-cut')).toBe(false)
      fire(line, 120)
      expect(line.hasAttribute('data-cut')).toBe(true)
    })

    it('a zero measure is not stored: the line re-measures on the next resize', () => {
      stubObserver()
      stubRange(0)
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 100 })
      render(<SpecialtyLine list={list} />)
      const line = document.querySelector('.spl') as HTMLElement
      expect(line.hasAttribute('data-cut')).toBe(false)
      stubRange(133)
      fire(line, 100)
      expect(line.hasAttribute('data-cut')).toBe(true)
    })

    // A List row's line (rowLine) never costs
    // the name room. Beside the name when the full list fits there, else a
    // second line under it (data-below), the short form where even that is
    // too narrow (data-cut). Never hidden, on any width (a phone decides the
    // same way: its name box wraps, the line keeps its row).
    describe('rowLine (a List row line)', () => {
      const NAME = 150
      const stubSizes = (box: number) => {
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => box })
        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => NAME })
      }
      const stubShort = (width: number) => {
        Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
          configurable: true,
          value: function (this: HTMLElement) {
            return { width: this.classList.contains('short') ? width : 0 }
          },
        })
      }
      const mount = (box: number, props: { rowLine?: boolean } = { rowLine: true }) => {
        stubObserver()
        stubRange(133)
        stubShort(100)
        stubSizes(box)
        render(
          <span className="cr-c-namebox">
            <h3 className="cr-c-name">Hollowmere Cancer Center</h3>
            <SpecialtyLine list={list} className="cr-c-spec" {...props} />
          </span>,
        )
        return document.querySelector('.spl') as HTMLElement
      }
      afterEach(() => {
        delete (HTMLElement.prototype as unknown as Record<string, unknown>).getBoundingClientRect
        delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetWidth
      })

      it('marks the line data-fit', () => {
        const line = mount(400)
        expect(line.hasAttribute('data-fit')).toBe(true)
      })

      it('name + line fit the box: one line (no data-below, full list)', () => {
        const line = mount(400)
        expect(line.hasAttribute('data-below')).toBe(false)
        expect(line.hasAttribute('data-cut')).toBe(false)
      })

      it('name + line do not fit, the list alone does: second line, full list', () => {
        const line = mount(250)
        expect(line.hasAttribute('data-below')).toBe(true)
        expect(line.hasAttribute('data-cut')).toBe(false)
      })

      it('even the second line is too narrow: second line, short form ("Hematology +1"), never hidden', () => {
        const line = mount(100)
        expect(line.hasAttribute('data-below')).toBe(true)
        expect(line.hasAttribute('data-cut')).toBe(true)
        expect(line).toHaveAttribute('title', 'Hematology (main), Oncology')
      })

      // A phone box can be narrower than the short form of a
      // long name. The line is still there (short form, name cut by the line's
      // own ellipsis, "+N" kept), never emptied.
      it('phone width, one long name: the line is present as the short form, never hidden', () => {
        stubObserver()
        stubRange(260)
        stubShort(260)
        stubSizes(120)
        render(
          <span className="cr-c-namebox">
            <h3 className="cr-c-name">WI Blood</h3>
            <SpecialtyLine
              list={[{ name: 'Physical Medicine and Rehabilitation', main: true }]}
              className="cr-c-spec"
              rowLine
            />
          </span>,
        )
        const line = document.querySelector('.spl') as HTMLElement
        expect(line.hasAttribute('data-below')).toBe(true)
        expect(line.hasAttribute('data-cut')).toBe(true)
        expect(line.hasAttribute('data-hide')).toBe(false)
        expect(line.querySelector('.short-name')).toHaveTextContent('Physical Medicine and Rehabilitation')
        expect(line).toHaveAttribute('title', 'Physical Medicine and Rehabilitation')
      })

      // Screen readers: the name, then the specialties once, in every
      // state: full beside the name, second line, shortened.
      describe.each([
        ['full beside the name', 400, false, false],
        ['second line', 250, true, false],
        ['shortened', 100, true, true],
      ])('screen readers, %s', (_state, box, below, isCut) => {
        it('hear the name then the specialties once (full list reachable, short form aria-hidden)', () => {
          const line = mount(box)
          expect(line.hasAttribute('data-below')).toBe(below)
          expect(line.hasAttribute('data-cut')).toBe(isCut)
          const spoken = [...document.querySelectorAll('.cr-c-namebox *')].filter(
            (el) => el.children.length === 0 && !el.closest('[aria-hidden="true"]'),
          )
          expect(spoken.map((el) => el.textContent)).toEqual(['Hollowmere Cancer Center', 'Hematology · Oncology'])
          expect(line.querySelector('.short')).toHaveAttribute('aria-hidden', 'true')
        })
      })

      it('a box resize re-decides the line (the observer watches the name cell)', () => {
        const line = mount(400)
        const box = document.querySelector('.cr-c-namebox') as HTMLElement
        expect(line.hasAttribute('data-below')).toBe(false)
        stubSizes(250)
        cut([{ target: box } as unknown as ResizeObserverEntry], null as unknown as ResizeObserver)
        expect(line.hasAttribute('data-below')).toBe(true)
        stubSizes(400)
        cut([{ target: box } as unknown as ResizeObserverEntry], null as unknown as ResizeObserver)
        expect(line.hasAttribute('data-below')).toBe(false)
      })

      it('a line without rowLine (card, person) is never placed below', () => {
        const line = mount(250, {})
        expect(line.hasAttribute('data-fit')).toBe(false)
        expect(line.hasAttribute('data-below')).toBe(false)
      })
    })
  })
})

// The cut state hides the full list on screen only. A display:none full list
// would be gone from the accessibility tree, so the shortened line would say
// nothing; the visually-hidden form keeps it.
describe('SpecialtyLine css: the full list stays in the accessibility tree', () => {
  const css = readFileSync(resolve(__dirname, '../../styles/compact.css'), 'utf8')
  const ruleBody = (selector: string) => {
    const at = css.indexOf(`${selector} {`)
    expect(at).toBeGreaterThan(-1)
    return css.slice(at, css.indexOf('}', at))
  }

  it.each(['.spl[data-cut] .full', '  .spl:not([data-live]) .full'])('%s is visually hidden, not display:none', (selector) => {
    const body = ruleBody(selector)
    expect(body).not.toMatch(/display:\s*none/)
    expect(body).toMatch(/position:\s*absolute/)
    expect(body).toMatch(/clip-path:\s*inset\(50%\)/)
  })

  it('the phone no longer hides the line (no data-hide rule, no 6.75rem fallback, no measure flag)', () => {
    expect(css).not.toContain('data-hide')
    expect(css).not.toContain('data-measure')
    expect(css).not.toMatch(/\.cr-c-spec\s*\{\s*min-width:\s*6\.75rem/)
  })
})

describe('phone tap targets', () => {
  const need = ['max-[30rem]:min-h-11', 'max-[30rem]:items-center']
  it('the website link is at least 44 px on phones', () => {
    const { container } = render(<SiteLink url="https://sample-health.example/" />)
    const a = container.querySelector('a')!
    expect(a.className.split(' ')).toEqual(expect.arrayContaining([...need, 'max-[30rem]:inline-flex']))
  })
  it('the record chip link is at least 44 px on phones', () => {
    const { container } = render(<MemoryRouter><RecordChipLink to="/x" glyph="group">Group</RecordChipLink></MemoryRouter>)
    expect(container.querySelector('a')!.className.split(' ')).toEqual(expect.arrayContaining(['max-[30rem]:min-h-11', 'chip']))
  })
})
