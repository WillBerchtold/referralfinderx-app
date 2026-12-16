/**
 * What an engine fill's history note keeps from the reader. Kept free of
 * `import.meta` so the build plugin in vite.plugins.ts can load it in Node as
 * well as the browser bundle.
 *
 * A clinic reader of a fill is told the value, the engine and the day. The
 * server's note may still carry how the engine got there (an older note named
 * who collected, checked and applied a value, the batch it ran in, and the
 * pages it read). Two parts decide what counts as that:
 *
 * - **A built-in rule**, the same for every deployment:
 *   - a credit to anyone but the engine ("collected by …", "checked by …"),
 *   - a batch or trial label ("trial-12", "batch 3"),
 *   - a web address (`http://`, `https://`, `www.`).
 * - **Extra words a deployment names** with `VITE_ENGINE_HIDDEN_WORDS`, such as
 *   the names of the tools its own data engine uses: matched as whole words,
 *   ignoring case. Unset or blank, there are none.
 */

/** One word or short phrase: letters, digits, spaces, `.`, `_` and `-`, 1 to 40 characters. */
const PLAIN_WORD = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,39}$/u

/**
 * The extra words from `VITE_ENGINE_HIDDEN_WORDS`: a comma-separated list,
 * trimmed, blanks dropped. Unset or blank: none. Throws on any entry that is
 * not a plain word, naming the setting.
 */
export function resolveHiddenWords(value: string | undefined): string[] {
  const words = (value ?? '').split(',').map((word) => word.trim()).filter(Boolean)
  for (const word of words) {
    if (!PLAIN_WORD.test(word)) {
      throw new Error(
        `VITE_ENGINE_HIDDEN_WORDS must be a comma-separated list of plain words (letters, digits, spaces, . _ -; 1 to 40 characters each): ${word}`,
      )
    }
  }
  return words
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The pattern a fill's note is checked against. `engineName` is the engine's
 * own name (credited "by the …" or "by …"), which is never hidden; `words`
 * are the deployment's extra words.
 */
export function hiddenPattern(engineName: string, words: readonly string[] = []): RegExp {
  const engine = escapeRegExp(engineName)
  const parts = [
    // a credit to anyone but the engine: "by" and a name that starts with a letter
    `\\bby\\s+(?!(?:the\\s+)?${engine}\\b)\\p{L}`,
    // a batch or trial label
    '\\b(?:trial|batch)[-_ ]?\\d+\\b',
    // a web address
    'https?:\\/\\/',
    '\\bwww\\.',
  ]
  if (words.length) parts.push(`(?<![\\p{L}\\p{N}])(?:${words.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}])`)
  return new RegExp(parts.join('|'), 'iu')
}
