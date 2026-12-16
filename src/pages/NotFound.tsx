import { Link } from 'react-router-dom'
import EmptyState from '../ui/EmptyState'

/**
 * The real 404: App.tsx's catch-all `<Route>` used to
 * render `<Navigate to="/">`, which silently opened Search at whatever
 * address someone had typed or bookmarked -- a stale link and a typo read as
 * the same thing as a working one. This renders in place instead, with an
 * honest one-line answer and a single way back, in the same empty-state shape
 * every other "nothing here" screen in the app already uses.
 */
export default function NotFound() {
  return (
    // The shipped `.page` column (24/28/80, 16 on a phone) like every other
    // page. The answer sits at the top of the desk, left-aligned under the
    // page title like every other "nothing here" screen; it is not floated to
    // the middle of the sheet.
    <div className="page">
      <div className="max-w-[36rem]">
        <EmptyState
          icon="map-pin"
          title="We can't find that page."
          action={
            <Link to="/" className="btn btn-primary">
              Back to search
            </Link>
          }
        >
          The link may be old or mistyped. Nothing was changed.
        </EmptyState>
      </div>
    </div>
  )
}
