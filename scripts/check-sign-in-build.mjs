#!/usr/bin/env node
/**
 * Checks a build carries one sign-in only (VITE_AUTH_PROVIDER, vite.plugins.ts signInChoice):
 *
 * - an OpenID Connect build (`oidc`) holds none of the Supabase client;
 * - a Supabase build (unset or `supabase`) holds none of the OpenID Connect client.
 *
 *   node scripts/check-sign-in-build.mjs dist
 *
 * Exit 0 when the build is clean, 1 when it is not (each file named), 2 on a usage error.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Words each client's built code always carries (its own error and class names, kept by minifiers as strings). */
export const MARKERS = {
  supabase: ['GoTrueClient', 'supabase-js', 'sb-access-token'],
  oidc: ['No matching state found in storage', 'oidc-client-ts', 'signinRedirectCallback'],
}

function files(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) out.push(...files(path))
    else if (/\.(m?js|html)$/.test(name)) out.push(path)
  }
  return out
}

/** The built files that hold the other sign-in's client, with the word that gave each away. */
export function strayFiles(dir, kind) {
  const other = kind === 'oidc' ? MARKERS.supabase : MARKERS.oidc
  const found = []
  for (const path of files(dir)) {
    const text = readFileSync(path, 'utf8')
    const word = other.find((w) => text.includes(w))
    if (word) found.push({ path, word })
  }
  return found
}

function main(argv) {
  const [dir] = argv
  if (!dir || !existsSync(dir)) {
    console.error('usage: node scripts/check-sign-in-build.mjs <built dir>')
    return 2
  }
  const value = (process.env.VITE_AUTH_PROVIDER || '').trim()
  const kind = value === 'oidc' ? 'oidc' : 'supabase'
  const stray = strayFiles(dir, kind)
  if (stray.length) {
    for (const { path, word } of stray) console.error(`${path}: holds "${word}", which a ${kind} build must not carry`)
    return 1
  }
  console.log(`check-sign-in-build: ${dir} carries the ${kind} sign-in only`)
  return 0
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)))
