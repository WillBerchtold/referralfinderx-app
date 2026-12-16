// The Worker Cloudflare runs (wrangler.toml). The headers come from the
// demo build (npm run build:demo writes dist-demo/_headers).
import siteHeaders from '../../dist-demo/_headers'
import { createHandler } from './handler.mjs'

export default createHandler({ siteHeaders })
