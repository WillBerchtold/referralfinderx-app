// Test files that run in the isolated pool (forks, a fresh jsdom per file), not the vm pool the rest share
// (vitest.config.ts). Each fails under the vm pool. The list finds its files by itself.

import { readdirSync, readFileSync } from 'node:fs'

// Redefines or spies on window.location (Object.defineProperty or vi.spyOn). In a vm context the jsdom window is
// the global itself, and its location property cannot be redefined: the file fails at import with "Cannot
// redefine property". Found by reading every test file when the config loads, so a new file of this kind goes
// to the isolated pool by itself.
const LOCATION_PATTERN = /(defineProperty|spyOn)\(\s*window\s*,\s*['"]location['"]/

function testFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory()) return testFiles(path)
    return /\.test\.tsx?$/.test(entry.name) ? [path] : []
  })
}

export const REDEFINES_LOCATION = testFiles('src')
  .filter((file) => LOCATION_PATTERN.test(readFileSync(file, 'utf8')))
  .sort()

export const ISOLATED_TEST_FILES = REDEFINES_LOCATION
