import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_SETTINGS, STORAGE_KEY, migrateStoredSettings } from './settingsStorage'
import { PREFERS_LIGHT_QUERY, resolveAppearance } from './themes'
import { SettingsContext, useSettings, type Settings } from './useSettings'

// Re-exported (rather than updating every import) because several pages --
// out of scope for this change -- import `useSettings` from this file. The hook and its context now live in ./useSettings, which
// exports nothing but non-component values, satisfying fast refresh there.
// oxlint-disable-next-line react/only-export-components -- pass-through re-export; real definition lives in ./useSettings, kept here so out-of-scope page importers keep working
export { useSettings }

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return migrateStoredSettings(JSON.parse(raw))
  } catch {
    /* corrupt or unavailable storage -- fall back to defaults */
  }
  return DEFAULT_SETTINGS
}

/**
 * Whether the OS asks for light, kept current as it changes. False where
 * matchMedia is missing (jsdom), which resolves `system` to dark -- the
 * shipped default, and what the boot script does in the same case.
 */
function usePrefersLight(): boolean {
  const [prefersLight, setPrefersLight] = useState(
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(PREFERS_LIGHT_QUERY).matches,
  )

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(PREFERS_LIGHT_QUERY)
    const onChange = (e: MediaQueryListEvent) => setPrefersLight(e.matches)
    // oxlint-disable-next-line react/set-state-in-effect -- sync the current value before subscribing, so it isn't stale between mount and the listener attaching
    setPrefersLight(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return prefersLight
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(load)
  const prefersLight = usePrefersLight()
  const theme = resolveAppearance(settings.appearance, prefersLight)
  const painted = useRef(false)

  /**
   * Theme tokens are static CSS keyed off these attributes (see index.css).
   * The boot script in index.html sets the same attributes before first paint
   * -- this keeps them in step afterwards. useLayoutEffect so a change commits
   * before the browser paints the new tree.
   *
   * An appearance switch re-skins in place, with no app-wide fade: the
   * `theme-switching` class turns every colour transition off for the frame
   * that paints the new theme, and comes off on the next, so the page changes
   * mode at once rather than as a hundred controls cross-fading together.
   */
  useLayoutEffect(() => {
    const root = document.documentElement
    const switching = painted.current && root.dataset.theme !== theme
    if (switching) root.classList.add('theme-switching')
    root.dataset.theme = theme
    root.dataset.density = settings.density
    root.style.fontSize = `${settings.zoom}%`
    document.body.style.fontWeight = settings.fontBold ? '600' : '400'
    // The retired font picker wrote these; a browser that still carries them
    // from before the swap sheds them here, once.
    delete root.dataset.fontClass
    root.style.removeProperty('--font-user')
    painted.current = true
    if (switching) {
      const release = () => root.classList.remove('theme-switching')
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(release))
      else release()
    }
  }, [theme, settings.density, settings.zoom, settings.fontBold])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
    } catch {
      /* private mode or quota -- the choice still applies for this session */
    }
  }, [settings])

  const update = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }))

  return <SettingsContext.Provider value={{ ...settings, theme, update }}>{children}</SettingsContext.Provider>
}
