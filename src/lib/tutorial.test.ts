import { act, cleanup, render } from '@testing-library/react'
import { createElement, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SegmentedControl from '../ui/SegmentedControl'
import manifest from './docsBundle/manifest.json'
import {
  CHAPTERS, LOOK_TRIED, OLD_CHAPTER_IDS, TOUR_MODE, chaptersFor, forScreen, nextTourPref, readTourPref,
  sampleSelector, stepsFor, tour, tourChapterOf, tourStart,
} from './tutorial'
import type { CurrentUser, Role } from './types'

/**
 * The guided tour's data: one backbone of eight chapters for every level, then the level's own,
 * then the finish card; a coverage check against the guide's own manifest;
 * write steps on the sample panel; and the saved progress rules, old chapter
 * ids included.
 */

const person = (role: Role, acting: Role = role, extra: Partial<CurrentUser> = {}): CurrentUser => ({
  id: 'p', username: 'p', email: null, display_name: 'Pat Sample', role, acting_role: acting,
  tutorial_dismissed_at: null, disabled_at: null, created_at: '2026-01-01T00:00:00Z',
  ...extra,
})

const ids = (role: Role, acting?: Role) => chaptersFor(person(role, acting)).map((c) => c.id)

const LEVELS = ['lite', 'staff', 'steward', 'owner'] as Role[]
/** The eight shared chapters, in daily-use order. */
const SHARED = ['start', 'search', 'record', 'groups', 'results', 'saved', 'help', 'settings']
const SHARED_TITLES = [
  'Getting around', 'Searching', 'Reading a record', 'Groups and practices', 'Columns and export', 'Saved searches',
  'Help and tickets', 'Settings',
]
const LEVEL_CHAPTERS: Record<Role, string[]> = {
  lite: [],
  staff: ['maintain', 'add'],
  steward: ['maintain', 'add', 'review', 'lists', 'history'],
  owner: ['maintain', 'add', 'review', 'lists', 'history', 'dashboard', 'master-settings'],
}

describe('tour chapters by access level', () => {
  it('gives Lite the eight shared chapters in the daily-use order, then the finish card', () => {
    expect(ids('lite')).toEqual([...SHARED, 'finish'])
    expect(chaptersFor(person('lite')).slice(0, 8).map((c) => c.title)).toEqual(SHARED_TITLES)
  })

  it('adds keeping records right and adding offices at Basic, after Settings', () => {
    expect(ids('staff')).toEqual([...SHARED, 'maintain', 'add', 'finish'])
  })

  it('adds reviewing, Advanced settings and history at Advanced, then the dashboard and Master settings at Master', () => {
    expect(ids('steward')).toEqual([...SHARED, ...LEVEL_CHAPTERS.steward, 'finish'])
    expect(ids('owner')).toEqual([...SHARED, ...LEVEL_CHAPTERS.owner, 'finish'])
    const title = (id: string) => CHAPTERS.find((c) => c.id === id)!.title
    expect(LEVEL_CHAPTERS.owner.map(title)).toEqual([
      'Keeping records right', 'Adding offices and many at once', 'Reviewing updates', 'Advanced settings',
      'Directory history', 'The dashboard', 'Master settings',
    ])
  })

  it('goes by what the person acts as, not the level granted', () => {
    expect(ids('steward', 'lite')).toEqual(ids('lite'))
    expect(stepsFor(person('owner', 'staff')).map((s) => s.key)).toEqual(stepsFor(person('staff')).map((s) => s.key))
  })

  it('ends on the finish card for every level, after the level chapters, never inside Settings', () => {
    for (const role of LEVELS) {
      const chapters = chaptersFor(person(role))
      const last = chapters[chapters.length - 1]
      expect(last.id, role).toBe('finish')
      expect(last.steps, role).toHaveLength(1)
      const card = last.steps[0]
      // Centred, nothing lit, nothing to press but Finish.
      expect(card.target, role).toBeUndefined()
      expect(card.route, role).toBeUndefined()
      expect(card.doIt, role).toBeUndefined()
      // Settings is a chapter of its own steps, not the end of the tour.
      expect(chapters.find((c) => c.id === 'settings')!.steps.map((s) => s.key)).toEqual(['open-settings', 'theme', 'how-do-i'])
    }
    const words = JSON.stringify(CHAPTERS.flatMap((c) => c.steps.map((s) => [s.title, s.body, s.tip])))
    expect(words).not.toMatch(/That’s the tour|That's the tour/)
  })

  it('has the finish card say what was covered, and point Lite and Basic at their job aids, Advanced and Master at the Lite and Basic guides and Ask or report', () => {
    const card = (role: Role, phone = false) => forScreen(chaptersFor(person(role)), phone).at(-1)!.steps[0]
    expect(card('lite').body).toMatch(/searched.*record.*groups, columns and saved searches.*help.*look/)
    // Only what the tour had them do: it stops before Submit on both changes.
    expect(card('staff').body).toMatch(/read records.*started a change and checked it.*adding an office.*opened a change for many offices/)
    expect(card('staff').body).not.toMatch(/suggested a change|changed many/)
    expect(card('steward').body).toMatch(/approved a request.*lists, your undo points and the directory’s history/)
    expect(card('owner').body).toMatch(/approved and restored on samples.*dashboard and the log/)
    // No level's menu has Guides: every card points at How do I…? on each
    // page, at a desk as on a phone.
    for (const role of ['lite', 'staff'] as Role[]) {
      expect(card(role).tip).toBe('For the rest, How do I…? on each page opens a short job aid. Replay the tour from Settings.')
      expect(card(role, true).tip).toBe(card(role).tip)
    }
    for (const role of ['steward', 'owner'] as Role[]) {
      expect(card(role).tip).toBe('How do I…? on each page teaches the Lite and Basic tasks. For anything else, use Ask or report.')
      expect(card(role, true).tip).toMatch(/How do I…\? on each page.*Ask or report in Tickets/)
    }
    for (const role of LEVELS) expect(`${card(role).tip} ${card(role, true).tip}`).not.toMatch(/Guides/)
    // One card per level, keyed by it.
    expect(LEVELS.map((r) => card(r).key)).toEqual(['finish-lite', 'finish-basic', 'finish-advanced', 'finish-master'])
  })

  it('points everyone at Ask or report and Tickets', () => {
    const keys = stepsFor(person('lite')).map((s) => s.key)
    expect(keys).toEqual(expect.arrayContaining(['ask-or-report', 'ticket-open', 'ticket-reply']))
  })
})

/** Guides with no screen feature of their own to point at, and why. */
const GUIDE_NOT_ON_SCREEN: Record<string, string> = {
  'names-look-alike': 'A page of names that look alike, not a screen.',
}

describe('tour coverage of the guides', () => {
  type Entry = { id: string; minLevel: string }
  const entries = (manifest as { entries: Entry[] }).entries
  const covered = new Set(CHAPTERS.flatMap((c) => c.guide))

  it('names only real guide entries', () => {
    const known = new Set(entries.map((e) => e.id))
    for (const c of CHAPTERS) for (const g of c.guide) expect(known.has(g), `${c.id} → ${g}`).toBe(true)
  })

  it('represents every guide entry, or says why it has no screen', () => {
    const missing = entries.filter((e) => !covered.has(e.id) && !(e.id in GUIDE_NOT_ON_SCREEN)).map((e) => e.id)
    expect(missing).toEqual([])
    // 45 guides: 44 on screen, 1 with a reason.
    expect([entries.length, covered.size, Object.keys(GUIDE_NOT_ON_SCREEN).length]).toEqual([45, 44, 1])
    expect(entries.length).toBe(covered.size + Object.keys(GUIDE_NOT_ON_SCREEN).length)
  })

  it('covers each guide at the level it is for', () => {
    const roleFor: Record<string, Role> = { lite: 'lite', basic: 'staff', advanced: 'steward', master: 'owner' }
    for (const e of entries) {
      if (e.id in GUIDE_NOT_ON_SCREEN) continue
      const seen = chaptersFor(person(roleFor[e.minLevel])).some((c) => c.guide.includes(e.id))
      expect(seen, `${e.id} at ${e.minLevel}`).toBe(true)
    }
  })
})

describe('tour pacing', () => {
  const count = (role: Role) => stepsFor(person(role)).length

  it('counts Lite 22 steps across the shared chapters plus the finish card, and each level only its own chapters on top', () => {
    // Lite 22 + the card; Basic adds 4 + 4; Advanced 3 + 2 + 2; Master
    // 2 + 2 + 1.
    expect([count('lite'), count('staff'), count('steward'), count('owner')]).toEqual([23, 31, 38, 43])
  })

  it('keeps Lite to 16-24 steps across the eight shared chapters, two or three each, on every screen', () => {
    for (const [phone, wide] of [[false, false], [false, true], [true, false]]) {
      const shared = forScreen(chaptersFor(person('lite')), phone, wide).filter((c) => SHARED.includes(c.id))
      expect(shared.map((c) => c.id)).toEqual(SHARED)
      const total = shared.reduce((n, c) => n + c.steps.length, 0)
      expect(total, `phone ${phone} wide ${wide}`).toBeGreaterThanOrEqual(16)
      expect(total, `phone ${phone} wide ${wide}`).toBeLessThanOrEqual(24)
      for (const c of shared) {
        expect(c.steps.length, c.id).toBeGreaterThanOrEqual(2)
        expect(c.steps.length, c.id).toBeLessThanOrEqual(3)
      }
    }
  })

  it('gives each level chapter 2-4 steps at every level that has it, each one hands-on, stopping before a real action, or a page’s own reading', () => {
    for (const role of LEVELS) {
      for (const c of chaptersFor(person(role)).filter((x) => LEVEL_CHAPTERS.owner.includes(x.id))) {
        expect(c.steps.length, `${role} ${c.id}`).toBeGreaterThanOrEqual(2)
        expect(c.steps.length, `${role} ${c.id}`).toBeLessThanOrEqual(4)
        // At least one thing to do in every level chapter.
        expect(c.steps.some((s) => s.doIt), `${role} ${c.id}`).toBe(true)
        // No highlight-only step: each does something, stops before a real
        // action, or opens the page whose own figures it reads.
        for (const s of c.steps) expect(Boolean(s.doIt || s.stopsBefore || s.route), `${role} ${c.id}/${s.key}`).toBe(true)
      }
    }
  })

  it('points at each thing once: no two steps in a row share a target', () => {
    for (const role of ['lite', 'owner'] as Role[]) {
      const steps = stepsFor(person(role))
      for (let i = 1; i < steps.length; i++) {
        const [a, b] = [steps[i - 1], steps[i]]
        // A hands-on step and what it opens may share the element (Open Specialty, Pick one).
        if (a.doIt || b.doIt) continue
        expect(JSON.stringify(b.target), `${a.key} → ${b.key}`).not.toBe(JSON.stringify(a.target))
      }
    }
  })

  it('points at the view switch only in the steps that press it', () => {
    const onSwitch = CHAPTERS.flatMap((c) => c.steps).filter((s) => s.target?.includes(tour('results-view'))).map((s) => s.key)
    expect(onSwitch).toEqual(['show-by-group', 'show-every-office', 'show-by-group-again'])
    for (const key of onSwitch) expect(CHAPTERS.flatMap((c) => c.steps).find((s) => s.key === key)?.doIt, key).toBeDefined()
  })

  it('never runs more than two point-only steps in a row', () => {
    for (const role of LEVELS) {
      let run = 0
      for (const s of stepsFor(person(role))) {
        run = s.doIt || s.stopsBefore || s.route ? 0 : run + 1
        expect(run, `${role} at ${s.key}`).toBeLessThanOrEqual(2)
      }
    }
  })
})

describe('tour steps', () => {
  const all = CHAPTERS.flatMap((c) => c.steps)

  it('keeps each step to a title and one or two short sentences', () => {
    for (const s of all) {
      const sentences = s.body.split(/(?<=[.!?])\s+/).filter(Boolean)
      expect(sentences.length, s.key).toBeLessThanOrEqual(3)
      expect(s.body.length, s.key).toBeLessThanOrEqual(190)
    }
  })

  it('uses none of the banned words', () => {
    const banned = /\b(ceiling|snapshot|catalog|catalogue|vocabulary|pedi|layer|scope|PHI|steward|JSON|the script|provider)\b/i
    for (const c of CHAPTERS) {
      expect(c.title).not.toMatch(banned)
      for (const s of c.steps) expect(`${s.title} ${s.body} ${s.tip ?? ''} ${s.doIt?.label ?? ''}`, s.key).not.toMatch(banned)
    }
  })

  it('walks up to every real send or save and never lets it be a hands-on step', () => {
    const stops = all.filter((s) => s.stopsBefore).map((s) => s.key)
    expect(stops).toEqual(['export', 'save-search', 'ticket-reply', 'how-do-i', 'mark-verified', 'review-changes', 'bulk-review'])
    for (const s of all) if (s.stopsBefore) expect(s.doIt, s.key).toBeUndefined()
  })

  it('makes the person do the hands-on ones, each with a Show me', () => {
    const handsOn = all.filter((s) => s.doIt).map((s) => s.key)
    // Your account, Narrow it down, Columns, Ask or report, What needs you
    // and Updates waiting for you (press Pending) are hands-on too; no step
    // in the Lite part only lights.
    expect(handsOn).toEqual([
      'account-menu', 'open-specialty', 'pick-specialty', 'chips', 'open-record', 'show-by-group', 'show-every-office', 'columns',
      'recent', 'ask-or-report', 'ticket-open', 'open-settings', 'theme', 'open-record-again', 'suggest-change', 'add-office',
      'show-by-group-again', 'bulk-start', 'requests', 'request-open', 'request-approve', 'lists-quality', 'lists-undo', 'undo-restore',
      'history-open', 'history-filter', 'dashboard-period', 'dashboard-todo', 'master-logs', 'master-teams',
    ])
    for (const s of all.filter((x) => x.doIt)) expect(s.doIt!.showMe, s.key).toBeTypeOf('function')
  })

  it('runs every write step on the sample panel: add an office, approve, undo', () => {
    const writes = all.filter((s) => s.sample).map((s) => [s.key, s.sample])
    expect(writes).toEqual([['add-office', 'add'], ['request-approve', 'approve'], ['undo-restore', 'undo']])
    for (const s of all.filter((x) => x.sample)) {
      // The person presses the sample's own button; done when the sample shows its result.
      expect(s.target, s.key).toEqual([sampleSelector(s.sample!)])
      expect(s.doIt?.done, s.key).toBe(`${sampleSelector(s.sample!)}[data-state="done"]`)
      expect(s.stopsBefore, s.key).toBeUndefined()
      expect(`${s.body}`, s.key).toMatch(/on this sample/)
    }
    // The real Approve and Restore are never pointed at.
    expect(all.some((s) => s.target?.some((t) => /request-decision|request-detail\b(?!.*row)/.test(t) && !s.doIt))).toBe(false)
    expect(all.map((s) => s.key)).not.toContain('request-decide')
    // Only a Master restores, so only a Master tries it.
    expect(stepsFor(person('steward')).map((s) => s.key)).not.toContain('undo-restore')
    expect(stepsFor(person('owner')).map((s) => s.key)).toContain('undo-restore')
  })

  it('says in the welcome that the tour changes no record and that what would save is tried on a marked sample', () => {
    const welcome = all.find((s) => s.key === 'welcome')!
    expect(welcome.body).toBe('The menu holds every page your access level can use. Try each step yourself: the tour changes no record, and anything that would save is tried on a sample marked Sample.')
  })

  it('has the Settings chapter open Settings from the menu, change the look, and show the How do I…? switch', () => {
    const settings = CHAPTERS.find((c) => c.id === 'settings')!
    const [open, theme, howDoI] = settings.steps
    expect(open.doIt?.done).toBe('[role="radiogroup"][aria-label="Appearance"]')
    expect(open.target).toEqual([`${tour('side-menu')} a[href$="/settings"]`])
    expect(theme.doIt?.done).toBe(LOOK_TRIED)
    expect(theme.body).toMatch(/Press Light or Dark/)
    expect(howDoI.title).toBe('How do I…? on each page')
    expect(howDoI.stopsBefore).toBe(true)
    // In the Lite part: Lite has all three.
    expect(stepsFor(person('lite')).map((s) => s.key)).toEqual(expect.arrayContaining(['open-settings', 'theme', 'how-do-i']))
  })

  it('says truthfully that own suggestions wait too; undo points only for renames, merges and removals, restored by a Master', () => {
    const find = (key: string) => all.find((s) => s.key === key)!
    expect(find('requests').body).toMatch(/Your own suggestions wait here too, and you can approve them\.$/)
    expect(JSON.stringify(all)).not.toMatch(/take effect (without waiting|straight away)/)
    expect(find('review-changes').tip).toBe('At Advanced level your own changes wait for review too, and you can approve them yourself.')
    expect(find('lists-undo').body).toBe('Before a rename, merge or removal in these lists, a point is saved for 7 days. Open Undo history to see yours.')
    expect(find('lists-undo').tip).toBe('Adding an entry saves no point, and neither does removing a custom field. Only a Master can put a point back.')
    expect(JSON.stringify(all)).not.toMatch(/can be put back from Undo history/)
  })

  it('has Updates waiting for you pressed by the person: Pending, then the page’s own count read back, never a number written in the tour', () => {
    const step = all.find((s) => s.key === 'requests')!
    expect(step.doIt?.label).toBe('Press Pending to see what waits for a decision')
    expect(step.doIt?.done).toMatch(/\[data-queue-tools\].*\[aria-label="Show"\].*nth-of-type\(2\)\[aria-checked="true"\]/)
    expect(step.doIt?.showMe).toBeTypeOf('function')
    expect(step.doIt?.reads).toBe('[data-callout="queue-count"]')
    expect(`${step.title} ${step.body} ${step.tip ?? ''} ${step.doIt?.label}`).not.toMatch(/\d/)
  })

  it('shows a group with a look step: groups start open, so a hands-on "open it" would skip itself', () => {
    const step = all.find((s) => s.key === 'group-open')!
    expect(step.doIt).toBeUndefined()
    expect(step.stopsBefore).toBeUndefined()
    expect(step.body).toBe('Each band is a group. Its offices sit under it; press the group’s name to fold it away.')
    // The first group's band; its name (the fold button) if the band can't be found.
    expect(step.target).toEqual([`${tour('group-card')} [data-group-summary]`, tour('group-toggle')])
    // Nothing in the step's words tells the person to open it.
    expect(`${step.title} ${step.body}`).not.toMatch(/\bShow\b|open (the|a) group/i)
  })

  it('says picked columns show in each office’s open view, not on the card', () => {
    const step = all.find((s) => s.key === 'columns')!
    expect(step.body).toBe('Open Columns: it adds details such as booking delay to each office’s open view, and hides the ones you don’t need. Sort sits beside it.')
    expect(step.body).not.toMatch(/\bcard\b/)
    expect(step.target).toEqual([tour('columns')])
    // Hands-on: done once its list is open, which closes again as the tour moves on.
    expect(step.doIt?.done).toBe('[role="dialog"][aria-label="Choose what each office shows"]')
    expect(step.closeAfter).toBe(true)
  })

  it('points Places and offices at the open group body and its band, in the new words', () => {
    const step = all.find((s) => s.key === 'group-inside')!
    expect(step.title).toBe('Places and offices')
    expect(step.body).toBe('Each line is an office. Open one to see the people there. Group details opens the whole organization.')
    expect(step.phone).toMatchObject({
      body: 'Each office is a card. Open one to see the people there. Group details opens the whole organization.',
    })
    expect(step.target).toEqual([`${tour('group-card')} [data-group-body="open"]`, tour('group-card')])
    expect(step.also).toEqual([`${tour('group-card')} [data-group-summary]:has(~ [data-group-body="open"])`])
    expect(step.doIt).toBeUndefined()
  })

  it('puts the results in the view each chapter is about before pointing into it', () => {
    const chapter = (id: string) => CHAPTERS.find((c) => c.id === id)!
    // Columns and export need Every office; Groups and practices, and a
    // change to many offices, need By group.
    const cols = chapter('results').steps[0]
    expect(cols.key).toBe('show-every-office')
    // Done when its results show -- or the moment the view is pressed while
    // they are still loading, so a slow search never holds the step.
    // The radio is found inside the Show results switch itself, never any
    // other radio group near it (Cards / List).
    expect(cols.doIt?.done).toBe(
      `${tour('columns')}, ${tour('results-view')}[data-busy] [role="radiogroup"][aria-label="Show results"] [role="radio"]:nth-of-type(2)[aria-checked="true"]`,
    )
    const groups = chapter('groups').steps[0]
    expect(groups.key).toBe('show-by-group')
    expect(groups.title).toBe('Two ways to see results')
    expect(groups.doIt).toMatchObject({
      label: 'Press By group',
      done: `${tour('group-card')}, ${tour('results-view')}[data-busy] [role="radiogroup"][aria-label="Show results"] [role="radio"]:nth-of-type(1)[aria-checked="true"]`,
    })
    for (const s of [cols, groups]) {
      expect(s.target).toEqual([tour('results-view')])
      expect(s.route).toBe('/')
    }
    // Nothing after Columns and export needs Every office again; the one
    // later step that needs By group (a change to many offices) comes right
    // after its own switch back.
    const after = CHAPTERS.slice(CHAPTERS.indexOf(chapter('results')) + 1).flatMap((c) => c.steps)
    expect(after.some((s) => s.target?.includes(tour('columns')))).toBe(false)
    const keys = after.map((s) => s.key)
    for (const [i, s] of after.entries()) {
      if (s.target?.some((t) => t.includes('suggest-node') || t.includes('group-card'))) expect(keys[i - 1], s.key).toBe('show-by-group-again')
    }
  })

  it('points at small things where a big one leaves the note no room at 1024 wide', () => {
    const find = (key: string) => all.find((s) => s.key === key)!
    // Open an office: the name the step says to press, not the whole card.
    expect(find('open-record').target).toEqual([tour('office-open'), tour('finder')])
    expect(find('open-record-again').target).toEqual([tour('office-open'), tour('finder')])
    // The first request with the count line, and the newest decision -- not the lists.
    expect(find('requests').target?.[0]).toBe('[data-callout="queue-count"]')
    // With the view control the step presses.
    expect(find('requests').also).toEqual(['[data-queue-tools]', `${tour('request-list')} > ul > li:first-child`])
    // The newest decision's Show details, with its card -- not the list.
    expect(find('history-open').target).toEqual([
      `${tour('history-list')} > li:first-child button[aria-expanded]`, `${tour('history-list')} > li:first-child`,
    ])
    // Places and offices: what the group opened, not the whole card.
    expect(find('group-inside').target?.[0]).toBe(`${tour('group-card')} [data-group-body="open"]`)
  })

  it('never leaves Mark verified pointing at nothing: the button itself, on a record Show me picks because it is due', () => {
    const step = all.find((s) => s.key === 'mark-verified')!
    // No fallback to the row -- a record with no check due skips the step.
    expect(step.target).toEqual([tour('mark-verified')])
    expect(step.body).toMatch(/nobody has checked, and as Re‑verify after 90 days/)
    expect(step.stopsBefore).toBe(true)
    // The step before says which office to open, and its own tip still helps on an empty search.
    const open = all.find((s) => s.key === 'open-record-again')!
    expect(open.body).toMatch(/Last checked reads Not yet/)
    expect(open.tip).toBe('No results yet? Pick a specialty first.')
    // My notes moved to the record step.
    expect(step.tip).toMatch(/My notes/)
  })

  it('opens on the menu: the welcome points at every page the person can use', () => {
    const welcome = all[0]
    expect(welcome.key).toBe('welcome')
    expect(welcome.target).toEqual([tour('side-menu')])
    expect(welcome.tip).toMatch(/Pause \(or Esc\)/)
  })

  it('has unique step keys', () => {
    const keys = all.map((s) => s.key)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('tour on a phone', () => {
  const all = chaptersFor(person('owner'))
  const phoneSteps = forScreen(all, true).flatMap((c) => c.steps)
  const find = (key: string) => phoneSteps.find((s) => s.key === key)

  it('leaves the chapters as they are on a wider screen', () => {
    expect(forScreen(all, false)).toBe(all)
  })

  it('says Ctrl K only where there is a keyboard: the account step’s tip, replaced on a phone', () => {
    const desk = all.flatMap((c) => c.steps).find((s) => s.key === 'account-menu')
    expect(desk?.tip).toMatch(/Ctrl K/)
    expect(phoneSteps.some((s) => /Ctrl K/.test(`${s.body} ${s.tip ?? ''}`))).toBe(false)
    expect(find('account-menu')?.tip).toMatch(/signs you out/)
  })

  it('lights only the picker’s search box and first rows on Pick one, so the sheet covers none of it', () => {
    expect(find('pick-specialty')?.also).toEqual([
      `${tour('filter-specialty')} [role="dialog"] input`,
      `${tour('filter-specialty')} [role="dialog"] [role="group"] > button:nth-of-type(3)`,
    ])
    expect(find('pick-specialty')?.title).toBe('Pick one')
    // Done the moment a specialty is chosen, never when the results have
    // loaded: a live search can take seconds.
    expect(find('pick-specialty')?.doIt?.done).toBe(`${tour('filter-specialty')}[data-set]`)
  })

  it('lights the Tickets tab for Ask or report on a phone, which has no Ask or report button', () => {
    for (const level of ['lite', 'owner'] as const) {
      const step = forScreen(chaptersFor(person(level)), true).flatMap((c) => c.steps).find((s) => s.key === 'ask-or-report')
      expect(step?.target).toEqual([`${tour('side-menu')} a[href$="/tickets"]`])
      expect(step?.body).toMatch(/Tickets tab/)
      // The bell is at the other end of a phone: not held in the same cut-out.
      expect(step?.also).toEqual([])
      // Hands-on there too: open Tickets.
      expect(step?.doIt?.label).toBe('Open Tickets')
    }
    // Wider screens keep the top bar's button, the bell, and the form once open.
    const desk = all.flatMap((c) => c.steps).find((s) => s.key === 'ask-or-report')
    expect(desk?.target).toEqual([tour('ask-or-report')])
    expect(desk?.also).toEqual([tour('bell'), '.drawer[role="dialog"]'])
    expect(desk?.doIt?.done).toBe(`${tour('ask-or-report')}[aria-expanded="true"]`)
    expect(desk?.closeAfter).toBe(true)
  })

  it('carries When results look wrong as the tip of Narrow it down, at a desk only', () => {
    const step = stepsFor(person('lite')).find((s) => s.key === 'chips')
    expect(step?.target).toEqual([tour('filter-chips')])
    expect(step?.tip).toMatch(/One filter too many/)
    // On a phone the note drops it, as Pick one does,
    // so it sits clear of the cards below.
    const onPhone = forScreen(chaptersFor(person('lite')), true).flatMap((c) => c.steps).find((s) => s.key === 'chips')
    expect(onPhone?.body).toBe(step?.body)
    expect(onPhone?.tip).toBeUndefined()
    expect(find('pick-specialty')?.tip).toBeUndefined()
  })
})

describe('tour progress (ui_prefs.tour)', () => {
  it('is required by default', () => {
    expect(TOUR_MODE).toBe('required')
  })

  it('reads a missing or odd value as nothing saved', () => {
    expect(readTourPref(null)).toEqual({})
    expect(readTourPref({ search_group_by: 'practice' })).toEqual({})
  })

  it('starts for a new person, at the beginning', () => {
    expect(tourStart(person('lite'), {})).toEqual({ autoStart: true, chapter: null })
  })

  it('does not start for someone who finished it, or dismissed the old walkthrough and never began this one', () => {
    expect(tourStart(person('lite'), { finished_at: '2026-09-20T10:00:00Z' }).autoStart).toBe(false)
    expect(tourStart(person('lite', 'lite', { tutorial_dismissed_at: '2026-02-01T00:00:00Z' }), {}).autoStart).toBe(false)
  })

  it('comes back at the next sign-in after a pause, at the paused chapter', () => {
    const pref = { chapter: 'record', paused_at: '2026-09-20T10:00:00Z' }
    expect(tourStart(person('lite'), pref, { signedInAt: '2026-09-21T08:00:00Z' })).toEqual({ autoStart: true, chapter: 'record' })
  })

  it('stays away for the rest of the sign-in it was paused in', () => {
    const pref = { chapter: 'record', paused_at: '2026-09-21T09:00:00Z' }
    expect(tourStart(person('lite'), pref, { signedInAt: '2026-09-21T08:00:00Z' }).autoStart).toBe(false)
  })

  it('resumes someone part-way through even after the old flag was set', () => {
    const p = person('staff', 'staff', { tutorial_dismissed_at: '2026-09-21T09:00:00Z' })
    expect(tourStart(p, { chapter: 'maintain' })).toEqual({ autoStart: true, chapter: 'maintain' })
  })

  it('starts from the top when the saved chapter is not one this level has', () => {
    expect(tourStart(person('lite'), { chapter: 'review' })).toEqual({ autoStart: true, chapter: null })
  })

  it('resumes an old chapter id at the chapter that does its job now; an id with no row at Getting around', () => {
    expect(tourStart(person('owner'), { chapter: 'master' })).toEqual({ autoStart: true, chapter: 'dashboard' })
    expect(tourStart(person('staff'), { chapter: 'team' })).toEqual({ autoStart: true, chapter: 'help' })
    expect(tourStart(person('lite'), { chapter: 'no-such-chapter' })).toEqual({ autoStart: true, chapter: 'start' })
    // A pause at an old id comes back at the mapped chapter.
    expect(tourStart(person('owner'), { chapter: 'master', paused_at: '2026-09-20T10:00:00Z' }, { signedInAt: '2026-09-21T08:00:00Z' }))
      .toEqual({ autoStart: true, chapter: 'dashboard' })
  })

  it('counts the old tour’s finish: finished_at at an old chapter never brings the tour back', () => {
    for (const chapter of ['settings', 'master', 'team', 'gone']) {
      expect(tourStart(person('owner'), { chapter, finished_at: '2026-09-29T10:00:00Z' }).autoStart, chapter).toBe(false)
    }
  })
})

describe('the old-chapter-id table and the five states', () => {
  /** Every chapter id any earlier tour saved. */
  const EVERY_OLD_ID = [
    'start', 'search', 'results', 'saved', 'groups', 'record', 'maintain', 'add', 'help', 'team', 'review', 'lists',
    'history', 'analytics', 'master', 'settings',
  ]

  it('maps every old id to a chapter of this tour', () => {
    expect(Object.keys(OLD_CHAPTER_IDS).sort()).toEqual([...EVERY_OLD_ID].sort())
    const now = new Set(CHAPTERS.map((c) => c.id))
    for (const id of EVERY_OLD_ID) expect(now.has(OLD_CHAPTER_IDS[id]), id).toBe(true)
    expect(OLD_CHAPTER_IDS.master).toBe('dashboard')
    expect(OLD_CHAPTER_IDS.team).toBe('help')
  })

  it('reads a current id as itself, an old one through the table, and one with no row as Getting around', () => {
    for (const c of CHAPTERS) expect(tourChapterOf(c.id)).toBe(c.id)
    expect(tourChapterOf('master')).toBe('dashboard')
    expect(tourChapterOf('whatever-it-was')).toBe('start')
    expect(tourChapterOf('')).toBe('start')
  })

  it('builds each save on the saved value and keeps finished for good', () => {
    const now = '2026-09-28T12:00:00Z'
    expect(nextTourPref({}, { kind: 'chapter', chapter: 'search' }, now)).toEqual({ chapter: 'search', paused_at: null })
    expect(nextTourPref({ chapter: 'search' }, { kind: 'pause', chapter: 'saved' }, now)).toEqual({ chapter: 'saved', paused_at: now })
    expect(nextTourPref({ chapter: 'saved', paused_at: now }, { kind: 'finish' }, now)).toEqual({ chapter: null, paused_at: null, finished_at: now })
  })

  it('marks a skip in the skippable mode', () => {
    expect(nextTourPref({}, { kind: 'finish', skipped: true }, 'x')).toEqual({ chapter: null, paused_at: null, finished_at: 'x', skipped: true })
  })
})

/*
 * Show me against the compact results. The minimal DOM
 * the steps need, with the app's real SegmentedControl for both switches:
 * Show results inside `results-view`, and Cards / List (`results-layout`)
 * beside it, as Search draws them.
 */
describe('Show me against the compact results', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  const showMeOf = (key: string) => CHAPTERS.flatMap((c) => c.steps).find((s) => s.key === key)!.doIt!

  /** Search's result line: both switches; Every office draws Columns, By group a group. */
  function ResultsLine({ layoutInside }: { layoutInside: boolean }) {
    const [view, setView] = useState('group')
    const [layout, setLayout] = useState('cards')
    const layoutControl = createElement(
      'div', { 'data-tour': 'results-layout', key: 'layout' },
      createElement(SegmentedControl, {
        ariaLabel: 'Layout',
        options: [{ value: 'cards', label: 'Cards' }, { value: 'list', label: 'List' }],
        value: layout,
        onChange: setLayout,
      }),
    )
    const showResults = createElement(
      'div', { 'data-tour': 'results-view', key: 'view' },
      // The worst case: a second radio group inside results-view, first in the page.
      layoutInside ? layoutControl : null,
      createElement('span', null, 'Show results'),
      createElement(SegmentedControl, {
        ariaLabel: 'Show results',
        options: [{ value: 'group', label: 'By group' }, { value: 'office', label: 'Every office' }],
        value: view,
        onChange: setView,
      }),
    )
    return createElement(
      'div', null,
      showResults,
      layoutInside ? null : layoutControl,
      view === 'office'
        ? createElement('div', { 'data-tour': 'columns', key: 'cols' })
        : createElement('div', { 'data-tour': 'group-card', key: 'grp' }),
    )
  }

  const radio = (group: string, name: string) =>
    document.querySelector(`[role="radiogroup"][aria-label="${group}"]`)!
      .querySelector<HTMLElement>(`[role="radio"]:nth-of-type(${name === 'By group' || name === 'Cards' ? 1 : 2})`)!

  for (const layoutInside of [false, true]) {
    it(`"Press Every office" ends in Every office with Cards / List on the page${layoutInside ? ', even with Cards / List inside results-view' : ''}`, async () => {
      render(createElement(ResultsLine, { layoutInside }))
      expect(document.querySelector(tour('results-layout'))).not.toBeNull()
      const { showMe, done } = showMeOf('show-every-office')
      await act(async () => { await showMe!() })
      expect(radio('Show results', 'Every office')).toHaveTextContent('Every office')
      expect(radio('Show results', 'Every office').getAttribute('aria-checked')).toBe('true')
      expect(radio('Show results', 'By group').getAttribute('aria-checked')).toBe('false')
      // List was never pressed: the layout stays at Cards.
      expect(radio('Layout', 'List').getAttribute('aria-checked')).toBe('false')
      expect(radio('Layout', 'Cards').getAttribute('aria-checked')).toBe('true')
      expect(document.querySelector(tour('columns'))).not.toBeNull()
      // And the step counts as done.
      expect(document.querySelector(done)).not.toBeNull()

      // Back to By group the same way, still never touching the layout.
      await act(async () => { await showMeOf('show-by-group').showMe!() })
      expect(radio('Show results', 'By group').getAttribute('aria-checked')).toBe('true')
      expect(radio('Layout', 'Cards').getAttribute('aria-checked')).toBe('true')
      expect(document.querySelector(showMeOf('show-by-group').done)).not.toBeNull()
    })
  }

  /** A group box as CompactGroups draws it: band with the fold button, then the body. */
  function addGroup(expanded: boolean, withOffice: boolean) {
    const box = document.createElement('div')
    box.dataset.tour = 'group-card'
    const band = document.createElement('div')
    band.setAttribute('data-group-summary', '')
    const toggle = document.createElement('button')
    toggle.dataset.tour = 'group-toggle'
    toggle.setAttribute('aria-expanded', String(expanded))
    band.appendChild(toggle)
    const body = document.createElement('div')
    body.dataset.groupBody = expanded ? 'open' : 'shut'
    box.append(band, body)
    document.body.appendChild(box)
    const addOffice = () => {
      const link = document.createElement('button')
      link.dataset.tour = 'office-open'
      body.appendChild(link)
      return link
    }
    const office = withOffice ? addOffice() : null
    return { toggle, body, office, addOffice }
  }

  const openFirstOffice = () => showMeOf('open-record').showMe!()

  it('opens an office by its name and leaves an open group open', async () => {
    const g = addGroup(true, true)
    const folds = vi.fn()
    const opens = vi.fn()
    g.toggle.addEventListener('click', folds)
    g.office!.addEventListener('click', opens)
    await openFirstOffice()
    expect(folds).not.toHaveBeenCalled()
    expect(opens).toHaveBeenCalledTimes(1)
  })

  it('presses the group’s name only when no office is on the page and the first group is shut', async () => {
    const g = addGroup(false, false)
    const opens = vi.fn()
    g.toggle.addEventListener('click', () => {
      g.toggle.setAttribute('aria-expanded', 'true')
      g.body.dataset.groupBody = 'open'
      g.addOffice().addEventListener('click', opens)
    })
    const folds = vi.spyOn(g.toggle, 'click')
    await openFirstOffice()
    expect(folds).toHaveBeenCalledTimes(1)
    expect(opens).toHaveBeenCalledTimes(1)
  })

  it('never folds an open first group while it waits for an office to turn up', async () => {
    const g = addGroup(true, false)
    const folds = vi.fn()
    g.toggle.addEventListener('click', folds)
    const opens = vi.fn()
    window.setTimeout(() => g.addOffice().addEventListener('click', opens), 50)
    await openFirstOffice()
    expect(folds).not.toHaveBeenCalled()
    expect(opens).toHaveBeenCalledTimes(1)
  })

  /** The open Specialty list. Its counts show only while no specialty is chosen. */
  function specialtyList(names: [string, number][], chosen?: string) {
    const list = document.createElement('div')
    list.setAttribute('role', 'dialog')
    const field = document.createElement('div')
    field.dataset.tour = 'filter-specialty'
    field.append(list)
    document.body.append(field)
    const state = { chosen }
    const draw = (rows: number) => {
      list.replaceChildren(...names.slice(0, rows).map(([name, n]) => {
        const row = document.createElement('button')
        row.setAttribute('aria-pressed', String(name === state.chosen))
        row.append(Object.assign(document.createElement('span'), { textContent: name }))
        if (!state.chosen) row.append(Object.assign(document.createElement('span'), { textContent: String(n) }))
        row.addEventListener('click', () => {
          state.chosen = state.chosen === name ? undefined : name
          draw(names.length)
        })
        return row
      }))
    }
    return { state, draw }
  }

  it('picks the specialty with the most offices from the whole list, which draws a few rows at a time', async () => {
    const { state, draw } = specialtyList([['Acupuncture', 4], ['Cardiology', 9], ['Physical Therapy', 12]])
    draw(2)
    requestAnimationFrame(() => draw(3))
    await showMeOf('pick-specialty').showMe!()
    expect(state.chosen).toBe('Physical Therapy')
  })

  it('takes the chosen specialty off first, so the counts it goes by are there', async () => {
    const { state, draw } = specialtyList([['Acupuncture', 4], ['Cardiology', 9], ['Family Medicine', 7]], 'Family Medicine')
    draw(3)
    await showMeOf('pick-specialty').showMe!()
    expect(state.chosen).toBe('Cardiology')
  })
})

describe('the tour on a wide screen', () => {
  it('leaves out Open a ticket at 1024 and up, where the first ticket is open beside the list, and keeps it narrower', () => {
    const all = chaptersFor(person('owner'))
    const keys = (chapters: typeof all) => chapters.flatMap((c) => c.steps.map((s) => s.key))
    expect(keys(forScreen(all, false, true))).not.toContain('ticket-open')
    expect(keys(forScreen(all, false, true))).toContain('ticket-reply')
    expect(keys(forScreen(all, false))).toContain('ticket-open')
    expect(keys(forScreen(all, true))).toContain('ticket-open')
  })
})
