import { createElement } from 'react'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AidBlocks, Figure } from '../pages/DocsReader'
import { FIXTURE_BODIES } from '../test/docsFixture'
import { figureClipSources, PHONE_CLIP_MEDIA, type DocBodies, type DocFigure } from './docs'
import { DOCS_BODIES } from './docsSource'
import { DEFAULT_SETTINGS } from './settingsStorage'
import type { ThemeKey } from './themes'
import { SettingsContext } from './useSettings'

/**
 * The guides carry no clip and no picture. These tests
 * hold the published bundle to that, and open every one of its bodies to
 * prove that nothing a reader sees is an image, a video or a figure -- so a
 * rebuilt bundle that brings a figure back, with no file behind it, fails
 * here rather than showing a broken picture.
 *
 * The phone-take tests below keep the reader's clip code honest against the
 * test fixture's own figure; the shipped guides do not reach it.
 */

describe('the guides carry no media', () => {
  it('has no figure block in any body, and so no clip', () => {
    const found: string[] = []
    for (const [id, body] of Object.entries(DOCS_BODIES)) {
      for (const block of body.blocks ?? []) if (block.type === 'figure') found.push(id)
    }
    expect(found).toEqual([])
  })

  it('opens every body without an image, a video, a figure or an empty frame', () => {
    for (const [id, body] of Object.entries(DOCS_BODIES)) {
      const { container } = render(
        createElement(SettingsContext.Provider, { value: { ...DEFAULT_SETTINGS, theme: 'dark' as ThemeKey, update: () => {} } }, createElement(AidBlocks, { body })),
      )
      expect(container.querySelectorAll('img, video, source, picture, figure, figcaption, .docs-figure'), id).toHaveLength(0)
      expect(container.textContent?.trim().length, `${id} has words`).toBeGreaterThan(0)
      cleanup()
    }
  })
})

/* ------------------------------------------------------- the phone take, shown */

/**
 * The reader's side of the phone take: under 30rem the `<video>` lists the
 * portrait file first as a `<source media>`, and the frame takes that file's
 * ratio. Planted on the fixture's clip figure; the phone numbers are a 9:16
 * master's (1080x1920).
 */
describe('a figure with a phone take', () => {
  // The desk takes of the fixture's clip figure, without a phone take, so
  // `base` stands for "a clip with no phone take".
  const found = (Object.values(FIXTURE_BODIES as unknown as DocBodies)
    .flatMap((body) => body.blocks)
    .flatMap((block) => (block.type === 'figure' ? [block.figure] : []))
    .find((figure) => figure.clip !== null))!
  const base: DocFigure = { ...found, clip: { dark: found.clip!.dark, light: found.clip!.light } }
  const withPhone: DocFigure = {
    ...base,
    callouts: [],
    clip: {
      ...base.clip!,
      phone: {
        dark: { src: '/fixture-clips/sample--phone--dark.mp4', w: 1080, h: 1920 },
        light: { src: '/fixture-clips/sample--phone--light.mp4', w: 1080, h: 1920 },
      },
    },
  }

  function stubWindow(phone: boolean) {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === PHONE_CLIP_MEDIA ? phone : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
  }

  function show(figure: DocFigure, theme: ThemeKey = 'dark') {
    return render(
      createElement(SettingsContext.Provider, { value: { ...DEFAULT_SETTINGS, theme, update: () => {} } }, createElement(Figure, { figure })),
    )
  }

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('lists the phone take first, for a window under 30rem, then the desk take, and no src attribute', () => {
    stubWindow(false)
    const { container } = show(withPhone)
    const video = container.querySelector('video')!
    expect(video.hasAttribute('src')).toBe(false)
    const sources = Array.from(video.querySelectorAll('source'))
    expect(sources.map((el) => [el.getAttribute('media'), el.getAttribute('src'), el.getAttribute('type')])).toEqual([
      [PHONE_CLIP_MEDIA, '/fixture-clips/sample--phone--dark.mp4', 'video/mp4'],
      [null, base.clip!.dark.src, 'video/mp4'],
    ])
    // A desk window: the desk take's box, the still's ratio, as before.
    expect(video).toHaveAttribute('data-take', 'desk')
    expect(video.getAttribute('width')).toBe(String(base.clip!.dark.w))
    const frame = container.querySelector('.docs-figure__frame') as HTMLElement
    expect(frame.style.aspectRatio).toBe(`${base.still.dark.w} / ${base.crop ?? base.still.dark.h}`)
  })

  it('sizes the frame to the portrait take under 30rem, so the column does not jump when it plays', () => {
    stubWindow(true)
    const { container } = show(withPhone)
    const video = container.querySelector('video')!
    expect(video).toHaveAttribute('data-take', 'phone')
    expect(video.getAttribute('width')).toBe('1080')
    expect(video.getAttribute('height')).toBe('1920')
    expect((container.querySelector('.docs-figure__frame') as HTMLElement).style.aspectRatio).toBe('1080 / 1920')
    // The still is still the poster and the print copy.
    expect(video.getAttribute('poster')).toBe(base.still.dark.src)
  })

  it('follows the theme: the light page gets the light takes', () => {
    stubWindow(true)
    const { container } = show(withPhone, 'light')
    const sources = Array.from(container.querySelectorAll('video source')).map((el) => el.getAttribute('src'))
    expect(sources).toEqual(['/fixture-clips/sample--phone--light.mp4', base.clip!.light.src])
  })

  it('keeps a clip without a phone take on its one src attribute, on a phone too', () => {
    stubWindow(true)
    const { container } = show(base)
    const video = container.querySelector('video')!
    expect(video.getAttribute('src')).toBe(base.clip!.dark.src)
    expect(video.querySelector('source')).toBeNull()
    expect(video).toHaveAttribute('data-take', 'desk')
  })

  it('names both takes through figureClipSources, and nothing for a still', () => {
    expect(figureClipSources(withPhone, 'light')).toEqual({ desk: base.clip!.light, phone: withPhone.clip!.phone!.light })
    expect(figureClipSources(base, 'dark')).toEqual({ desk: base.clip!.dark, phone: null })
    expect(figureClipSources({ ...base, clip: null }, 'dark')).toBeNull()
  })
})
