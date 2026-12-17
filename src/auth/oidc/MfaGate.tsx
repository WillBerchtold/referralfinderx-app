/**
 * An OpenID Connect build has no second-step screen of its own (replaces src/auth/MfaGate.tsx at build time): the
 * clinic's identity system asks for the second step, and the API checks it on every token. Never shown.
 */
export default function MfaGate() {
  return null
}
