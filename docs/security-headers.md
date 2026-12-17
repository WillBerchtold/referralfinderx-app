# Security headers

`npm run build` ends by writing `dist/_headers`, the security headers for the built app. Cloudflare Pages, Cloudflare Workers static assets and Netlify read this file as it is. On another host, copy the same headers into its config. The Docker image (`deploy/docker/Dockerfile`) does that for Caddy: `scripts/headers-to-caddy.mjs` turns the file into a Caddy snippet at build time, so the served headers are the ones the build wrote.

The script is `scripts/security-headers.mjs`. It reads the hosts from the variables the app is built with, so the policy always matches the bundle.

| Variable | What it allows | Default |
| --- | --- | --- |
| `VITE_API_URL` | The API, in `connect-src` | `http://localhost:8000` |
| `VITE_SUPABASE_URL` | The sign-in service, over `https` and `wss` | `http://localhost:54321` |
| `VITE_TURNSTILE_SITE_KEY` | When set, the Turnstile captcha's script and frame | not set: no captcha |
| `VITE_MAP_TILES_URL` | The map's tile file, in `connect-src`, when it is on another origin. A path on the app's own site adds nothing. | not set: no basemap |
| `CSP_CONNECT_EXTRA` | Extra origins for `connect-src`, separated by spaces | none |

Each host is pinned to its exact origin. A wildcard such as `https://*.example.org` stops the build.

## What the policy does

- **Scripts:** only the app's own files, plus the inline boot script by its sha256 hash. Never `'unsafe-inline'` or `'unsafe-eval'`.
- **Styles:** stylesheets from the app only. Style attributes are allowed (`style-src-attr 'unsafe-inline'`) because React sets positions and durations that way; a style attribute cannot run script.
- **The map:** `worker-src 'self'` for the map's drawing worker, served from `/assets/` (never a `blob:` worker), and `img-src 'self' data: blob:` for the images the map makes in the page.
- **Locked down:** no plugins, no framing by other sites, no `<base>` changes, and forms post only to the app.
- **Other headers:** HSTS for one year (without `preload`), `nosniff`, `DENY` framing, a strict referrer, no camera, microphone or location, and same-origin opener.
- **Search engines:** `noindex` on every path except `/sign-in`. `src/lib/robotsMeta.ts` says the same thing in the page.
- **Caching:** files under `/assets/` have a content hash in their names, so they are cached for a year.

## Commands

```sh
# Print the policy for the current variables, without writing anything
node scripts/security-headers.mjs --print

# Write the headers for an existing build
VITE_API_URL=https://api.example.org VITE_SUPABASE_URL=https://auth.example.org npm run headers

# Run the script's tests
node --test scripts/security-headers.node-test.mjs
```

Change a header by editing the script, not `dist/_headers`. The next build writes the file again.
