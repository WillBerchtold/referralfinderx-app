# The public demo on Cloudflare

One Worker serves the demo: the built site (`dist-demo/`) and the map file,
both on the same address. The map file lives in one storage bucket (R2) and
is read at `/map/us.pmtiles` with byte ranges; nothing else in the bucket can
be read. Every answer carries the app's security headers. Only GET and HEAD
are answered.

No account detail belongs in this repository: `wrangler.toml` holds
placeholders (`REPLACE_…`), and the account is chosen with environment
variables when deploying.

## Try it on this computer first

```sh
VITE_APP_ORIGIN=http://localhost:8788 VITE_CONTACT_EMAIL=help@example.org npm run build:demo
npm run demo:serve                        # the sample map of Milwaukee
DEMO_MAP_FILE=/path/to/us.pmtiles npm run demo:serve
```

Open <http://localhost:8788>. This runs the same Worker code (`handler.mjs`)
against the files on disk; the map file is read in place, never copied.

## Deploy

1. Build, with the address the demo will have and a mailbox someone reads:
   `VITE_APP_ORIGIN=https://demo.example.org VITE_CONTACT_EMAIL=help@example.org npm run build:demo`.
   The first goes into the link-preview tags, the second into the loading
   screen's help line. Without both, the build stops.
2. Create a bucket and upload the map file under a dated name, for example
   `us50-20261216.pmtiles`. A new map is a new object: upload it under a new
   name, then change `MAP_KEY`. Never overwrite the object the site is serving.
3. In `wrangler.toml`, replace `REPLACE_WORKER_NAME`, `REPLACE_BUCKET_NAME`
   and `REPLACE_MAP_OBJECT_KEY`. Set the account with
   `CLOUDFLARE_ACCOUNT_ID`; keep the file's other values.
4. From this folder: `npx wrangler deploy`.

## Under another site's address

The demo can also live under a path of a larger website, such as `/map/`,
with that site's own Worker passing every address under `/map/` to this one
through a service binding. The reader then sees one address only, and the
site's own pages may hold the map in a frame.

1. Build for that path, and allow that site to frame it: put
   `BASE_PATH=/map/ FRAME_SAME_SITE=1` in front of the build command above, with
   the larger site's address as `VITE_APP_ORIGIN` (no path: the build adds it).
   Built files, fonts, the map's glyphs, outlines, places and file, the app's
   own links and the link-preview tags all move under `/map/`. Without
   `BASE_PATH` the build is the one above.
2. In `wrangler.toml`, set `BASE_PATH = "/map/"` under `[vars]`, and leave the
   Worker without a public address of its own (`workers_dev = false`, no
   route): the site reaches it through its service binding.
3. Try both together on this computer first: `BASE_PATH=/map/ npm run demo:serve`
   serves the demo alone at <http://localhost:8788/map/>.

`/map` without the slash answers a redirect to `/map/`; an address outside
`/map/` is not found. Inside a frame, open the demo with `?embed=1`: the map
page alone, a wheel or one finger scrolls the page around it (the map zooms
with Ctrl or two fingers), it follows that page's light or dark look, and a
link to any other page of the demo opens in the whole window.

## Settings

- `BASE_PATH`: `"/"` (the default), or the path the demo was built for, such
  as `"/map/"`.
- `NOINDEX`: `"1"` (the default) keeps every page out of search engines,
  for a private preview. Set `"0"` for the public launch.
- `MAP_KEY`: the one object in the bucket the site gives out.

The map file is cached for a week (`Cache-Control: public, max-age=604800`)
and answers with its ETag, so a browser checks it cheaply. It is also served
at its object's own name, `/map/<MAP_KEY>` (for example
`/map/us50-20261216.pmtiles`), cached for good
(`public, max-age=31536000, immutable`): point `VITE_MAP_TILES_URL` there to
let browsers keep it without checking. The site's hashed files under
`/assets/` are cached for good.

Each byte range the map reads is kept in Cloudflare's edge cache
(`caches.default`), keyed by the object and the range, along with the
object's size and ETag; the next reader near the same data center gets it
without a trip to the bucket. Answers say `X-Map-Cache: hit` or `miss`.
Ranges over 8 MB and the whole file are always read from the bucket. A new
map is a new object, so nothing kept goes stale.

## Tests

`npm run test:scripts` runs `handler.node-test.mjs` with the other script tests.
