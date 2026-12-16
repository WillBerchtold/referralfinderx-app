import { describe, expect, it, vi } from 'vitest'
import { notePanelWidth, panelRoom, subscribePanelRoom } from './drawerRoom'

describe('drawerRoom: the open side panels\' width for the toast', () => {
  it('keeps the widest open panel, tells its listeners on a change only, and is 0 once all close', () => {
    const a = Symbol('a')
    const b = Symbol('b')
    const heard = vi.fn()
    const off = subscribePanelRoom(heard)
    notePanelWidth(a, 560)
    notePanelWidth(b, 420)
    expect(panelRoom()).toBe(560)
    expect(heard).toHaveBeenCalledTimes(1)
    notePanelWidth(a, null)
    expect(panelRoom()).toBe(420)
    notePanelWidth(b, null)
    expect(panelRoom()).toBe(0)
    expect(heard).toHaveBeenCalledTimes(3)
    off()
  })
})
