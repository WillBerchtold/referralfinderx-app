import { resolveAppName } from './appNameRule'

export { DEFAULT_APP_NAME, resolveAppName } from './appNameRule'

/**
 * The product name the app shows wherever a person reads it: the sign-in
 * wordmark, page titles, help text, ticket wording. Set it at build time with
 * `VITE_APP_NAME`; unset or blank, it is ReferralFinderX. index.html and the
 * web manifest take the same value (vite.plugins.ts). A value that is not
 * plain text stops the build and the dev server there.
 */
export const APP_NAME: string = resolveAppName(import.meta.env.VITE_APP_NAME)
