/**
 * Building API paths from values that came from somewhere else (a link, a
 * list row, a server reply).
 *
 * A raw link value placed in a path such as
 * `/tickets/${id}/take` could carry `../sign-out-everywhere#` and make the
 * browser send the request, with the signed-in token, to a different route.
 * Every value placed in an API path goes through `pathSeg`, so it can only
 * ever be one path segment (or one query value).
 *
 * Kept free of imports so every API module can use it without an import loop.
 */

/**
 * One path segment or query value, percent-encoded. `/`, `?`, `#`, `%` and
 * `&` can never change the path's shape. `.` and `..` (and their encoded forms,
 * which the URL parser also treats as dot segments) and the empty string are
 * refused outright: they would move the request up a level or onto the parent
 * route.
 */
export function pathSeg(value: string | number): string {
  const text = String(value)
  if (text === '' || text === '.' || text === '..') {
    throw new Error('That is not a valid id.')
  }
  return encodeURIComponent(text)
}
