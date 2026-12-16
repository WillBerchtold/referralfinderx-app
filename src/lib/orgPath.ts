/**
 * A signed-in path with the account's own `/<code>` prefix removed
 * (signed-in pages live under `/<code>/…`). Anything that
 * names a route -- the top bar, the menu highlight, page_view, the tour --
 * reads this, never the raw path, or every coded page reads as unknown.
 */
export function stripOwnCode(pathname: string, code: string | null | undefined): string {
  return code && (pathname === `/${code}` || pathname.startsWith(`/${code}/`))
    ? pathname.slice(code.length + 1) || '/'
    : pathname
}
