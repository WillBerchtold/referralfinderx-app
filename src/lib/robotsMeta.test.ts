// Only the sign-in page at `/sign-in` is indexable; every other route carries a robots noindex tag.
import { afterEach, describe, expect, it } from 'vitest'
import { applyRobotsMeta } from './robotsMeta'

const tags = () => Array.from(document.head.querySelectorAll<HTMLMetaElement>('meta[name="robots"]'))

afterEach(() => tags().forEach((t) => t.remove()))

describe('applyRobotsMeta', () => {
  it.each(['/sign-in'])('leaves the sign-in page at %s indexable', (path) => {
    applyRobotsMeta(path)
    expect(tags()).toEqual([])
  })

  it.each(['/', '/offices/1', '/requests', '/settings', '/tickets', '/docs', '/abc123/search', '/index.html', '/sign-in/extra'])(
    'marks %s noindex',
    (path) => {
      applyRobotsMeta(path)
      expect(tags().map((t) => t.content)).toEqual(['noindex'])
    },
  )

  it('adds the tag once, however often it runs', () => {
    applyRobotsMeta('/settings')
    applyRobotsMeta('/settings')
    expect(tags()).toHaveLength(1)
  })

  it.each(['/sign-in'])('removes its own tag on %s again', (path) => {
    applyRobotsMeta('/settings')
    applyRobotsMeta(path)
    expect(tags()).toEqual([])
  })
})
