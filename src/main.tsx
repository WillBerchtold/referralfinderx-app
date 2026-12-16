// A setup link's token, or an implicit-grant `#access_token`, leaves the
// address bar here, before React.
import './auth/captureAuthFragment'
// Chromium's install prompt event is caught and held
// from here, before React, so the tour's last step can offer Install.
import './lib/installPrompt'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The design system's tokens, loaded once. src/styles/tokens.css is generated
// by the design system's build and copied here byte for byte; never edit it by
// hand. The one face (Familjen Grotesk, a self-hosted
// woff2 in public/fonts, declared in src/styles/base.css) is same-origin, so
// the production CSP's `font-src 'self'` covers it with no host added.
import './styles/tokens.css'
import './index.css'
import App from './App.tsx'
import { installHomeScreen } from './lib/homeScreen'
import { applyRobotsMeta } from './lib/robotsMeta'

// The clinic app's manifest.
installHomeScreen(window.location.pathname)
// Only the sign-in page at /sign-in may show in search results.
applyRobotsMeta(window.location.pathname)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
