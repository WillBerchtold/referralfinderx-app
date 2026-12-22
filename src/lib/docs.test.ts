import { describe, expect, it } from 'vitest'
import manifestJson from './docsBundle/manifest.json'
import bodiesJson from './docsBundle/bodies.json'
import {
  bodiesForSignIn,
  DOC_LEVEL_RANK,
  DOC_LEVEL_ROLE,
  docShelfOptions,
  docLevelFor,
  docReadableBy,
  docsOnShelf,
  docsOpenableFrom,
  imageScale,
  type DocBodies,
  type DocEntry,
  type DocsManifest,
} from './docs'

/** What the Guides page and a "How do I…?" list may show: only guides at or below the reader's level. */

const entry = (id: string, minLevel: DocEntry['minLevel']): DocEntry => ({
  id, title: `Title of ${id}`, answers: `About ${id}`, minLevel, to: `/docs/${id}`,
})

const ENTRIES: DocEntry[] = [
  entry('for-lite', 'lite'),
  entry('for-basic', 'basic'),
  entry('for-advanced', 'advanced'),
  entry('for-master', 'master'),
]
const MANIFEST: DocsManifest = { bundleVersion: 1, entries: ENTRIES }
const ids = (rows: DocEntry[]) => rows.map((e) => e.id)

describe('the shelf', () => {
  it('keeps the level filter: Lite is never shown a Basic guide, Basic never an Advanced one', () => {
    expect(ids(docsOnShelf(ENTRIES, 'lite'))).toEqual(['for-lite'])
    expect(ids(docsOnShelf(ENTRIES, 'basic'))).toEqual(['for-lite', 'for-basic'])
    expect(ids(docsOnShelf(ENTRIES, 'advanced'))).toEqual(['for-lite', 'for-basic', 'for-advanced'])
    expect(ids(docsOnShelf(ENTRIES, 'master'))).toEqual(['for-lite', 'for-basic', 'for-advanced', 'for-master'])
  })
})

describe('Master is a real guide level', () => {
  it('orders the levels Lite, Basic, Advanced, Master', () => {
    const order = (Object.keys(DOC_LEVEL_RANK) as (keyof typeof DOC_LEVEL_RANK)[]).sort((a, b) => DOC_LEVEL_RANK[a] - DOC_LEVEL_RANK[b])
    expect(order).toEqual(['lite', 'basic', 'advanced', 'master'])
    expect(DOC_LEVEL_ROLE.master).toBe('owner')
  })

  it('puts a Master guide on the Master shelf and on no shelf below it', () => {
    for (const level of ['lite', 'basic', 'advanced'] as const) {
      expect(ids(docsOnShelf(ENTRIES, level)), level).not.toContain('for-master')
      expect(docShelfOptions(MANIFEST, level).map((o) => o.id), level).not.toContain('for-master')
      expect(ids(docsOpenableFrom(MANIFEST, ['for-master'], level)), level).toEqual([])
    }
    expect(ids(docsOnShelf(ENTRIES, 'master'))).toContain('for-master')
    expect(ids(docsOpenableFrom(MANIFEST, ['for-master'], 'master'))).toEqual(['for-master'])
  })
})

describe("Go to a page's GUIDES rows", () => {
  it('are the shelf: the guides at or below the level, each with its address', () => {
    expect(docShelfOptions(MANIFEST, 'basic')).toEqual([
      { id: 'for-lite', label: 'Title of for-lite', meta: 'Job aid', to: '/docs/for-lite' },
      { id: 'for-basic', label: 'Title of for-basic', meta: 'Job aid', to: '/docs/for-basic' },
    ])
    expect(docShelfOptions(MANIFEST, 'master').map((o) => o.id)).toEqual(['for-lite', 'for-basic', 'for-advanced', 'for-master'])
  })
})

describe('a "How do I…?" list opens only what the reader may open', () => {
  it('returns the guides among the ids, in the order given', () => {
    expect(ids(docsOpenableFrom(MANIFEST, ['for-basic', 'for-lite'], 'basic'))).toEqual(['for-basic', 'for-lite'])
  })

  it('never offers a higher level its own guide: a Lite reader is not shown a Basic title', () => {
    expect(ids(docsOpenableFrom(MANIFEST, ['for-lite', 'for-basic', 'for-advanced'], 'lite'))).toEqual(['for-lite'])
  })

  it('skips an id nobody has heard of', () => {
    expect(docsOpenableFrom(MANIFEST, ['nope'], 'master')).toEqual([])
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
    expect(docReadableBy(entry('b', 'basic'), 'lite')).toBe(false)
    expect(docReadableBy(entry('b', 'basic'), 'basic')).toBe(true)
    expect(docReadableBy(entry('b', 'basic'), 'advanced')).toBe(true)
  })
})

describe('a part marked for one sign-in', () => {
  it('is left out of a build with the other, whether it is a block or one term of a list', () => {
    const bodies: DocBodies = {
      one: {
        id: 'one', standfirst: ['One.'], blocks: [
          { type: 'p', text: ['both'] },
          { type: 'p', signIn: 'password', text: ['password'] },
          { type: 'p', signIn: 'organization', text: ['organization'] },
          { type: 'terms', caption: '', items: [
            { term: 'both', text: [] },
            { term: 'password', signIn: 'password', text: [] },
            { term: 'organization', signIn: 'organization', text: [] },
          ] },
        ],
      },
    }
    for (const signIn of ['password', 'organization'] as const) {
      const words = bodiesForSignIn(bodies, signIn).one.blocks
        .flatMap((block) => (block.type === 'terms' ? block.items.map((item) => item.term) : block.type === 'p' ? block.text : []))
      expect(words).toEqual(['both', signIn, 'both', signIn])
    }
  })
})

describe('the guides the app ships with', () => {
  const manifest = manifestJson as unknown as DocsManifest
  const bodies = bodiesJson as unknown as DocBodies

  it('gives every guide its words, and lists every body', () => {
    expect(Object.keys(bodies).sort()).toEqual(ids(manifest.entries).sort())
    for (const row of manifest.entries) {
      expect(bodies[row.id].blocks.length, row.id).toBeGreaterThan(0)
      expect(bodies[row.id].standfirst.length, row.id).toBeGreaterThan(0)
    }
  })

  it('carries no picture and no clip: no figure block, and no body points into the old guide media folders', () => {
    const figureBlocks: string[] = []
    for (const [id, body] of Object.entries(bodies)) {
      body.blocks.forEach((block, i) => { if (block.type === 'figure') figureBlocks.push(`${id} block ${i}`) })
    }
    expect(figureBlocks).toEqual([])
    const text = JSON.stringify(bodies)
    // The shots folder and the motion folder, written so this file does not itself name them.
    expect(text).not.toMatch(/\/docs\/(shots|motion)\//)
  })
})

describe('the scale a picture was captured at', () => {
  it('is its own when it names one, and 2x when it does not', () => {
    expect(imageScale({ src: '/fixture-figures/a.webp', w: 300, h: 300, scale: 3 })).toBe(3)
    expect(imageScale({ src: '/fixture-figures/a.png', w: 200, h: 200 })).toBe(2)
    expect(imageScale({ src: '/fixture-figures/a.png', w: 200, h: 200, scale: 0 })).toBe(2)
  })
})
