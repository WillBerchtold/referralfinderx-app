# How the code is laid out

A short map for someone reading the code for the first time. The app is React 19 and TypeScript, built with Vite, styled with Tailwind CSS 4 and plain CSS files, and routed with React Router.

## Folders

| Folder | What is in it |
| --- | --- |
| `src/main.tsx`, `src/App.tsx` | Start-up and the route table. `App.tsx` also holds the development-only sample pages (see below). |
| `src/auth/` | Sign-in, two-step codes, password changes and the session (`AuthProvider`). |
| `src/components/` | The app frame (`AppShell`: navigation, top bar, notifications) and parts shared by several pages. |
| `src/pages/` | One file or folder per screen: search, the office record, the add-office wizard, the review queue, settings, Master settings, tickets, guides. |
| `src/ui/` | The design system's building blocks: buttons, fields, pickers, dialogs, toasts, the loading screen. |
| `src/lib/` | Everything that is not a screen: the API client (`api.ts`, `ticketsApi.ts`, `teamsApi.ts`), shared types (`types.ts`), access levels (`roles.ts`), settings, caches, the patient-information check (`phiGuard.ts`), dates, the in-app guides (`docsBundle/`) and the build settings (`appName.ts`, `contactEmail.ts`). |
| `src/map/` | The map page: who sees it (`access.ts`), the pins request (`useMapPins.ts`), the page itself with its rail, letters, distances, filters and card (`MapDirectory.tsx`, `directory.ts`, `OfficeCard.tsx`), the stage with its fallback line and the OpenStreetMap credit (`MapStage.tsx`), the MapLibre panel and its day and night style (`MapPanel.tsx`, `style.ts`), and the pins, rings and controls drawn over the map (`Overlay.tsx`, `placement.ts`). `engine.ts` is the only file that imports `maplibre-gl` and `pmtiles`, and only through `import()`, so the map's code loads only with the map; `npm run build` checks this (`scripts/check-map-chunk.mjs`). |
| `src/styles/`, `src/index.css` | Styles. `index.css` holds every color, radius and type size as a variable, for both light and dark themes. |
| `src/dev/` | Sample mode: invented data and a stand-in for the API. Development builds only. |
| `src/test/` | Shared test setup and helpers. |
| `scripts/` | Build checks, the sample data generator, the security header generator, the sample basemap cutter (`scripts/map/`), and browser-driven screen checks (`scripts/screens/`). |
| `public/` | Files served as they are: icons, logo, the web app manifest, the font. |

## How data moves

```mermaid
flowchart LR
  subgraph Browser
    Pages[Pages and components] --> Client[API client in src/lib]
    Pages --> Auth[AuthProvider]
    Auth --> SB[Supabase client]
  end
  SB -->|password and two-step code| Supa[(Supabase Auth)]
  Client -->|HTTPS, bearer token from the session| API[ReferralFinderX API]
  API --> DB[(Postgres)]
```

- **Session.** `AuthProvider` signs in through Supabase, makes sure the two-step code is set up and checked, and loads the signed-in person's profile from the API. Pages read it through `useAuth()`.
- **Data.** Pages call the typed client in `src/lib/api.ts`. Each call adds the session's token and goes to `VITE_API_URL`. There is no global store: each page holds its own state, with a few shared React contexts (settings, notifications) and small caches (`catalogCache.ts`, `searchReadCache.ts`) for lists that rarely change.
- **Access levels.** Lite, Basic, Advanced and Master (`src/lib/roles.ts`). The app hides what a person may not do, but the API makes the real decision on every call.
- **Patient information.** Free-text fields run a check (`phiGuard.ts`) that warns when the text looks like it is about a patient. It never blocks; the API runs its own check.

## Sample mode

`npm run sample` starts the development server with placeholder settings from `.env.sample`. The page `/ui-shell` then shows the real app frame and real pages, but `src/dev/ShellFixture.tsx` swaps the API client's methods for in-memory ones from `src/dev/fixtureApi.ts`. Nothing leaves the browser, and no sign-in is needed. The data is invented: 480 generated offices in `src/dev/sampleData/offices.json` (from `node scripts/sample-data.mjs`, which uses a fixed seed), plus about 50 hand-written records in `src/dev/fixtureData.ts` that show special cases such as closed offices. Each office's street, ZIP code and map position come from `src/dev/sampleData/places.json`: real street names and positions from public Census data, with invented house numbers outside every real address range. A few offices have no street and so no position, to show the "not on the map yet" line. Add `?map=0` to a sample page to see it as an organization without the map.

The sample pages load only behind `import.meta.env.DEV`, so a production build leaves them out.

Other development-only pages: `/ui` and `/ui-check` (the component gallery), `/ui-signin` (the sign-in screens) and `/ui-boot` (the loading screen).

## Tests

- **Unit and component tests** sit beside the code they test (`Search.tsx` and `Search.*.test.tsx`). They run with Vitest in a simulated browser (jsdom) and Testing Library: `npm test`. Shared setup is in `src/test/setup.ts`. Most files run in a faster shared pool; the few that need a fresh browser each are listed in `vitest.isolated.ts`.
- **Script tests** (`scripts/*.node-test.mjs`, `scripts/screens/*.test.mjs`) use Node's own test runner: `npm run test:scripts`.
- **Browser checks** (`npm run test:ui`, `scripts/screens/`) drive a real Chromium-based browser over the built app or the sample pages. They are optional. `test:ui` needs only a Chromium-based browser; `scripts/screens/` and the QA journeys (`scripts/qa/`) also need `puppeteer-core`, which is not a dependency of the app; see `scripts/screens/paths.mjs`.
- **Build checks** run inside `npm run build`: guide bundle, color contrast, type check, comment check and security headers.
