import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { ISOLATED_TEST_FILES } from './vitest.isolated.ts'

// Every test runs on a New York clock, whatever the computer's own time zone.
// Set here, before the workers start: a test file that sets it for itself is too late.
process.env.TZ = 'America/New_York'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: false,
    // scripts/screens/*.test.mjs and scripts/*.node-test.mjs are node:test
    // files; they run under `node --test`. The vitest files directly in
    // scripts/ run in the `scripts` project below, in node.
    exclude: [...configDefaults.exclude, 'scripts/screens/**'],
    // Fake, test-only values so every test file loads with no .env (a git
    // worktree has none: .env is not tracked). lib/supabase.ts throws at import
    // without the two Supabase values, and lib/api.ts builds every request as
    // VITE_API_URL + path. These hosts do not exist and the key is not a key;
    // never put a real value here. VITE_TURNSTILE_SITE_KEY stays unset so tests
    // see the default (off), as production does without it.
    env: {
      VITE_API_URL: 'http://api.test',
      VITE_SUPABASE_URL: 'http://supabase.test',
      VITE_SUPABASE_ANON_KEY: 'test-anon-key',
    },
    // Two projects. Most files run in the vm pool: each worker builds jsdom once and every file still gets
    // its own module graph, so vi.mock and module state never cross files. Building jsdom per file was
    // over half the suite's time. The files listed in vitest.isolated.ts fail under the vm pool and keep
    // the default pool, a fresh jsdom per file; the list says why for each.
    projects: [
      {
        extends: true,
        test: { name: 'vm', pool: 'vmThreads', exclude: [...ISOLATED_TEST_FILES, 'scripts/**'] },
      },
      {
        extends: true,
        test: { name: 'isolated', include: ISOLATED_TEST_FILES },
      },
      {
        test: { name: 'scripts', environment: 'node', include: ['scripts/*.test.mjs'] },
      },
    ],
  },
})
