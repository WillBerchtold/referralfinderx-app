# The ReferralFinderX name and logo

The code in this repository is licensed under the Apache License 2.0. The license covers the code. It does not cover the name "ReferralFinderX" or the ReferralFinderX logo (section 6 of the license says the same).

This page is a plain statement of how the name and logo may be used. It is not legal advice.

## What you may do

- Run, change and share the code under the Apache License 2.0.
- Say truthfully that your deployment or product is "based on ReferralFinderX" or "built from the ReferralFinderX source code".
- Use the name in a sentence that refers to this project, for example in an article, a talk or a comparison.

## What you may not do

- Offer a hosted service, an app or a product to other people under the name ReferralFinderX or with its logo. Use your own name and your own logo.
- Suggest that the ReferralFinderX project or its author made, endorses, supports or certifies your deployment.
- Use a name or logo so close to ReferralFinderX that people could confuse the two.

## Putting your own name and logo on the app

- **Name:** set `VITE_APP_NAME` at build time (see `.env.example`). It changes the page title, the web app manifest, the loading screen, the in-app text and the in-app guides.
- **Logo:** replace these files in `public/` with your own, keeping the same file names and sizes:
  - `rfx-mark.svg` (the mark on dark backgrounds) and `rfx-mark-on-light.svg` (on light backgrounds and in print)
  - `rfx-favicon.svg`, `favicon-16.png`, `favicon-32.png`
  - `apple-touch-icon.png`, `app-icon-192.png`, `app-icon-512.png`, `app-icon-maskable-512.png`
  - `og-app.png` (the image shown when a link to the app is shared)

  The three SVG files also carry the name in a `<title>` element; change it to yours.

See [docs/hosting.md](docs/hosting.md) for the other build settings.

## Questions

If you are unsure whether a use is fine, ask before you use it: open an issue in this repository.
