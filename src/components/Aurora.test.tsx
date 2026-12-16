import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import BootScreen from '../ui/BootScreen'

const read = (...p: string[]) =>
  readFileSync(join(process.cwd(), 'src', ...p), 'utf8').split(String.fromCharCode(13)).join('')

/* The aurora is retired (no glow, no glass, no aurora). The component, its
   rules, its drift keyframes and the lift that kept the app above it are
   gone, and nothing mounts it. */
describe('Aurora (retired)', () => {
  it('is gone: no component, no rules, no drift, no mount', () => {
    expect(existsSync(join(process.cwd(), 'src', 'components', 'Aurora.tsx'))).toBe(false)
    const baseCss = read('styles', 'base.css').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(baseCss).not.toMatch(/\.aurora\b/)
    expect(baseCss).not.toMatch(/@keyframes drift-/)
    expect(baseCss).not.toMatch(/backdrop-filter\s*:/)
    const index = read('index.css').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(index).not.toMatch(/\.aurora\b/)
    expect(read('main.tsx')).not.toMatch(/Aurora/)
    expect(read('components', 'AppShell.tsx')).not.toMatch(/Aurora/)
  })
})

describe('BootScreen', () => {
  it('wears the same .boot classes as the pre-React screen in index.html', () => {
    const { container, getByRole } = render(<BootScreen label="Signing you in" />)
    expect(getByRole('status')).toHaveClass('boot')
    const marks = [...container.querySelectorAll('img.boot__logo')]
    expect(marks.map((img) => img.getAttribute('src'))).toEqual(['/rfx-mark.svg', '/rfx-mark-on-light.svg'])
    expect(marks.map((img) => img.getAttribute('alt'))).toEqual(['', ''])
    // The pre-React twin in index.html carries the same pair, class for class.
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')
    for (const img of marks) {
      expect(html).toContain(`<img class="${img.getAttribute('class')}" src="${img.getAttribute('src')}" alt="" />`)
    }
    expect(container.querySelector('.boot__ring')).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('.boot__title')).toHaveTextContent('Signing you in')
  })

  it('has no inline style and no px size of its own', () => {
    const src = read('ui', 'BootScreen.tsx')
    expect(src).not.toMatch(/style=\{/)
    expect(src).not.toMatch(/\d+px/)
  })

  it('ships its rules in the built stylesheet, not an inline style element', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')
    expect(html).not.toMatch(/<style[\s>]/)
    const boot = read('styles', 'boot.css')
    expect(boot).toMatch(/\.boot__ring::after \{[^}]*background: var\(--ds-color-accent\);[^}]*animation: boot-print/)
    expect(read('index.css')).toContain('@import "./styles/boot.css" layer(components);')
  })
})
