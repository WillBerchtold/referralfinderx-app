import { describe, expect, it } from 'vitest'
import manifestJson from './docsBundle/manifest.json'
import bodiesJson from './docsBundle/bodies.json'
import {
  DOC_LEVEL_RANK,
  DOC_LEVEL_ROLE,
  docColumns,
  docOpensAsAid,
  docShelfOptions,
  docGroups,
  docIsChecked,
  docLevelFor,
  docReadableBy,
  docShelfGroups,
  docsOnShelf,
  docsOpenableFrom,
  docsReadableBy,
  docsWhatsNewLink,
  imageScale,
  type DocBodies,
  type DocBlock,
  type DocEntry,
  type DocsManifest,
} from './docs'

/**
 * What the Guides page and a "How do I…?" list may show: only job aids whose text has passed the
 * claim check, at or below the reader's level. Old chapters and the reference
 * entries keep their rows so the tour's coverage test finds them, and are
 * never listed.
 */

const entry = (id: string, kind: DocEntry['kind'], minLevel: DocEntry['minLevel'], checked?: boolean): DocEntry => ({
  id, kind, title: `Title of ${id}`, answers: `About ${id}`, minLevel, updated: false, to: `/docs/${id}`, ...(checked === undefined ? {} : { checked }),
})

const ENTRIES: DocEntry[] = [
  entry('lite-ready', 'jobaid', 'lite', true),
  entry('lite-rewriting', 'jobaid', 'lite', false),
  entry('lite-no-flag', 'jobaid', 'lite'),
  entry('basic-ready', 'jobaid', 'basic', true),
  entry('advanced-ready', 'jobaid', 'advanced', true),
  entry('master-ready', 'jobaid', 'master', true),
  entry('ch-4', 'chapter', 'basic', false),
  entry('ap-a', 'reference', 'lite', false),
]
const MANIFEST: DocsManifest = {
  bundleVersion: 1, edition: '1.4', whatsNew: { lines: ['A', 'B'], link: null }, entries: ENTRIES,
}
const ids = (rows: DocEntry[]) => rows.map((e) => e.id)

describe('the shelf lists checked job aids only', () => {
  it('drops an aid that is being rewritten, an aid with no flag, every chapter and every reference entry', () => {
    expect(ids(docsOnShelf(ENTRIES, 'advanced'))).toEqual(['lite-ready', 'basic-ready', 'advanced-ready'])
  })

  it('reads a missing flag as not checked', () => {
    expect(docIsChecked(entry('x', 'jobaid', 'lite'))).toBe(false)
    expect(docIsChecked(entry('x', 'jobaid', 'lite', false))).toBe(false)
    expect(docIsChecked(entry('x', 'jobaid', 'lite', true))).toBe(true)
  })

  it('keeps the level filter: Lite is never shown a Basic aid, Basic never an Advanced one', () => {
    expect(ids(docsOnShelf(ENTRIES, 'lite'))).toEqual(['lite-ready'])
    expect(ids(docsOnShelf(ENTRIES, 'basic'))).toEqual(['lite-ready', 'basic-ready'])
    expect(ids(docsOnShelf(ENTRIES, 'advanced'))).toEqual(['lite-ready', 'basic-ready', 'advanced-ready'])
    expect(ids(docsOnShelf(ENTRIES, 'master'))).toEqual(['lite-ready', 'basic-ready', 'advanced-ready', 'master-ready'])
  })

  it('makes one group, the job aids, and leaves the others absent rather than empty', () => {
    const groups = docShelfGroups(ENTRIES, 'basic')
    expect(groups.map((g) => g.kind)).toEqual(['jobaid'])
    expect(ids(groups[0].entries)).toEqual(['lite-ready', 'basic-ready'])
  })

  it('makes no group at all when nothing is checked yet', () => {
    const none = ENTRIES.map((e) => ({ ...e, checked: false }))
    expect(docShelfGroups(none, 'master')).toEqual([])
    expect(docColumns(docShelfGroups(none, 'master'))).toEqual([[], []])
  })

  it('leaves docGroups and docsReadableBy as they were: every readable row, checked or not', () => {
    expect(ids(docsReadableBy(ENTRIES, 'lite'))).toEqual(['lite-ready', 'lite-rewriting', 'lite-no-flag', 'ap-a'])
    expect(docGroups(ENTRIES, 'lite').map((g) => g.kind)).toEqual(['jobaid', 'reference'])
    expect(docGroups(ENTRIES, 'basic').map((g) => g.kind)).toEqual(['jobaid', 'chapter', 'reference'])
  })
})

describe('Master is a real aid level', () => {
  it('orders the levels Lite, Basic, Advanced, Master', () => {
    const order = (Object.keys(DOC_LEVEL_RANK) as (keyof typeof DOC_LEVEL_RANK)[]).sort((a, b) => DOC_LEVEL_RANK[a] - DOC_LEVEL_RANK[b])
    expect(order).toEqual(['lite', 'basic', 'advanced', 'master'])
    expect(DOC_LEVEL_ROLE.master).toBe('owner')
  })

  it('puts a Master aid on the Master shelf and on no shelf below it', () => {
    for (const level of ['lite', 'basic', 'advanced'] as const) {
      expect(ids(docsOnShelf(ENTRIES, level)), level).not.toContain('master-ready')
      expect(docShelfOptions(MANIFEST, level).map((o) => o.id), level).not.toContain('master-ready')
      expect(ids(docsOpenableFrom(MANIFEST, ['master-ready'], level)), level).toEqual([])
    }
    expect(ids(docsOnShelf(ENTRIES, 'master'))).toContain('master-ready')
    expect(ids(docsOpenableFrom(MANIFEST, ['master-ready'], 'master'))).toEqual(['master-ready'])
  })
})

describe('what opens as an aid, and what shows the pointer', () => {
  it('opens a checked job aid, and nothing else', () => {
    expect(docOpensAsAid(entry('a', 'jobaid', 'lite', true))).toBe(true)
    expect(docOpensAsAid(entry('a', 'jobaid', 'lite', false))).toBe(false)
    expect(docOpensAsAid(entry('a', 'jobaid', 'lite'))).toBe(false)
    // A chapter or a reference row is never an aid, even if a bad bundle marked it.
    expect(docOpensAsAid(entry('c', 'chapter', 'basic', true))).toBe(false)
    expect(docOpensAsAid(entry('r', 'reference', 'lite', true))).toBe(false)
  })
})

describe("Go to a page's GUIDES rows", () => {
  it('are the shelf: checked aids at or below the level, each with its address', () => {
    expect(docShelfOptions(MANIFEST, 'basic')).toEqual([
      { id: 'lite-ready', label: 'Title of lite-ready', meta: 'Job aid', to: '/docs/lite-ready' },
      { id: 'basic-ready', label: 'Title of basic-ready', meta: 'Job aid', to: '/docs/basic-ready' },
    ])
    expect(docShelfOptions(MANIFEST, 'master').map((o) => o.id)).toEqual(['lite-ready', 'basic-ready', 'advanced-ready', 'master-ready'])
  })
})

describe('a "How do I…?" list opens only what the reader may open', () => {
  it('returns the checked aids among the ids, in the order given', () => {
    expect(ids(docsOpenableFrom(MANIFEST, ['basic-ready', 'lite-ready'], 'basic'))).toEqual(['basic-ready', 'lite-ready'])
  })

  it('never offers a higher level its own aid: a Lite reader is not shown a Basic title', () => {
    expect(ids(docsOpenableFrom(MANIFEST, ['lite-ready', 'basic-ready', 'advanced-ready'], 'lite'))).toEqual(['lite-ready'])
  })

  it('skips an aid being rewritten, a chapter, a reference entry and an id nobody has heard of', () => {
    expect(docsOpenableFrom(MANIFEST, ['lite-rewriting', 'ch-4', 'ap-a', 'nope'], 'master')).toEqual([])
  })
})

describe('the level a role reads at', () => {
  it('maps each role, and reads an unknown one as the least-privileged', () => {
    expect(docLevelFor('lite')).toBe('lite')
    expect(docLevelFor('staff')).toBe('basic')
    expect(docLevelFor('steward')).toBe('advanced')
    expect(docLevelFor('owner')).toBe('master')
    expect(docLevelFor(null)).toBe('lite')
    expect(docLevelFor(undefined)).toBe('lite')
  })

  it('compares a row against a level', () => {
    expect(docReadableBy(entry('b', 'jobaid', 'basic'), 'lite')).toBe(false)
    expect(docReadableBy(entry('b', 'jobaid', 'basic'), 'basic')).toBe(true)
    expect(docReadableBy(entry('b', 'jobaid', 'basic'), 'advanced')).toBe(true)
  })
})

describe("the What's new link", () => {
  it('is none, or a row this reader may open', () => {
    const linked: DocsManifest = { ...MANIFEST, whatsNew: { lines: ['A', 'B'], link: { id: 'basic-ready', title: 'T' } } }
    expect(docsWhatsNewLink(linked, 'lite')).toBeNull()
    expect(docsWhatsNewLink(linked, 'basic')).toEqual({ id: 'basic-ready', title: 'T', to: '/docs/basic-ready' })
    expect(docsWhatsNewLink(MANIFEST, 'master')).toBeNull()
  })
})

describe('the generated bundle', () => {
  const manifest = manifestJson as unknown as DocsManifest
  const bodies = bodiesJson as unknown as DocBodies

  it('has no printed page count on any row, and a checked flag on every row', () => {
    for (const row of manifest.entries) {
      expect('pages' in row, row.id).toBe(false)
      expect(typeof row.checked, row.id).toBe('boolean')
    }
  })

  it('checks only job aids', () => {
    for (const row of manifest.entries) if (row.checked) expect(row.kind, row.id).toBe('jobaid')
  })

  it('puts exactly the checked rows on the shelf', () => {
    const listed = new Set(ids(docsOnShelf(manifest.entries, 'master')))
    for (const row of manifest.entries) expect(listed.has(row.id), row.id).toBe(Boolean(row.checked))
  })

  it('carries a claim on every piece of prose, so the claim check has something to prove', () => {
    const missing: string[] = []
    const need = (id: string, where: string, claim: unknown) => { if (claim === undefined) missing.push(`${id} ${where}`) }
    for (const [id, body] of Object.entries(bodies)) {
      if (body.standfirst.length) need(id, 'standfirst', body.standfirstClaim)
      body.blocks.forEach((block: DocBlock, i) => {
        switch (block.type) {
          case 'p': case 'note': need(id, `block ${i}`, block.claim); break
          case 'list': case 'steps': block.items.forEach((_, j) => need(id, `block ${i} item ${j}`, block.claims?.[j])); break
          case 'call': block.body.forEach((_, j) => need(id, `block ${i} body ${j}`, block.claims?.[j])); break
          case 'terms': case 'guidance': block.items.forEach((it, j) => need(id, `block ${i} item ${j}`, it.claim)); break
          default: break
        }
      })
    }
    expect(missing).toEqual([])
  })

  it('carries no picture and no clip: no figure block, and no body points into the old guide media folders', () => {
    // The guides carry no pictures or clips. When guides carry pictures again, the rule this test replaced returns with them: every
    // annotated still ships at 3x, as lossless WebP, so the close-up stays sharp on a 2x screen.
    const figureBlocks: string[] = []
    for (const [id, body] of Object.entries(bodies)) {
      body.blocks.forEach((block, i) => { if (block.type === 'figure') figureBlocks.push(`${id} block ${i}`) })
    }
    expect(figureBlocks).toEqual([])
    const text = JSON.stringify(bodies)
    // The shots folder and the motion folder, written so this file does not itself name them.
    expect(text).not.toMatch(/\/docs\/(shots|motion)\//)
  })

  it('gives an entry that is not checked one sentence and nothing else', () => {
    for (const row of manifest.entries.filter((e) => !e.checked)) {
      const body = bodies[row.id]
      expect(body.blocks, row.id).toHaveLength(1)
      expect(body.blocks[0].type, row.id).toBe('p')
      expect(body.standfirst, row.id).toEqual([])
    }
  })
})

describe('the scale a picture was captured at', () => {
  it('is its own when it names one, and 2x when it does not', () => {
    expect(imageScale({ src: '/fixture-figures/a.webp', w: 300, h: 300, scale: 3 })).toBe(3)
    expect(imageScale({ src: '/fixture-figures/a.png', w: 200, h: 200 })).toBe(2)
    expect(imageScale({ src: '/fixture-figures/a.png', w: 200, h: 200, scale: 0 })).toBe(2)
  })
})
