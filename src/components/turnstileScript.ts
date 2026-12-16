/**
 * Whether Cloudflare's Turnstile script has run in
 * this document. Removing its element later does not unload code that already
 * ran, so a sign-in made on a page that loaded it reloads before the signed-in
 * app starts (Login): the session then lives in a document that never ran a
 * third-party script.
 */
let ran = false

export function markTurnstileScriptRan(): void {
  ran = true
}

export function turnstileScriptRan(): boolean {
  return ran
}
