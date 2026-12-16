import type { VocabularyMatch } from './types'

/**
 * Client-side reading of
 * `GET /vocabulary/suggest` answers — the exact entry, look-alike notes,
 * the chosen-tag prompt, and joint (two-for-one) names.
 */

/** The entry the typed text names exactly, if any (joint entries included). */
export function exactMatch(matches: VocabularyMatch[]): VocabularyMatch | undefined {
  return matches.find((m) => m.exact)
}

/**
 * canonical → note, for entries carrying a note: look-alike entries (the
 * look-alike hint) and bare-note entries (Eating Disorders, whose
 * one-line note the Search Tags box shows under the option -- with no
 * Go-to-notes button, Search having no notes box to go to).
 */
export function noteByValue(matches: VocabularyMatch[]): Map<string, string> {
  const byValue = new Map<string, string>()
  for (const m of matches) {
    if (m.note) byValue.set(m.canonical, m.note)
  }
  return byValue
}

/** A note with no look-alikes is a chosen-tag prompt (Eating Disorders). */
export function promptFor(match: VocabularyMatch | undefined): string | undefined {
  if (!match || !match.note || match.look_alikes.length > 0) return undefined
  return match.note
}

/** The stood-for names of a joint entry ("PT/OT" adds two specialties). */
export function jointNames(match: VocabularyMatch | undefined): string[] {
  if (!match || match.rule !== 'joint') return []
  return match.stands_for.map((s) => s.canonical)
}
