/**
 * Which sign-in this build carries (VITE_AUTH_PROVIDER, read at build time; vite.plugins.ts, signInChoice). With
 * `oidc` the clinic's own identity system signs people in: no passwords here, and people are added by setup link.
 */
export const USES_SETUP_LINKS = import.meta.env.VITE_AUTH_PROVIDER === 'oidc'
