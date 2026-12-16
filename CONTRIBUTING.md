# Contributing

Thank you for taking a look. This project is shared as it is. Issues and pull requests are welcome, but reviews happen when there is time, and there is no promise that a change will be merged.

## Before you open a pull request

Set up as in the README (`npm ci`), then run the same checks the CI workflow runs:

```sh
npm run typecheck
npm run lint
npm test
npm run test:scripts
VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=placeholder npm run build
```

All of them must pass. If you change a screen, check it in sample mode (`npm run sample`, then `/ui-shell`) in both the light and dark themes.

## Rules for changes

- **No real data.** Never add a real office, clinician, phone or fax number, address, NPI or email to the code, tests or sample data. Use the generator (`scripts/sample-data.mjs`) or invented values: phone numbers in 555-0100 to 555-0199, `example.com` and `.example` addresses, and NPIs that start with 9.
- **No patient information,** real or made up, anywhere in the repository.
- **No secrets.** Never commit a `.env` file, a key or a token.
- **Colors and sizes come from `src/index.css`.** Do not write a raw color in a component; add a variable instead. `npm run validate:contrast` checks every color pairing in both themes.
- **Tests beside the code.** A behavior change comes with a test that shows it.
- **Comments say what the code does and why,** in plain present-tense sentences.
- **One topic per pull request,** with a short description of what changed and how you checked it.

By contributing, you agree that your contribution is licensed under the Apache License 2.0, as section 5 of the license says.

## Security problems

Do not open a public issue for a security problem. See [SECURITY.md](SECURITY.md).
