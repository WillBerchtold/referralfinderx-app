import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHAPTERS, sampleSelector, type SampleKind } from '../../lib/tutorial'
import SamplePanel, { SAMPLE_HOLD_MS } from './SamplePanel'
import source from './SamplePanel.tsx?raw'

/**
 * The tour's write steps run on an in-memory sample: the person does the action, the sample shows the real result, and
 * no request leaves the browser -- on a signed-in clinic as anywhere. Every
 * write step in the tour is driven here the way the tour drives it (its own
 * Show me, then its own done selector), with `fetch` and XHR spied on.
 */

const WRITE_STEPS = CHAPTERS.flatMap((c) => c.steps).filter((s) => s.sample)

let fetchSpy: ReturnType<typeof vi.fn>
let xhrSend: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  fetchSpy = vi.fn(() => Promise.reject(new Error('the tour sent a request')))
  vi.stubGlobal('fetch', fetchSpy)
  xhrSend = vi.spyOn(XMLHttpRequest.prototype, 'send')
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const panel = (kind: SampleKind) => document.querySelector<HTMLElement>(sampleSelector(kind))!

describe('the sample panel', () => {
  it('stands for exactly the three allowed writes: add an office, approve, undo', () => {
    expect(WRITE_STEPS.map((s) => s.sample)).toEqual(['add', 'approve', 'undo'])
  })

  it('imports no API and calls no network, by its own source', () => {
    expect(source).not.toMatch(/lib\/api|fetch\(|XMLHttpRequest|sendBeacon|supabase/)
  })

  it('runs every write step on the sample with its own Show me and sends no request', async () => {
    for (const step of WRITE_STEPS) render(<SamplePanel kind={step.sample!} />)
    for (const step of WRITE_STEPS) {
      // Marked as the sample's, and not done on arrival.
      expect(panel(step.sample!)).toHaveTextContent('Sample')
      expect(panel(step.sample!)).toHaveTextContent('Nothing here is saved')
      expect(document.querySelector(step.doIt!.done), step.key).toBeNull()
    }
    await act(async () => {
      await Promise.all(WRITE_STEPS.map((s) => s.doIt!.showMe!()))
      await new Promise((r) => setTimeout(r, SAMPLE_HOLD_MS + 60))
    })
    for (const step of WRITE_STEPS) expect(document.querySelector(step.doIt!.done), step.key).not.toBeNull()
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(xhrSend).not.toHaveBeenCalled()
  })

  it('shows the result the moment the person acts, and counts as done a stamp’s hold later', () => {
    vi.useFakeTimers()
    try {
      render(<SamplePanel kind="approve" />)
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
      // The approved stamp, at once: who and when, and the new value for everyone.
      expect(panel('approve').querySelector('[data-sample-result]')).toHaveTextContent('Approved')
      expect(panel('approve')).toHaveTextContent('by you, today. The record now reads 262-555-0118 for everyone.')
      expect(panel('approve').dataset.state).toBeUndefined()
      act(() => { vi.advanceTimersByTime(SAMPLE_HOLD_MS) })
      expect(panel('approve').dataset.state).toBe('done')
    } finally {
      vi.useRealTimers()
    }
  })

  it('adds an office: Submit for review, then the Submitted line in the wizard’s own words', () => {
    render(<SamplePanel kind="add" />)
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }))
    expect(panel('add')).toHaveTextContent('Submitted for review')
    expect(panel('add')).toHaveTextContent('A reviewer checks it before it appears in search.')
    expect(screen.queryByRole('button', { name: 'Submit for review' })).toBeNull()
  })

  it('undoes: Restore asks once more, as the real one does; Cancel keeps it; the restored row comes back', () => {
    render(<SamplePanel kind="undo" />)
    expect(panel('undo').querySelector('[data-sample-row="restored"]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
    expect(panel('undo')).toHaveTextContent('Undo back to this point?')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(panel('undo')).not.toHaveTextContent('Undo back to this point?')
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
    const row = panel('undo').querySelector('[data-sample-row="restored"]')
    expect(row).toHaveTextContent('Sleep medicine')
    expect(row).toHaveTextContent('Restored')
    expect(panel('undo')).toHaveTextContent('A point was saved first, in case you need to undo this too.')
    // "Restored" once, on the row: the line under it carries no second heading.
    expect(panel('undo').textContent?.match(/Restored/g)).toHaveLength(1)
    expect(panel('undo').querySelector('[data-sample-result]')).toHaveTextContent(/^A point was saved first/)
  })

  it('sits under the tour’s dimming and over a drawer, and is no dialog the tour would close', () => {
    render(<SamplePanel kind="add" />)
    const el = panel('add')
    expect(el.className).toContain('z-[54]')
    expect(el.getAttribute('role')).toBeNull()
    expect(el.tagName).toBe('SECTION')
    // At a desk, under the page's head row (Search's Recent, Saved and Save this search), never through it.
    expect(el.className).toContain('top-[8.5rem]')
    expect(el.className).not.toContain('top-24')
    expect(el).toHaveAccessibleName('Sample for the tour')
  })
})
