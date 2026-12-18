import { SettingsProvider } from '../lib/SettingsProvider'
import { IconSprite } from '../ui/Icon'
import { ToastProvider } from '../ui/Toast'
import FirstBootClaim from '../ui/FirstBootClaim'
import { DemoApp } from './DemoApp'

/**
 * The public demo's root (`npm run build:demo`, Vite's `demo` mode), in
 * place of App.tsx: the demo build swaps it in (vite.plugins.ts, demoBuild),
 * so none of the sign-in, its client or the clinic app's routes are built
 * into the demo. The map page is in the first load; the other pages load on
 * their own (DemoApp.tsx).
 */
export default function DemoRoot() {
  return (
    <>
      <FirstBootClaim />
      <SettingsProvider>
        <IconSprite />
        <ToastProvider>
          <DemoApp />
        </ToastProvider>
      </SettingsProvider>
    </>
  )
}
