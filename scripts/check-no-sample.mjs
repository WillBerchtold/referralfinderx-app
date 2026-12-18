/**
 * check-no-sample.mjs: the ordinary build holds no sample data and no fixture
 * code. Only `npm run build:demo` (Vite's `demo` mode) and the development
 * server carry the invented directory; a production build that did would
 * show invented offices to a clinic.
 *
 *   node scripts/check-no-sample.mjs [dir]     default dir: dist
 *
 * It reads every built text file for words only the sample has: the first
 * invented office names, the sample's own notice, and the fixture's markers.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

/** Words only the sample and the fixtures hold. */
export function sampleMarkers(root = join(here, '..')) {
  const data = JSON.parse(readFileSync(join(root, 'src/dev/sampleData/offices.json'), 'utf8'))
  const names = data.offices.slice(0, 5).map((o) => o.name)
  // The later cities' offices, which the demo fetches as a file of their own.
  const more = JSON.parse(readFileSync(join(root, 'src/dev/sampleData/more-offices.json'), 'utf8'))
  const moreNames = more.offices.slice(0, 2).map((o) => o.name)
  return [...names, ...moreNames, data._about, 'fx-shell-user', 'fixture.user@example.com']
}

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* files(path)
    else if (/\.(js|mjs|css|html|json|txt|webmanifest)$/.test(name)) yield path
  }
}

/** Each built file that holds a sample word, with the word. */
export function findSample(dir, markers = sampleMarkers()) {
  const found = []
  for (const path of files(dir)) {
    const text = readFileSync(path, 'utf8')
    for (const word of markers) if (text.includes(word)) found.push({ path, word })
  }
  return found
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const dir = process.argv[2] ?? join(here, '..', 'dist')
  const found = findSample(dir)
  if (found.length) {
    for (const f of found) console.error(`sample data in the build: ${f.path} holds "${f.word}"`)
    process.exit(1)
  }
  console.log(`check-no-sample: ${dir} holds no sample data`)
}
