import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { appName, appOrigin, manifestName, contactEmail, engineHiddenWords, authEmailDomain, htmlCommentStrip, thirdPartyNotices, sampleMap, basePath, signInChoice, demoBuild } from './vite.plugins.ts'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  /**
   * Where the app is served: the root, unless the demo is built with
   * BASE_PATH (for example `/map/`, for a site that holds the demo under
   * that path). Built files, fonts, the map's glyphs, outlines, places and
   * file, and the router all follow it (src/lib/site.ts). Any other build
   * refuses the setting.
   */
  base: basePath(mode, loadEnv(mode, process.cwd(), '').BASE_PATH),
  // appOrigin: fills the Open Graph tags' address from VITE_APP_ORIGIN and the
  // base path.
  // appName: fills the title, Open Graph and boot-screen name from VITE_APP_NAME.
  // manifestName: the same name in app.webmanifest, in dev and in the build.
  // contactEmail: fills the boot screen's address from VITE_CONTACT_EMAIL.
  // engineHiddenWords: checks VITE_ENGINE_HIDDEN_WORDS before anything is built.
  // authEmailDomain: checks VITE_AUTH_EMAIL_DOMAIN the same way.
  // htmlCommentStrip: index.html's maintainer comments are not served (ZAP
  // 10027).
  // thirdPartyNotices: writes THIRD-PARTY-NOTICES.txt for the bundled npm
  // packages.
  // sampleMap: sample mode's basemap, served from sample-map/ by the
  // development server only.
  // signInChoice: the sign-in the build carries (VITE_AUTH_PROVIDER: supabase
  // or oidc).
  // demoBuild: the public demo's own root, with no sign-in client, and the
  // settings its build must be given (demo mode only). All eleven in vite.plugins.ts.
  plugins: [signInChoice(), demoBuild(), react(), tailwindcss(), appOrigin(), appName(), manifestName(), contactEmail(), engineHiddenWords(), authEmailDomain(), htmlCommentStrip(), thirdPartyNotices(), sampleMap()],
  /**
   * The map's worker (src/map/engine.ts, `?worker&url`) is built as an ES
   * module, the form maplibre-gl 6 starts it in
   * (`new Worker(url, {type: 'module'})`). It is the app's only worker. Vite
   * does not minify a worker bundle by itself; this does, with its comments
   * dropped, as the app's own chunks are, so the built-file checks
   * (check-comments, escape-literal-slashes) read it as they read every other
   * chunk.
   */
  worker: { format: 'es', rolldownOptions: { output: { minify: true, comments: false } } },
  build: {
    /**
     * Never inline a font as a data: URL. Vite inlines any asset under 4 KB,
     * and a variable face's smallest unicode-range subset is under that -- so
     * a build would ship that subset as `data:font/woff2;base64,…`,
     * which the production CSP (`font-src 'self'`, scripts/security-headers.mjs)
     * refuses, and the glyphs in that range would fall back to a system face. Fonts
     * always ship as files from our own origin; everything else keeps the
     * default threshold.
     */
    assetsInlineLimit: (filePath) => (/\.(woff2?|ttf|otf|eot)$/i.test(filePath) ? false : undefined),
    // The clinic app's own code is one chunk (about 1.24 MB, 365 kB gzipped):
    // every screen loads at sign-in, so a tab left open across a release never
    // asks for a screen's file that the release removed. The public demo is
    // built apart (demo mode, src/dev/DemoRoot.tsx): its first load is the map
    // page and the sample data, and its other pages load when opened. The
    // warning limit sits just above the clinic app's chunk, so a real jump in
    // size still warns.
    chunkSizeWarningLimit: 1300,
    rolldownOptions: {
      output: {
        // React and the Supabase client change far less often than the app,
        // so each gets its own file and stays cached across app releases.
        codeSplitting: {
          groups: [
            { name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler|cookie|set-cookie-parser)[\\/]/ },
            { name: 'supabase', test: /[\\/]node_modules[\\/](@supabase[\\/]|iceberg-js[\\/]|tslib[\\/])/ },
            // The public demo's sample directory and its answers, in a file of
            // their own: fetched beside the app's code, not inside it.
            ...(mode === 'demo' ? [{ name: 'sample', test: /[\\/]src[\\/]dev[\\/](fixture|directoryFixture|compactResultsFixture|insuranceListFixture|changeRequestFixture|sampleData[\\/])/ }] : []),
          ],
        },
      },
    },
  },
}))
