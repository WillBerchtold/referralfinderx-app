#!/usr/bin/env node
/**
 * Copies the place files (scripts/map/places.mjs writes them to
 * map-data/places) into a built demo, at /map/places/. Without them the
 * demo's search box still reads its own sample towns, and says so.
 *
 *   node scripts/copy-places.mjs dist-demo [--from map-data/places]
 */
import { cpSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

const argv = process.argv.slice(2)
const dist = resolve(argv[0] ?? 'dist-demo')
const at = argv.indexOf('--from')
const from = resolve(at === -1 ? 'map-data/places' : argv[at + 1])
if (!existsSync(join(from, 'index.json'))) {
  console.log(`copy-places: no place files in ${from}; run scripts/map/places.mjs to make them`)
} else {
  cpSync(from, join(dist, 'map', 'places'), { recursive: true })
  console.log(`copy-places: ${from} -> ${join(dist, 'map', 'places')}`)
}
