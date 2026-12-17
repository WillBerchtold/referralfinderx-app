/**
 * Side-effect module: imported by `main.tsx` straight after the card capture,
 * so a setup link's token or an implicit-grant `#access_token` is out of the
 * address bar before the router or either Supabase client is evaluated. See
 * `authFragment.ts`.
 */
import { captureAuthFragment, watchForPastedLink } from './authFragment'

captureAuthFragment()
watchForPastedLink()
