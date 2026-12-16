#!/usr/bin/env node
/**
 * check-comments.mjs -- the build guard that nothing we publish carries a
 * comment, run in `npm run build` after the escape step.
 *
 * Two checks over every built file:
 *   1. Real comments (less for a stranger to read): any // or block comment in a built script, any block comment in
 *      a built stylesheet, and any HTML comment in a built page (outside script
 *      and style elements too, plus the real comments inside each inline
 *      script and style). Scripts are read by a small tokenizer that knows
 *      strings, template literals and regular expressions, so a "//" inside a
 *      web address is not a comment here.
 *   2. ZAP's own logic for its "suspicious comments" rule (10027,
 *      InformationDisclosureSuspiciousCommentsScanRule, as read from the ZAP
 *      add-on):
 *        - in every built script, the "comments" are whatever the two plain
 *          patterns `//.*` and `/\*.*?\*\/` match, strings included;
 *        - in every built page, the HTML comments, plus the same two patterns
 *          over each inline script;
 *        - a comment is a hit when it holds one of ZAP's 16 words, whole
 *          word, in any case.
 * Anything found fails the build, so a new dependency or a new comment cannot
 * publish a note unnoticed. Nothing is filtered: the fix is to remove the
 * cause (escape-literal-slashes.mjs, the HTML comment strip in
 * vite.config.ts, the minifier's comment settings, or the comment itself).
 *
 *   node scripts/check-comments.mjs          check dist/
 *   node scripts/check-comments.mjs <dir>    check another built folder
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// ---- real comments: a small tokenizer that knows strings, templates and regular expressions ----

const REGEX_AFTER_WORD = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await',
]);
const WORD_CHAR = /[A-Za-z0-9_$\u0080-￿\\]/;

function lineAt(text, index) {
  let n = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

function skipQuoted(src, i, quote) {
  for (i++; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') i++;
    else if (c === quote || c === '\n') return i + 1;
  }
  return i;
}

// i is at the opening '/'; returns the index after the flags, or -1 when this cannot be a regular expression.
function skipRegex(src, i) {
  let inClass = false;
  for (i++; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') i++;
    else if (c === '\n') return -1;
    else if (c === '[') inClass = true;
    else if (c === ']') inClass = false;
    else if (c === '/' && !inClass) {
      i++;
      while (i < src.length && /[a-z]/i.test(src[i])) i++;
      return i;
    }
  }
  return -1;
}

/** Every real comment in a script: `{ index, text }` for each // and block comment that is not inside a string,
 *  a template or a regular expression. */
export function jsComments(src) {
  const out = [];
  const exprDepth = []; // one entry per open ${ ... }: the depth of { } inside it
  let template = false;
  let regexOk = true;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (template) {
      if (c === '\\') i += 2;
      else if (c === '`') { template = false; regexOk = false; i++; }
      else if (c === '$' && src[i + 1] === '{') { exprDepth.push(0); template = false; regexOk = true; i += 2; }
      else i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      let end = src.indexOf('\n', i);
      if (end < 0) end = src.length;
      out.push({ index: i, text: src.slice(i, end) });
      i = end;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      let end = src.indexOf('*/', i + 2);
      end = end < 0 ? src.length : end + 2;
      out.push({ index: i, text: src.slice(i, end) });
      i = end;
      continue;
    }
    if (c === '"' || c === "'") { i = skipQuoted(src, i, c); regexOk = false; continue; }
    if (c === '`') { template = true; i++; continue; }
    if (c === '/') {
      const end = regexOk ? skipRegex(src, i) : -1;
      if (end > 0) { i = end; regexOk = false; } else { i++; regexOk = true; }
      continue;
    }
    if (/\s/.test(c)) { i++; continue; }
    if (WORD_CHAR.test(c)) {
      const start = i;
      while (i < src.length && WORD_CHAR.test(src[i])) i++;
      if (src[i] === '.' && /^[0-9]/.test(src[start])) { // a number such as 1.5 or 1.e3
        i++;
        while (i < src.length && WORD_CHAR.test(src[i])) i++;
      }
      const word = src.slice(start, i);
      regexOk = REGEX_AFTER_WORD.has(word);
      continue;
    }
    if (c === '.' && /[0-9]/.test(src[i + 1] || '')) {
      i++;
      while (i < src.length && WORD_CHAR.test(src[i])) i++;
      regexOk = false;
      continue;
    }
    if (c === '{') { if (exprDepth.length) exprDepth[exprDepth.length - 1]++; regexOk = true; i++; continue; }
    if (c === '}') {
      if (exprDepth.length && exprDepth[exprDepth.length - 1] === 0) { exprDepth.pop(); template = true; i++; continue; }
      if (exprDepth.length) exprDepth[exprDepth.length - 1]--;
      regexOk = true;
      i++;
      continue;
    }
    if (c === ')' || c === ']') { regexOk = false; i++; continue; }
    if ((c === '+' || c === '-') && src[i + 1] === c) { regexOk = false; i += 2; continue; }
    regexOk = true;
    i++;
  }
  return out;
}

/** Every comment in a stylesheet: `{ index, text }` (strings skipped). */
export function cssComments(src) {
  const out = [];
  for (let i = 0; i < src.length;) {
    const c = src[i];
    if (c === '"' || c === "'") { i = skipQuoted(src, i, c); continue; }
    if (c === '/' && src[i + 1] === '*') {
      let end = src.indexOf('*/', i + 2);
      end = end < 0 ? src.length : end + 2;
      out.push({ index: i, text: src.slice(i, end) });
      i = end;
      continue;
    }
    i++;
  }
  return out;
}

const RAW_ELEMENT = /<(script|style)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi;

/** Every comment in an HTML page: its <!-- --> comments outside script and style elements, and the real comments
 *  inside each inline script and style element. `{ index, text, kind }`. */
export function htmlComments(html) {
  const out = [];
  const blanked = html.replace(RAW_ELEMENT, (m, tag, body, offset) => {
    const bodyStart = offset + m.indexOf('>') + 1;
    const found = tag.toLowerCase() === 'script' ? jsComments(body) : cssComments(body);
    for (const f of found) out.push({ index: bodyStart + f.index, text: f.text, kind: `inline ${tag.toLowerCase()}` });
    return ' '.repeat(m.length);
  });
  for (const m of blanked.matchAll(/<!--[\s\S]*?(?:-->|$)/g)) out.push({ index: m.index, text: html.slice(m.index, m.index + m[0].length), kind: 'html' });
  return out.sort((a, b) => a.index - b.index);
}

/** The real comments in one served file, by its extension: `{ line, kind, text }`. Other files: []. */
export function realComments(name, text) {
  let found = [];
  if (/\.(m?js)$/.test(name)) found = jsComments(text).map((f) => ({ ...f, kind: 'script' }));
  else if (/\.css$/.test(name)) found = cssComments(text).map((f) => ({ ...f, kind: 'style' }));
  else if (/\.html?$/.test(name)) found = htmlComments(text);
  return found.map((f) => ({ line: lineAt(text, f.index), kind: f.kind, text: f.text }));
}


/** ZAP's list (suspicious-comments defaults), matched whole word, any case. */
export const WORDS = [
  'TODO', 'FIXME', 'BUG', 'BUGS', 'XXX', 'QUERY', 'DB', 'ADMIN', 'ADMINISTRATOR',
  'USER', 'USERNAME', 'SELECT', 'WHERE', 'FROM', 'LATER', 'DEBUG',
]
const WORD_PATTERNS = WORDS.map((w) => new RegExp(`\\b${w}\\b`, 'i'))
// The two script patterns, as ZAP writes them (no DOTALL: neither crosses a line).
const SCRIPT_PATTERNS = [/\/\/.*/g, /\/\*.*?\*\//g]

function wordsIn(comment) {
  return WORDS.filter((_, i) => WORD_PATTERNS[i].test(comment))
}

/** The hits in one script's text: `{ word, comment }` per comment that holds a word. */
export function scriptHits(text) {
  const hits = []
  for (const pattern of SCRIPT_PATTERNS) {
    for (const m of text.matchAll(pattern)) {
      for (const word of wordsIn(m[0])) hits.push({ word, comment: m[0] })
    }
  }
  return hits
}

/** The hits in one HTML page: its comments, and the script patterns over each inline script. */
export function htmlHits(html) {
  const hits = []
  for (const m of html.matchAll(/<!--([\s\S]*?)-->/g)) {
    for (const word of wordsIn(m[1])) hits.push({ word, comment: m[0] })
  }
  for (const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    hits.push(...scriptHits(m[1]))
  }
  return hits
}

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) out.push(...walk(path))
    else out.push(path)
  }
  return out
}

/** Every hit under a built folder: `{ file, word, comment }`. */
export function checkDir(dir) {
  const found = []
  for (const file of walk(dir)) {
    let hits = []
    if (file.endsWith('.js') || file.endsWith('.mjs')) hits = scriptHits(readFileSync(file, 'utf8'))
    else if (file.endsWith('.html')) hits = htmlHits(readFileSync(file, 'utf8'))
    for (const h of hits) found.push({ file: relative(dir, file), ...h })
  }
  return found
}

/** Every real comment under a built folder: `{ file, line, kind, text }`. */
export function commentsInDir(dir) {
  const found = []
  for (const file of walk(dir)) {
    for (const c of realComments(file, readFileSync(file, 'utf8'))) found.push({ file: relative(dir, file), ...c })
  }
  return found
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  const dir = process.argv[2] ? process.argv[2] : join(root, 'dist')
  const comments = commentsInDir(dir)
  const found = checkDir(dir)
  if (comments.length) {
    console.error(`\nCOMMENT CHECK FAILED: ${comments.length} comment(s) in what the build publishes\n`)
    for (const c of comments.slice(0, 40)) {
      const shown = c.text.replace(/\s+/g, ' ')
      console.error(`  ${c.file}:${c.line} (${c.kind}) ${shown.length > 120 ? `${shown.slice(0, 120)}...` : shown}`)
    }
  }
  if (found.length) {
    console.error(`\nCOMMENT CHECK FAILED: ${found.length} suspicious comment(s) as ZAP reads them\n`)
    for (const f of found.slice(0, 40)) {
      const shown = f.comment.length > 120 ? `${f.comment.slice(0, 120)}...` : f.comment
      console.error(`  ${f.file}: "${f.word}" in ${shown}`)
    }
  }
  if (comments.length || found.length) {
    console.error('\nRemove the cause (see the header of this script); never filter.\n')
    process.exit(1)
  }
  console.log('check-comments: 0 comments in what the build publishes; 0 suspicious comments as ZAP reads them.')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
