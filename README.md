# ReferralFinderX web app

ReferralFinderX is a directory of medical offices for the referral teams at clinics. It keeps the details a referral needs in one place: fax and phone numbers, specialties, insurance accepted, ages seen, and whether an office is taking new patients. The people who use it keep it current, by suggesting changes that a reviewer approves. It holds no patient information.

This repository is the web app: the screens people use in the browser.

**To set ReferralFinderX up for your clinic, start with [Set up ReferralFinderX for your clinic](https://github.com/WillBerchtold/referralfinderx-server/blob/main/docs/set-up-your-clinic.md)** in the server's repository: one page and one command, `./setup install`, that builds this app and the server together on a Linux server with Docker.

![The office search, showing invented sample offices](docs/screens/directory.png)

*Every office, person, phone number and address in the screenshot and the sample data is invented.*

## Try it on your own computer

You need [Node.js](https://nodejs.org/) 22.12 or newer and Git.

```sh
git clone https://github.com/WillBerchtold/referralfinderx-app.git
cd referralfinderx-app
npm ci
npm run sample
```

Then open <http://localhost:5173/ui-shell>: the office search on a map of Milwaukee. This is sample mode: the real screens running on built-in, invented data, with no server and no sign-in behind them. Nothing you do there leaves your browser.

Sample mode exists only in the development server. A production build leaves it out.

## Map

![The map page in sample mode: invented offices over the OpenStreetMap basemap of Milwaukee](docs/screens/map/town-1366-light.png)

*The offices, letters, phone numbers and addresses on the map are invented. The streets, places and other labels under them are the real OpenStreetMap basemap.*

For an organization with the map turned on, the search page becomes a map page: the search, filters and results beside a full map. Each office's marker sits on its own point, lettered A to Z for the nearest 26; the searched town's or county's border is drawn with what lies outside it dimmed; a starting point measures distances, and a radius around it can filter the list; an office card opens beside the map. On a phone the map sits above the results. Distances are straight-line miles. "Back to directory" returns to the ordinary search page. Without a map file, or in a browser that cannot draw one, the ordinary search page opens.

Sample mode opens on the map of Milwaukee, Wisconsin. Its streets come from `sample-map/milwaukee.pmtiles` (15 MB): OpenStreetMap data under the Open Database License, kept in its own folder apart from the code, with its own `LICENSE` and `NOTICE`. The development server serves it; a production build does not contain it. The file has the whole country zoomed out and street detail around Milwaukee; in the other sample towns the markers draw on plain ground and the map says how to add the rest.

To see streets around every sample town, cut the full sample map from a current OpenStreetMap build. It needs `curl` and the [`pmtiles`](https://github.com/protomaps/go-pmtiles) command, and downloads roughly 750 MB, an estimate from the areas (`--small` stops one zoom level earlier, roughly 300 MB; `--only columbus,milwaukee-southeast-wisconsin` cuts just those two areas, about 105 MB):

```sh
npm run map:sample -- --into-repo
VITE_MAP_TILES_URL=/map/sample.pmtiles npm run sample
```

Add `?map=0` to a sample page to see the organization without the map.

The setting is `VITE_MAP_TILES_URL`; see [docs/hosting.md](docs/hosting.md#the-map) for turning the map on, hosting the file and its license.

## Run the checks

```sh
npm run typecheck      # TypeScript
npm run lint           # oxlint
npm test               # unit and component tests (Vitest)
npm run test:scripts   # tests for the build scripts (Node's test runner)
npm run build          # production build, with its own checks; see docs/hosting.md
```

`npm run build` needs the sign-in settings to produce a working app: the two Supabase ones, or, to sign in with your organization's own identity system (Microsoft Entra ID or another OpenID Connect system) and no Supabase, `VITE_AUTH_PROVIDER=oidc` and the three `VITE_OIDC_` ones ([docs/hosting.md](docs/hosting.md)). For a local check, any placeholder works:

```sh
VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=placeholder npm run build
```

## What is in this repository, and what is not

**In it:**

- The web app: search and browse, the office record, adding and editing offices, the review queue for suggested changes, lists such as insurance plans and specialties, user accounts with four access levels, support tickets, in-app guides and a first-run tour.
- Invented sample data and the script that makes it (`scripts/sample-data.mjs`). The street names and positions come from public U.S. Census data; the house numbers are invented, so no address is real.
- Build checks, including a generator for the security headers.

**Not in it:**

- **The API.** The app needs a server to store the directory and the accounts. That server is not included in this repository; it has its own, [referralfinderx-server](https://github.com/WillBerchtold/referralfinderx-server). Without a running API, only sample mode works.
- **The data engine** that checks offices against outside sources. It is not part of this release.
- **Any real directory data.** The sample data is invented. A team that runs this builds its own directory.

## Status

This code is shared as it is, as an example that a team can pick up and run on its own. There is no hosted service, and no promise of support, fixes or updates. Issues and pull requests are welcome, and are read when there is time.

## More

- [Set up ReferralFinderX for your clinic](https://github.com/WillBerchtold/referralfinderx-server/blob/main/docs/set-up-your-clinic.md): the one-command setup, in the server's repository
- [docs/hosting.md](docs/hosting.md): running it for your own team by hand, every build setting, and what your organization must decide
- [docs/architecture.md](docs/architecture.md): how the code is laid out
- [docs/security-headers.md](docs/security-headers.md): the security headers the build writes
- [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)

## License

The code is licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for third-party material. The ReferralFinderX name and logo are not covered by the license; see [TRADEMARKS.md](TRADEMARKS.md).

Designed and built by Will Berchtold.
