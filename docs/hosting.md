# Running ReferralFinderX for your own team

This page is for a team that wants to run the app itself and put the pieces together by hand. Nobody runs a hosted copy for you, and there is no support contract. Read the whole page before you put real users on it.

The one-command setup in the server's repository ([Set up ReferralFinderX for your clinic](https://github.com/WillBerchtold/referralfinderx-server/blob/main/docs/set-up-your-clinic.md)) builds this app with `deploy/docker/Dockerfile`, serves it with the server behind one web server that gets its own HTTPS certificate, and makes the settings below for you.

## The pieces

| Piece | What it is | In this repository? |
| --- | --- | --- |
| Web app | A static site: HTML, JavaScript, CSS and a font, built by `npm run build` | Yes |
| API | A Python (FastAPI) service that holds the directory, the users and the rules about who may change what | No. It is not included in this repository; it has its own, [referralfinderx-server](https://github.com/WillBerchtold/referralfinderx-server). |
| Database | Postgres, used by the API | No (the API's concern) |
| Sign-in | One of two, chosen when you build: Supabase Auth (password sign-in and two-step codes), or your organization's own identity system over OpenID Connect, such as Microsoft Entra ID | No. You create a Supabase project, or register the app in your identity system. |

The browser talks to two places: your API and your sign-in service (your Supabase project, or your identity system). The web app holds no secrets. Everything it needs is set at build time and ends up in the public JavaScript bundle.

How sign-in works, in short: a person signs in with a username or email and a password, then a six-digit code from an authenticator app. Every account must set up the two-step code. There is no self sign-up: a Master (the highest access level) creates accounts inside the app, and the API does the work with the Supabase service key, which never leaves the API. The app sends the signed-in session's token to the API on every call.

With your organization's own identity system (`VITE_AUTH_PROVIDER=oidc`), no Supabase is involved at all and the Supabase client is not part of the build. The sign-in page shows one button ("Sign in with Microsoft" for Entra ID). It sends the person to your identity system, which checks the password and the second step, and comes back with an access token for your API (the authorization code flow with PKCE; the app holds no secret). The tokens are kept in the tab's session storage, not local storage. A Master adds each person with their work address and hands them a single-use setup link; the person opens it and signs in, and from then on their account is linked to that identity. There are no password, forgot-password or authenticator screens in this build. After the API ends a session (signed out, idle, the daily limit, a sign-in elsewhere), and for every setup link, the next sign-in asks the identity system to check the person again (`prompt=login`) once; an ordinary sign-in stays single sign-on. **Sign out** also opens the identity system's sign-out page. The API's own guide, `docs/sign-in-with-microsoft-entra.md` in referralfinderx-server, has every Entra step, and "Try it on one computer first" there runs this app on `http://localhost:5173` against a real tenant.

Without an API, the web app runs only in sample mode (see the README), which needs neither the API nor Supabase.

## Build settings

Set these when you build. Vite reads them from the environment or from a `.env` file in the project folder; `.env.example` lists them with placeholders. Every `VITE_` value is visible to anyone who loads the app, so never put a secret in one.

| Setting | What it does | If you leave it unset |
| --- | --- | --- |
| `VITE_API_URL` | The address of your API. Every call goes to this address plus a path. | Calls go nowhere useful. The security headers allow `http://localhost:8000`. |
| `VITE_AUTH_PROVIDER` | The sign-in the build carries: `supabase` or `oidc` (your own identity system). Anything else stops the build. | `supabase` |
| `VITE_SUPABASE_URL` | Your Supabase project's address, for sign-in. Not needed with `oidc`. | The app stops at load with an error. |
| `VITE_SUPABASE_ANON_KEY` | Your Supabase project's public "anon" key. It is public by design. Never use the service-role key here. Not needed with `oidc`. | The app stops at load with an error. |
| `VITE_OIDC_ISSUER` | With `oidc`: your identity system's issuer, exactly as its tokens name it. Entra ID: `https://login.microsoftonline.com/<tenant id>/v2.0`. Must be https (http only for `localhost`). The security headers allow this origin and nothing wider. | The build stops. |
| `VITE_OIDC_CLIENT_ID` | With `oidc`: the web app's own client (application) id in your identity system (with Entra, the web app's registration, not the API's). | The build stops. |
| `VITE_OIDC_SCOPE` | With `oidc`: your API's scope, e.g. `api://<API application id>/access_as_user`. | The build stops. |
| `VITE_OIDC_BUTTON_LABEL` | With `oidc`: the sign-in button's words. | "Sign in with Microsoft" for Entra ID, otherwise "Sign in with your organization" |
| `VITE_APP_ORIGIN` | The address your app is served from, used in the link-preview tags in `index.html`. Must be a bare origin such as `https://directory.example.org`. | `http://localhost:5173`. The [public demo's](../deploy/cloudflare/README.md) build stops. |
| `VITE_APP_NAME` | The product name shown in the page title, the installed app, the loading screen, the in-app text and the guides. See [TRADEMARKS.md](../TRADEMARKS.md). | `ReferralFinderX` |
| `VITE_CONTACT_EMAIL` | The address the loading screen offers if the app is slow to start. One plain address. | `hello@example.com`, which reaches no one. The public demo's build stops. |
| `VITE_ENGINE_HIDDEN_WORDS` | Extra words a data engine's history note must never show, separated by commas, for example the names of the tools your own engine uses. Matched as whole words, ignoring case. See "What an engine note shows" below. | None. The built-in rule still applies. |
| `VITE_AUTH_EMAIL_DOMAIN` | The sign-in domain of accounts made with a username and no email: the API signs them in as `username@` this domain, and the sign-in screen adds it to a bare username. Must equal the domain your API uses. | `users.referralfinderx.internal`, the API's own default. It sits under `.internal`, a name reserved for private use that never resolves, so no host answers it and no mail is sent to it. |
| `VITE_TURNSTILE_SITE_KEY` | Turns on the Cloudflare Turnstile check on the sign-in screens. The matching secret key belongs to the API. | No check on sign-in |
| `VITE_MAP_TILES_URL` | The map's basemap: one PMTiles file, as a path on your site (`/map/sample.pmtiles`) or a full `https` address. See "The map" below. | No basemap. The search page is the ordinary directory, with no map. |
| `CSP_CONNECT_EXTRA` | Extra origins, separated by spaces, that the security policy lets the app connect to. | None |

A value the build cannot use (an origin with a path, a name with markup, more than one address, a hidden word with punctuation, a sign-in domain with a space) stops the build with a message that names the setting.

### What an engine note shows

When your API records a change made by a data engine rather than a person, the history shows the reader the value, the engine's name and the day. If the API's note says more than that, the app holds it back:

- **Always, with nothing set:** a credit to anyone other than the engine ("collected by …", "checked by …"), a batch or trial label ("trial-12", "batch 3") and a web address. A bracket that holds one of these is dropped; if one is left anywhere else in the note, the whole note is replaced by "Applied by the (app name) data hygiene engine. Not a user-submitted request."
- **Also, if you set `VITE_ENGINE_HIDDEN_WORDS`:** each word you list, in the same way.

A change made by a person always prints exactly as the API sent it.

## A production build

You need Node.js 22.12 or newer.

```sh
npm ci
cp .env.example .env        # then fill in your own values
npm run build
```

`npm run build` runs, in order: the in-app guide check, the color contrast check, the type check, the Vite build (which also writes `THIRD-PARTY-NOTICES.txt`, the bundled packages' licenses), two output checks, the security header file, a check that the build carries only the sign-in it was built for, and a build id. Any failure stops it. The result is the `dist/` folder.

To look at the built app on your own machine before you deploy it: `npm run preview`.

Serve `dist/` from any static web host or CDN, with two rules:

1. Any path that is not a file must return `index.html` (the app handles its own routes, such as `/search`).
2. Files under `/assets/` have a content hash in their names, so they can be cached for a long time. `index.html` must not be cached for long, or people keep an old version.

Your API must accept requests from the app's address (CORS).

## The map

For an organization with the map, the search page is a map page: the search, filters and lettered results in a rail, the offices on a full map, mile rings around a starting point that work as filters, and an office card. It shows only when your API turns the map on for the organization (`map_view: true` on `/me`); everyone else gets the ordinary search page, and on the map page "Back to directory" switches to it.

- **Turning it on.** Your API sets `map_view` for the organization and answers `GET /offices/points` with each placed office's `id`, `lat` and `lon`, for the same filters as the office list (up to 1,000). Two optional fields make it better: `address` (the street line with its unit; without it the map's rows and card show the street only if the office list sends one, and offices in one building are not grouped) and `townCenter` (`{lat, lon}` of the office's town, such as the internal point of its Census place, which is what sample mode sends; without it distances start from the middle of the answered offices). Set `VITE_MAP_TILES_URL` to the basemap file below.
- **The Master's switch.** In Master settings, the Map tab (and the spreadsheet's done page) carries one switch, "Show your offices on a map", with the sentence that says what it sends: the street addresses of the clinic's offices, to the U.S. Census Bureau, without the office's or any doctor's name. It calls `PUT /map/switch` with `{"on": true}` or `false`, and reads `GET /map/places` for its progress and for the offices that could not be placed, grouped by reason and linked to each office. Nothing is sent before the Master turns it on. If your API answers `lookups_allowed: false`, the page says the server sends no addresses. Sample and demo builds have no Map tab.
- **Where the map opens.** With no search, the search map opens on the area of the clinic's own placed offices (`GET /offices/home`: the box around most of them, a few far-off offices left out, with a small margin), not on the whole country; with none placed it opens on the country as before. A search fits the map to its pins, and a view the person moved to is where the map opens again while the app is open (kept in memory only, never stored). No markers are drawn before a search.
- **Addresses the map cannot read.** An office whose street line cannot be read as a street (a name or a note where the street should be) is listed as "We could not read this as a street address", with "Place it myself".
- **Placing an office by hand.** When the Census Bureau's closest match was turned away (another ZIP, same state), the list and the office's page show it in words, "Closest match: 630 W 5th St, Los Angeles, CA 90013", with "Use this place" and "Place it myself"; an office with a PO box or a town alone gets "Place it myself" only. The people who may change the office's address directly (Advanced and above) see these actions, and on a placed office "Move it myself", "Remove from the map" and "Undo"; others read the same words with none. "Place it myself" opens a drawer with the app's own map at the office's street, else its town's center (`GET /offices/:id/place` says which): click, drag the pin, or use the arrow keys with the map selected, then save (`PUT /offices/:id/place`). It loads the map engine only when opened (`src/map/PlacePinPanel.tsx`, reached through `import()`). With `VITE_MAP_TILES_URL` empty it still works, on plain ground, and says so. A hand-placed office whose address changes keeps its pin and is listed once as "Address changed: check its place", with "Keep this place".
- **What it asks for.** The map page asks the office list for up to 1,000 offices at once, the same cap as the points, because it sorts and filters by distance in the browser. With more matches it says how many it shows and has no further pages, and the distance rings and the map-area search stay off until a filter brings every match onto the page. In sample mode an office row is about 1 kB of JSON, so a full answer is about 1 MB before compression (about 65 kB gzipped for the sample's repetitive rows; real rows compress less). Serve the API with compression on.
- **Fonts.** The map page's text uses the app's own Familjen Grotesk from `public/fonts/`. Map labels use the Familjen Grotesk glyphs in `public/map/glyphs/`. Nothing is loaded from a font service.

- **The file.** The basemap is one [PMTiles](https://github.com/protomaps/PMTiles) file of OpenStreetMap data, under the Open Database License, not the code's license. Sample mode draws `sample-map/milwaukee.pmtiles`, a 15 MB file of the Milwaukee area that the development server serves; a production build never contains a basemap file (the build checks this), so host yours apart from the app. `npm run map:sample -- --into-repo` cuts a fuller file for the sample places from a current Protomaps build into `public/map/sample.pmtiles`: every sample town is roughly 750 MB to download, an estimate from the areas; `--small` stops at zoom 14, roughly 300 MB; `--only columbus,milwaukee-southeast-wisconsin` cuts just those two areas, about 105 MB. Start the sample with `VITE_MAP_TILES_URL=/map/sample.pmtiles npm run sample` to use it. For your own area, pass `--region` a GeoJSON file of your own, or `--plan` a list of areas, each with its own zoom range (see `scripts/map/sample-city.json`: the country zoomed out, the city close in, for a small file). A file holds only what it was cut for: outside it the map shows plain ground under the pins, with the credit still shown and one line that says the map has no streets there. The script needs `curl` and the `pmtiles` command.
- **Hosting it.** Serve the file from your own site or storage. The host must answer HTTP byte-range requests (`Range:` headers, `206 Partial Content`), because the browser reads only the parts of the file it needs. Most static hosts and object stores do. On another origin, the host must also allow your app's origin (CORS) and expose the `Range` and `ETag` headers.
- **Town and county outlines.** When a search is filtered by a town or county, the map draws its border and frames it, from `public/map/outlines.json` on your own site (U.S. Census Bureau boundary files, public domain). The file in this repository has only the sample's places. Cut one for your own states with `node scripts/map/outlines.mjs --states RI,MA` (every county, county subdivision and place in them; it needs `curl` and `unzip` and downloads from www2.census.gov), or pass `--only` a list of ids to keep it small. A town the file does not have is filtered as usual, without a border.
- **What the tile host can see.** Each byte range the browser asks for is one tile, or a directory of where tiles sit, so the host's logs show which areas a person looked at, at which zoom and when. At the closest zoom a tile is about 1 km across, close enough to suggest which office someone opened. The host also gets the person's IP address and browser, and your app's origin (the referrer policy sends no path). It never sees the search text, the filters, or any office's name or id: those go only to your API. For that reason, serve the tile file from the app's own origin or from storage you control, not from a third party. The sample needs no third-party host: the development server serves its map file itself.
- **Do not point the app at build.protomaps.com.** Those builds are for downloading and cutting, not for serving maps to users.
- **The credit must stay visible.** The map shows "© OpenStreetMap contributors", linked to openstreetmap.org/copyright, whenever it draws a basemap. The Open Database License requires it. Do not hide, shrink or cover it.
- **License.** The tile file is OpenStreetMap data under the Open Database License 1.0, not under this repository's Apache-2.0 license. See [NOTICE](../NOTICE).
- **Security headers.** When the file is on another origin, the build adds that origin to `connect-src`. The policy also carries `worker-src 'self'` (the map draws in a worker served from `/assets/`) and `blob:` in `img-src` (the map's own images). See [security-headers.md](security-headers.md).
- **Without it.** With no tile address, in a browser without WebGL, when the tile file or the style fails to load, or when tiles keep failing (eight in a row with none loading in between, over ten seconds or more), the map page shows one line where the map would be ("The map isn't available right now." or "This browser can't draw the map."). One tile that fails is asked for again once and costs only its square of the map. Search, the list, the letters, the distances and the card keep working. The map page's code and stylesheet load only for an organization with the map; the map engine loads only when the map is drawn; the rest of the app never downloads either.
- **Screenshots.** `node scripts/screens/map.mjs --base <sample server>` takes the map page's pictures (see the file's header). The ones in `docs/screens/map/` show invented offices over the real OpenStreetMap basemap.

## Security headers

The build writes `dist/_headers`: a strict Content-Security-Policy built from the same settings as the bundle, HSTS, framing and sniffing protection, and referrer and permissions policies. Some static hosts read this file as it is (Cloudflare Pages and Netlify do). On any other host, copy the same headers into its configuration. Check them after each deploy with your browser's developer tools.

Details, and a command to print the policy without building: [security-headers.md](security-headers.md).

## What your organization must decide for itself

The code cannot make these choices for you.

- **No patient information, ever.** The directory is about offices: names, addresses, fax and phone numbers, specialties, insurance, ages seen. It is not built to hold anything about patients. The app warns when someone types what looks like patient information into a free-text field, but it only warns; it cannot stop it. Train your staff, and decide what you will do if it happens.
- **Who may sign in.** Decide who gets an account, at which access level (Lite, Basic, Advanced, Master), and who removes accounts when people leave. Keep the number of Masters small.
- **Your sign-in settings.** In Supabase: turn off public sign-ups, require two-step codes, and set password and session rules that match your organization's policy. With your own identity system: require the second step for this app (in Entra ID, a Conditional Access policy), and register the two redirect addresses, `https://<your app>/sign-in/callback` and `https://<your app>/`, as a single-page application.
- **Backups.** The directory lives in the API's Postgres database. Decide how often it is backed up, where the backups go, and test a restore before you depend on it.
- **Where it runs and who can reach it.** Decide whether the app should be reachable from the internet or only from your network, and who looks after the servers, updates and certificates.
- **Updates.** Decide who watches this repository and your API for fixes, and who applies them.
- **Your own data.** No real directory data comes with this repository. The sample data is invented. Your team builds and keeps its own directory, and is responsible for checking it.
- **Your name and logo** if anyone outside your team will use it (see [TRADEMARKS.md](../TRADEMARKS.md)).
- **Your own review.** If your organization requires a security review before new software goes live, do it on your own deployment. Nothing in this repository replaces it.
