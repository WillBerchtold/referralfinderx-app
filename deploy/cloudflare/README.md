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
npm run build:demo
npm run demo:serve                        # the sample map of Milwaukee
DEMO_MAP_FILE=/path/to/us.pmtiles npm run demo:serve
```

Open <http://localhost:8788>. This runs the same Worker code (`handler.mjs`)
against the files on disk; the map file is read in place, never copied.

## Deploy

1. Build: `npm run build:demo`.
2. Create a bucket and upload the map file under a dated name, for example
   `us50-20261216.pmtiles`. A new map is a new object: upload it under a new
   name, then change `MAP_KEY`. Never overwrite the object the site is serving.
3. In `wrangler.toml`, replace `REPLACE_WORKER_NAME`, `REPLACE_BUCKET_NAME`
   and `REPLACE_MAP_OBJECT_KEY`. Set the account with
   `CLOUDFLARE_ACCOUNT_ID`; keep the file's other values.
4. From this folder: `npx wrangler deploy`.

## Settings

- `NOINDEX`: `"1"` (the default) keeps every page out of search engines,
  for a private preview. Set `"0"` for the public launch.
- `MAP_KEY`: the one object in the bucket the site gives out.

The map file is cached for a week (`Cache-Control: public, max-age=604800`)
and answers with its ETag, so a browser checks it cheaply. The site's
hashed files under `/assets/` are cached for good.

## Tests

`npm run test:scripts` runs `handler.node-test.mjs` with the other script tests.
