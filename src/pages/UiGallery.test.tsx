import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ToastProvider } from '../ui/Toast'
import UiGallery from './UiGallery'

afterEach(cleanup)

async function renderGallery() {
  return render(
    <ToastProvider>
      <UiGallery />
    </ToastProvider>,
  )
}

// /ui-check shows every part in every state, and the seals.
describe('UiGallery, every part in every state', () => {
  async function openTab(name: string) {
    await renderGallery()
    fireEvent.click(screen.getByRole('tab', { name }))
  }

  it('has a tab for controls, data, feedback, people and seals, and surfaces and type', async () => {
    await renderGallery()
    for (const name of ['Controls', 'Data', 'Feedback', 'People and seals', 'Surfaces and type']) {
      expect(screen.getByRole('tab', { name })).toBeInTheDocument()
    }
  })

  it('Controls: every button kind, the field states, the switch, the radio and the date', async () => {
    await renderGallery()
    // Panels mount one frame at a time, so wait for the last of them.
    await screen.findByText('How do I…?', { selector: 'h2 span' }, { timeout: 4000 })
    for (const word of ['Copy fax', 'Undo', 'Cancel', 'Remove', 'Remove for good']) {
      expect(screen.getAllByRole('button', { name: new RegExp(`^${word}$`) }).length).toBeGreaterThan(0)
    }
    // One busy button in the kinds above, and one in each state row (five kinds).
    const busy = screen.getAllByRole('button', { name: 'Saving…' })
    expect(busy.length).toBeGreaterThanOrEqual(6)
    for (const b of busy) expect(b).toBeDisabled()
    expect(screen.getAllByRole('switch')).toHaveLength(3)
    expect(screen.getAllByRole('switch').filter((s) => s.getAttribute('aria-checked') === 'true')).toHaveLength(1)
    expect(screen.getByText('Was 920-555-0133')).toBeInTheDocument()
    expect(screen.getByText('A fax has 10 digits. This one has 8.')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Show results' })).toBeInTheDocument()
    expect(screen.getAllByRole('group', { name: 'Date you checked with the office' })).toHaveLength(2)
    expect(screen.getByText('14 Oct 2026')).toBeInTheDocument()
  })

  it('Controls: every button kind is drawn in Default, Hover, Focus, Pressed, Disabled and Busy', async () => {
    await renderGallery()
    await screen.findByText('How do I…?', { selector: 'h2 span' }, { timeout: 4000 })
    for (const kind of ['primary', 'secondary', 'text', 'quiet', 'danger']) {
      const row = document.querySelector(`[data-gallery="button-states-${kind}"]`)
      expect(row, kind).not.toBeNull()
      expect(row?.querySelectorAll('button').length, kind).toBe(6)
      for (const cls of ['is-hover', 'is-focus', 'is-pressed']) expect(row?.querySelector(`button.${cls}`), `${kind} ${cls}`).not.toBeNull()
      expect(row?.querySelector('button[disabled]:not([aria-busy])'), kind).not.toBeNull()
      expect(row?.querySelector('button[aria-busy="true"]'), kind).not.toBeNull()
    }
    const icon = document.querySelector('[data-gallery="button-states-icon"]')
    for (const cls of ['is-hover', 'is-focus', 'is-pressed', 'boxed']) expect(icon?.querySelector(`.iconbtn.${cls}`), cls).not.toBeNull()
  })

  it('Controls: a row keeps its controls in their own column, apart from the label', async () => {
    await renderGallery()
    await screen.findByText('How do I…?', { selector: 'h2 span' }, { timeout: 4000 })
    const label = screen.getAllByText('Primary', { selector: '.lbl' })[0]
    const controls = label.nextElementSibling
    expect(controls?.className).toMatch(/flex-1/)
    expect(controls?.className).toMatch(/min-w-0/)
    expect(controls?.className).toMatch(/flex-wrap/)
  })

  it('Data: tabs that wrap, the numbered pager, every tag kind and the worst-case row', async () => {
    await openTab('Data')
    await screen.findByText('Pagination', { selector: 'h2 span' }, { timeout: 4000 })
    expect(screen.getAllByRole('tablist').length).toBeGreaterThanOrEqual(3)
    expect(screen.getAllByRole('tab', { name: /^Insurance\s*7$/ })).toHaveLength(1)
    expect(screen.getAllByText(/of 68 offices/).length).toBeGreaterThan(0)
    await screen.findByText('Tags, status and counts', { selector: 'h2 span' }, { timeout: 4000 })
    for (const kind of ['k-sub', 'k-proc', 'k-cond', 'k-test', 'k-serv']) {
      expect(document.querySelector(`.tag.${kind} .shape`)).not.toBeNull()
    }
    expect(screen.getAllByText('Southwyn Valley Cardiovascular and Thoracic Surgery Associates').length).toBeGreaterThan(0)
    // The fixtures answer in plain words, not the internal statuses.
    await waitFor(() => expect(screen.getAllByText('Sees children: Yes').length).toBeGreaterThan(0), { timeout: 4000 })
    expect(screen.getAllByText('Sees children: Not sure').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Sees children: No').length).toBeGreaterThan(0)
    expect(screen.queryByText(/Children: accepted|Children: declined|Children: unknown|Children: pending/)).toBeNull()
  })

  it('Feedback: the dialog asks one question, in words, and the filters say their counts', async () => {
    await openTab('Feedback')
    await screen.findByText('Something went wrong', { selector: 'h2 span' }, { timeout: 4000 })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ask a hard question' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Remove this saved search?')
    expect(screen.getByRole('button', { name: 'Keep it' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove saved search' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    // The asking dialog: Cancel, and the team's seal line (who checked it, and when).
    fireEvent.click(screen.getByRole('button', { name: 'Ask a question' }))
    const ask = await screen.findByRole('dialog')
    expect(ask).toHaveTextContent('Checked 14 Oct 2026 by Lena Hartlowe')
    expect(ask.querySelector('.vseal--team')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Not yet' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    // Loading says it in the fax header line, with the green rule running.
    const bar = document.querySelector('[data-gallery="faxbar"]')
    expect(bar?.textContent).toMatch(/Searching…/)
    expect(bar?.querySelector('.printrule.run')).not.toBeNull()
    const drop = screen.getByRole('button', { name: /Remove Spanish spoken: 1 office/ })
    fireEvent.click(drop)
    expect(screen.queryByRole('button', { name: /Remove Spanish spoken/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Remove Twin Lakes: 4 offices/ })).toBeInTheDocument()
  })

  it('People and seals: the three seals at both sizes, the stamp, and the stamp moment', async () => {
    await openTab('People and seals')
    await screen.findByText('Avatar and name', { selector: 'h2 span' }, { timeout: 4000 })
    expect(document.querySelectorAll('.vseal:not(.vseal--team):not(.vseal--off)').length).toBeGreaterThan(0)
    expect(document.querySelectorAll('.vseal--team').length).toBeGreaterThan(0)
    expect(document.querySelectorAll('.vseal--off').length).toBeGreaterThan(0)
    expect(document.querySelectorAll('.vseal-stamp').length).toBe(2)
    expect(document.querySelector('.vseal--press')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Press the team seal' }))
    expect(document.querySelector('.vseal--press')).not.toBeNull()
    // The Master's avatar is the accent one; no other person's is.
    const avatars = [...document.querySelectorAll('[data-gallery="people"] .avatar')]
    expect(avatars.filter((a) => a.classList.contains('on')).map((a) => a.textContent)).toEqual(['DO'])
  })

  it('Surfaces and type: Familjen Grotesk, and no word from the old scheme', async () => {
    await openTab('Surfaces and type')
    await screen.findByText('The frame', { selector: 'h2 span' }, { timeout: 4000 })
    expect(screen.getByText('Familjen Grotesk, 400 to 700')).toBeInTheDocument()
    // The frame: the real filed tab and the fax header line, in a dark and a light scope.
    for (const theme of ['dark', 'light']) {
      const frame = document.querySelector(`[data-gallery="frame-${theme}"]`)
      expect(frame?.querySelector(`[data-theme-scope="${theme}"]`), theme).not.toBeNull()
      expect(frame?.querySelectorAll('.rail .nav a[aria-current="page"]'), theme).toHaveLength(1)
      expect(frame?.querySelector('.topbar .faxline .fd'), theme).not.toBeNull()
    }
    expect(document.querySelector('[data-nav]')).toBeNull()
    expect(document.body.textContent).not.toMatch(/Plus Jakarta|aurora|glass/i)
  })
})

describe('UiGallery, source', () => {
  const source = readFileSync(join(process.cwd(), 'src/pages/UiGallery.tsx'), 'utf8')
  it('uses only the standard\'s tokens and the rem type sizes', () => {
    expect(source.match(/var\(--(?!ds-|fs-)[a-z0-9-]+\)/g) ?? []).toEqual([])
  })
  it('has no blur and no retired word', () => {
    expect(source).not.toMatch(/backdrop-?filter|backdrop-blur|Plus Jakarta/i)
    expect(source).not.toMatch(/\bRFX\b/)
  })
})
